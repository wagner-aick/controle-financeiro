import { storage } from './db.js';
import { daysInMonth, toISO, pad2 } from './model.js';

/** Estado em memória — a fonte da verdade da interface. */
export const state = {
  transactions: [],
  accounts: [],
  people: [],
  categories: [],
  settlements: [],
  settings: null,
  ready: false,
};

export const syncStatus = {
  dirty: false,
  lastSyncAt: null,
  state: 'off', // off | locked | syncing | ok | error
  message: '',
};

const listeners = new Set();

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emit() {
  for (const fn of listeners) {
    try {
      fn();
    } catch (err) {
      console.error(err);
    }
  }
}

export function uid(prefix = '') {
  let random;
  try {
    random = crypto.randomUUID();
  } catch {
    random = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  }
  return `${prefix}${random}`;
}

export function nowISO() {
  return new Date().toISOString();
}

export const SEED_CATEGORIES = [
  ['Moradia', 'expense'],
  ['Mercado', 'expense'],
  ['Alimentação', 'expense'],
  ['Transporte', 'expense'],
  ['Saúde', 'expense'],
  ['Educação', 'expense'],
  ['Lazer', 'expense'],
  ['Assinaturas', 'expense'],
  ['Compras', 'expense'],
  ['Serviços', 'expense'],
  ['Impostos', 'expense'],
  ['Dívidas', 'expense'],
  ['Outros', 'expense'],
  ['Salário', 'income'],
  ['Freelance', 'income'],
  ['Investimentos', 'income'],
  ['Reembolso', 'income'],
  ['Outros', 'income'],
];

function defaultSettings() {
  const now = nowISO();
  return {
    id: 'app',
    schemaVersion: 1,
    personId: 'person_me',
    personName: '',
    monthlyBudgetCents: 0,
    reserveCents: 0,
    createdAt: now,
    updatedAt: now,
  };
}

function seedAccounts() {
  return [
    { id: 'acc_wallet', name: 'Carteira', kind: 'account', openingBalanceCents: 0, archived: false },
    { id: 'acc_checking', name: 'Conta corrente', kind: 'account', openingBalanceCents: 0, archived: false },
  ];
}

function seedPeople() {
  return [{ id: 'person_me', name: 'Eu', isMe: true }];
}

function seedCategories() {
  const seen = new Map();
  return SEED_CATEGORIES.map(([name, kind]) => {
    const index = (seen.get(name) || 0) + 1;
    seen.set(name, index);
    return { id: `cat_${name.toLowerCase().replace(/[^a-z]/g, '')}_${kind}_${index}`, name, kind };
  });
}

export async function initStore() {
  const [transactions, accounts, people, categories, settlements, settingsRows] = await Promise.all([
    storage.all('transactions'),
    storage.all('accounts'),
    storage.all('people'),
    storage.all('categories'),
    storage.all('settlements'),
    storage.all('settings'),
  ]);

  state.transactions = transactions || [];
  state.accounts = accounts || [];
  state.people = people || [];
  state.categories = categories || [];
  state.settlements = settlements || [];
  state.settings = settingsRows.find((s) => s.id === 'app') || null;

  if (!state.settings) {
    state.settings = defaultSettings();
    await storage.put('settings', state.settings);
  }
  if (!state.accounts.length) {
    state.accounts = seedAccounts();
    await storage.bulkPut('accounts', state.accounts);
  }
  if (!state.people.length) {
    state.people = seedPeople();
    await storage.bulkPut('people', state.people);
  }
  if (!state.categories.length) {
    state.categories = seedCategories();
    await storage.bulkPut('categories', state.categories);
  }
  if (!state.people.some((p) => p.id === state.settings.personId)) {
    state.settings.personId = state.people[0]?.id || 'person_me';
  }
  state.ready = true;
  emit();
}

function upsert(list, item) {
  const i = list.findIndex((r) => r.id === item.id);
  if (i >= 0) list[i] = item;
  else list.push(item);
}

function touch({ dirty = true } = {}) {
  state.settings.updatedAt = nowISO();
  storage.put('settings', state.settings).catch((err) => console.error(err));
  if (dirty) {
    syncStatus.dirty = true;
    if (syncStatus.state === 'ok') syncStatus.state = 'pending';
  }
  emit();
}

/* ------------------------------------------------------------------ lançamentos */

export async function saveTransaction(input) {
  const now = nowISO();
  const record = {
    ...input,
    id: input.id || uid('tx_'),
    createdAt: input.createdAt || now,
    updatedAt: now,
  };
  upsert(state.transactions, record);
  await storage.put('transactions', record);
  touch();
  return record;
}

export async function saveTransactions(list) {
  const now = nowISO();
  const records = list.map((input) => ({
    ...input,
    id: input.id || uid('tx_'),
    createdAt: input.createdAt || now,
    updatedAt: now,
  }));
  for (const r of records) upsert(state.transactions, r);
  await storage.bulkPut('transactions', records);
  touch();
  return records;
}

export async function deleteTransactions(ids) {
  const set = new Set(ids);
  state.transactions = state.transactions.filter((t) => !set.has(t.id));
  for (const id of ids) await storage.remove('transactions', id);
  touch();
}

export async function deleteTransaction(id) {
  return deleteTransactions([id]);
}

/** Exclui um lançamento e todas as repetições seguintes da mesma série. */
export async function deleteSeriesFrom(seriesId, fromDate) {
  const ids = state.transactions
    .filter((t) => t.seriesId === seriesId && t.date >= fromDate)
    .map((t) => t.id);
  if (!ids.length) return 0;
  await deleteTransactions(ids);
  return ids.length;
}

export function getTransaction(id) {
  return state.transactions.find((t) => t.id === id) || null;
}

/* ------------------------------------------------------------------ contas */

export function accountUsage(id) {
  return state.transactions.filter((t) => t.accountId === id).length;
}

export async function saveAccount(input) {
  const record = {
    ...input,
    id: input.id || uid('acc_'),
    archived: Boolean(input.archived),
  };
  upsert(state.accounts, record);
  await storage.put('accounts', record);
  touch();
  return record;
}

export async function deleteAccount(id) {
  state.accounts = state.accounts.filter((a) => a.id !== id);
  await storage.remove('accounts', id);
  touch();
}

/* ------------------------------------------------------------------ pessoas */

export function personUsage(id) {
  return state.transactions.filter((t) => t.payerId === id || t.beneficiaryId === id).length;
}

export async function savePerson(input) {
  const record = { ...input, id: input.id || uid('person_'), isMe: Boolean(input.isMe) };
  if (record.isMe) {
    for (const p of state.people) {
      if (p.id !== record.id) {
        p.isMe = false;
        await storage.put('people', p);
      }
    }
    state.settings.personId = record.id;
  }
  upsert(state.people, record);
  await storage.put('people', record);
  touch();
  return record;
}

export async function deletePerson(id) {
  state.people = state.people.filter((p) => p.id !== id);
  await storage.remove('people', id);
  if (state.settings.personId === id) {
    state.settings.personId = state.people[0]?.id || '';
  }
  touch();
}

export function personName(id) {
  if (!id) return '—';
  return state.people.find((p) => p.id === id)?.name || 'Removida';
}

export function me() {
  return state.people.find((p) => p.id === state.settings.personId) || state.people[0] || null;
}

/* ------------------------------------------------------------------ categorias */

export function categoryUsage(id) {
  return state.transactions.filter((t) => t.categoryId === id).length;
}

export async function saveCategory(input) {
  const record = { ...input, id: input.id || uid('cat_') };
  upsert(state.categories, record);
  await storage.put('categories', record);
  touch();
  return record;
}

export async function deleteCategory(id) {
  state.categories = state.categories.filter((c) => c.id !== id);
  await storage.remove('categories', id);
  touch();
}

export function categoryName(id) {
  if (!id) return 'Sem categoria';
  return state.categories.find((c) => c.id === id)?.name || 'Removida';
}

/* ------------------------------------------------------------------ recebimentos */

export async function saveSettlement(input) {
  const record = { ...input, id: input.id || uid('settle_'), createdAt: nowISO() };
  upsert(state.settlements, record);
  await storage.put('settlements', record);
  touch();
  return record;
}

export async function deleteSettlement(id) {
  state.settlements = state.settlements.filter((s) => s.id !== id);
  await storage.remove('settlements', id);
  touch();
}

/* ------------------------------------------------------------------ ajustes */

export async function saveSettings(patch) {
  state.settings = { ...state.settings, ...patch, id: 'app', updatedAt: nowISO() };
  await storage.put('settings', state.settings);
  emit();
  touch();
  return state.settings;
}

/* ------------------------------------------------------------------ backup */

export function snapshot() {
  return {
    app: 'controle-financeiro',
    version: 1,
    exportedAt: nowISO(),
    data: {
      transactions: state.transactions,
      accounts: state.accounts,
      people: state.people,
      categories: state.categories,
      settlements: state.settlements,
      settings: state.settings,
    },
  };
}

function normalizeSnapshot(payload) {
  const data = payload?.data || payload;
  if (!data || typeof data !== 'object') throw new Error('Arquivo não reconhecido.');
  const out = {
    transactions: Array.isArray(data.transactions) ? data.transactions : [],
    accounts: Array.isArray(data.accounts) ? data.accounts : [],
    people: Array.isArray(data.people) ? data.people : [],
    categories: Array.isArray(data.categories) ? data.categories : [],
    settlements: Array.isArray(data.settlements) ? data.settlements : [],
    settings: data.settings && data.settings.id === 'app' ? data.settings : defaultSettings(),
  };
  for (const list of [out.transactions, out.accounts, out.people, out.categories, out.settlements]) {
    for (const item of list) {
      if (!item || typeof item !== 'object' || !item.id) throw new Error('Arquivo com registros inválidos.');
    }
  }
  if (!out.accounts.length) out.accounts = seedAccounts();
  if (!out.people.length) out.people = seedPeople();
  if (!out.categories.length) out.categories = seedCategories();
  return out;
}

export async function importSnapshot(payload, { replace = true } = {}) {
  const data = normalizeSnapshot(payload);
  if (replace) await storage.clearAll();
  const stores = ['transactions', 'accounts', 'people', 'categories', 'settlements'];
  for (const store of stores) await storage.bulkPut(store, data[store]);
  await storage.put('settings', data.settings);

  state.transactions = data.transactions;
  state.accounts = data.accounts;
  state.people = data.people;
  state.categories = data.categories;
  state.settlements = data.settlements;
  state.settings = data.settings;
  state.ready = true;
  touch();
}

export async function resetAll() {
  await storage.clearAll();
  state.settings = null;
  state.transactions = [];
  state.accounts = [];
  state.people = [];
  state.categories = [];
  state.settlements = [];
  await initStore();
  touch();
}

/* ------------------------------------------------------------------ séries */

/** Datas mensais a partir de `start`, mantendo o dia (ajustado em meses curtos). */
export function seriesDates(startISO, count) {
  const [y, m, d] = startISO.split('-').map(Number);
  const out = [];
  for (let i = 0; i < count; i++) {
    const total = y * 12 + (m - 1) + i;
    const yy = Math.floor(total / 12);
    const mm = (total % 12) + 1;
    out.push(toISO(yy, mm, Math.min(d, daysInMonth(yy, mm))));
  }
  return out;
}

export function monthRefAdd(ref, n) {
  const [y, m] = ref.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad2((total % 12) + 1)}`;
}
