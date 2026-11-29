/**
 * Domínio financeiro — funções puras, sem DOM e sem estado.
 * Todas as datas trafegam como string "YYYY-MM-DD" e valores como inteiros em centavos,
 * evitando os erros clássicos de float e de fuso horário.
 */

export const pad2 = (n) => String(n).padStart(2, '0');

/** @param {string} iso "YYYY-MM-DD" */
export function parseISO(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return { y, m, d };
}

export function toISO(y, m, d) {
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

/** "YYYY-MM" da data */
export function monthOf(iso) {
  return String(iso).slice(0, 7);
}

export function todayISO(now = new Date()) {
  return toISO(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** Soma meses a uma referência "YYYY-MM" (aceita valores negativos). */
export function addMonths(ref, n) {
  const [y, m] = String(ref).split('-').map(Number);
  const total = y * 12 + (m - 1) + Number(n);
  return `${Math.floor(total / 12)}-${pad2((total % 12) + 1)}`;
}

/** Diferença em meses entre duas referências "YYYY-MM". */
export function monthsBetween(fromRef, toRef) {
  const [fy, fm] = String(fromRef).split('-').map(Number);
  const [ty, tm] = String(toRef).split('-').map(Number);
  return ty * 12 + tm - (fy * 12 + fm);
}

export function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function isValidISO(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return false;
  const { y, m, d } = parseISO(iso);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function monthRange(ref) {
  const [y, m] = String(ref).split('-').map(Number);
  return { start: toISO(y, m, 1), end: toISO(y, m, daysInMonth(y, m)) };
}

/** Lista de referências "YYYY-MM" de `from` até `to`, inclusive. */
export function monthSpan(from, to) {
  const out = [];
  let cur = from;
  const diff = monthsBetween(from, to);
  for (let i = 0; i <= diff; i++) out.push(addMonths(from, i));
  return out;
}

/**
 * Fatura em que uma compra no cartão entra.
 * Compra até o dia de fechamento (inclusive) cai na fatura do próprio mês.
 */
export function invoiceRefFor(dateISO, closingDay = 1) {
  const { y, m, d } = parseISO(dateISO);
  const close = Math.min(Math.max(1, closingDay), daysInMonth(y, m));
  const ref = `${y}-${pad2(m)}`;
  return d <= close ? ref : addMonths(ref, 1);
}

/**
 * Datas de fechamento e vencimento de uma fatura.
 * Quando o vencimento é anterior ao fechamento, ele ocorre no mês seguinte
 * (ex.: fecha dia 28, vence dia 5).
 */
export function invoiceDates(ref, closingDay = 1, dueDay = 10) {
  const [y, m] = String(ref).split('-').map(Number);
  const close = toISO(y, m, Math.min(Math.max(1, closingDay), daysInMonth(y, m)));
  const dueRef = dueDay > closingDay ? ref : addMonths(ref, 1);
  const [dy, dm] = dueRef.split('-').map(Number);
  const due = toISO(dy, dm, Math.min(Math.max(1, dueDay), daysInMonth(dy, dm)));
  return { close, due };
}

/** Divide um valor em N parcelas inteiras; a sobra em centavos vai para as primeiras. */
export function splitAmount(totalCents, count) {
  const n = Math.max(1, Math.floor(count) || 1);
  const total = Math.round(totalCents);
  const base = Math.trunc(total / n);
  const remainder = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < Math.abs(remainder) ? Math.sign(remainder) : 0));
}

export function isCredit(tx, account) {
  return Boolean(account && account.kind === 'credit');
}

/**
 * Distribui um lançamento nas faturas/meses em que ele pesa no bolso.
 * Cartão: uma entrada por parcela, na fatura correspondente.
 * Conta/dinheiro: uma única entrada na data do lançamento.
 */
export function entriesFor(tx, account) {
  const count = tx.installments && tx.installments.count > 1 ? Math.floor(tx.installments.count) : 1;
  const parts = splitAmount(tx.amountCents, count);

  if (isCredit(tx, account)) {
    const closingDay = account.closingDay || 1;
    const dueDay = account.dueDay || 10;
    const firstRef = tx.installments?.firstRef || invoiceRefFor(tx.date, closingDay);
    return parts.map((amountCents, i) => {
      const ref = addMonths(firstRef, i);
      const { close, due } = invoiceDates(ref, closingDay, dueDay);
      return { index: i + 1, count, ref, close, due, amountCents };
    });
  }

  return [
    {
      index: 1,
      count: 1,
      ref: monthOf(tx.date),
      close: tx.date,
      due: tx.date,
      amountCents: tx.amountCents,
    },
  ];
}

/** Primeira e última fatura de um parcelamento. */
export function installmentSpan(tx, account) {
  const entries = entriesFor(tx, account);
  return { first: entries[0], last: entries[entries.length - 1], count: entries.length };
}

/** Parcelas ainda não vencidas (a partir de `today`). */
export function remainingCommitment(transactions, accounts, today = todayISO()) {
  const byAccount = new Map(accounts.map((a) => [a.id, a]));
  let total = 0;
  const items = [];
  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    const account = byAccount.get(tx.accountId);
    if (!isCredit(tx, account)) continue;
    const pending = entriesFor(tx, account).filter((e) => e.due > today);
    if (!pending.length) continue;
    const amount = pending.reduce((s, e) => s + e.amountCents, 0);
    total += amount;
    items.push({ tx, account, entries: pending, amountCents: amount, last: pending[pending.length - 1] });
  }
  items.sort((a, b) => a.last.due.localeCompare(b.last.due));
  return { total, items };
}

/**
 * Resumo de um mês.
 * basis = 'cash'   -> o que efetivamente sai/entra no mês (vencimento das faturas)
 * basis = 'purchase' -> compras pela data do lançamento
 */
export function monthlySummary(transactions, accounts, month, { basis = 'cash' } = {}) {
  const byAccount = new Map(accounts.map((a) => [a.id, a]));
  let incomeCents = 0;
  let expenseCents = 0;
  const byCategory = new Map();
  const lines = [];

  for (const tx of transactions) {
    if (tx.type === 'income') {
      const inMonth = basis === 'purchase' ? monthOf(tx.date) === month : monthOf(tx.date) === month;
      if (!inMonth) continue;
      incomeCents += tx.amountCents;
      lines.push({ tx, account: byAccount.get(tx.accountId), amountCents: tx.amountCents, type: 'income' });
      continue;
    }
    if (tx.type !== 'expense') continue;

    const account = byAccount.get(tx.accountId);
    const entries = entriesFor(tx, account);
    let amount = 0;
    let firstDue = null;
    for (const e of entries) {
      const hit = basis === 'purchase' ? monthOf(tx.date) === month : monthOf(e.due) === month;
      if (!hit) continue;
      amount += e.amountCents;
      if (!firstDue || e.due < firstDue) firstDue = e.due;
    }
    if (!amount) continue;
    expenseCents += amount;
    byCategory.set(tx.categoryId, (byCategory.get(tx.categoryId) || 0) + amount);
    lines.push({ tx, account, amountCents: amount, type: 'expense', due: firstDue });
  }

  return {
    month,
    basis,
    incomeCents,
    expenseCents,
    balanceCents: incomeCents - expenseCents,
    savingsRate: incomeCents > 0 ? (incomeCents - expenseCents) / incomeCents : null,
    byCategory: [...byCategory.entries()].map(([categoryId, amountCents]) => ({ categoryId, amountCents })),
    lines,
  };
}

/** Total de cada fatura (por referência "YYYY-MM") para um cartão. */
export function invoiceTotals(transactions, account) {
  const totals = new Map();
  const lines = new Map();
  let nextRef = null;

  for (const tx of transactions) {
    if (tx.accountId !== account.id || tx.type !== 'expense') continue;
    for (const e of entriesFor(tx, account)) {
      totals.set(e.ref, (totals.get(e.ref) || 0) + e.amountCents);
      if (!lines.has(e.ref)) lines.set(e.ref, []);
      lines.get(e.ref).push({ tx, entry: e });
      if (!nextRef || e.ref < nextRef) nextRef = e.ref;
    }
  }
  return { totals, lines };
}

/** Próxima fatura em aberto (menor referência com vencimento futuro ou no mês atual). */
export function nextOpenInvoice(transactions, account, today = todayISO()) {
  const { totals } = invoiceTotals(transactions, account);
  const refs = [...totals.keys()].sort();
  for (const ref of refs) {
    const { due } = invoiceDates(ref, account.closingDay || 1, account.dueDay || 10);
    if (due >= today) return { ref, due, totalCents: totals.get(ref) };
  }
  return null;
}

/** Lista de faturas de um cartão, da mais antiga para a mais nova. */
export function invoiceList(transactions, account) {
  const { totals, lines } = invoiceTotals(transactions, account);
  return [...totals.keys()]
    .sort()
    .map((ref) => {
      const { close, due } = invoiceDates(ref, account.closingDay || 1, account.dueDay || 10);
      return { ref, close, due, totalCents: totals.get(ref), lines: lines.get(ref) };
    });
}

/** Dívidas entre você e outras pessoas. Positivo em `openCents` = a receber. */
export function balancesByPerson(transactions, settlements, meId) {
  const theyOwe = new Map();
  const iOwe = new Map();

  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    const payer = tx.payerId;
    const beneficiary = tx.beneficiaryId;
    if (!payer || !beneficiary || payer === beneficiary) continue;
    if (payer === meId) {
      theyOwe.set(beneficiary, (theyOwe.get(beneficiary) || 0) + tx.amountCents);
    } else if (beneficiary === meId) {
      iOwe.set(payer, (iOwe.get(payer) || 0) + tx.amountCents);
    }
  }

  const received = new Map();
  const paid = new Map();
  for (const s of settlements) {
    if (s.direction === 'out') paid.set(s.personId, (paid.get(s.personId) || 0) + s.amountCents);
    else received.set(s.personId, (received.get(s.personId) || 0) + s.amountCents);
  }

  const ids = new Set([...theyOwe.keys(), ...iOwe.keys(), ...received.keys(), ...paid.keys()]);
  const result = [];
  for (const personId of ids) {
    const dueFromThem = theyOwe.get(personId) || 0;
    const dueToThem = iOwe.get(personId) || 0;
    const alreadyReceived = received.get(personId) || 0;
    const alreadyPaid = paid.get(personId) || 0;
    const openToReceive = dueFromThem - alreadyReceived;
    const openToPay = dueToThem - alreadyPaid;
    result.push({
      personId,
      theyOweCents: dueFromThem,
      iOweCents: dueToThem,
      receivedCents: alreadyReceived,
      paidCents: alreadyPaid,
      openToReceiveCents: openToReceive,
      openToPayCents: openToPay,
      openCents: openToReceive - openToPay,
    });
  }
  result.sort((a, b) => b.openCents - a.openCents);
  return result;
}

/** Saldo de uma conta comum (não cartão): saldo inicial + receitas - despesas. */
export function accountBalance(transactions, account, { asOf = '' } = {}) {
  if (!account || account.kind === 'credit') return null;
  let balance = account.openingBalanceCents || 0;
  for (const tx of transactions) {
    if (tx.accountId !== account.id) continue;
    if (asOf && tx.date > asOf) continue;
    if (tx.type === 'income') balance += tx.amountCents;
    else if (tx.type === 'expense') balance -= tx.amountCents;
  }
  return balance;
}

/** Verbas: valor que ainda pode ser gasto no mês. */
export function spendingCapacity({ incomeCents, expenseCents, budgetCents = 0, reserveCents = 0 }) {
  const ceiling = budgetCents > 0 ? budgetCents : incomeCents;
  const available = ceiling - reserveCents - expenseCents;
  const usedRatio = ceiling > 0 ? expenseCents / ceiling : null;
  return { ceilingCents: ceiling, availableCents: available, usedRatio };
}

/**
 * Valida um lançamento. Retorna lista de mensagens (vazia = válido).
 */
export function validateTransaction(tx, { accounts = [], categories = [] } = {}) {
  const errors = [];
  if (!tx.description || !tx.description.trim()) errors.push('Informe uma descrição.');
  if (!Number.isInteger(tx.amountCents) || tx.amountCents <= 0) errors.push('O valor deve ser maior que zero.');
  if (!isValidISO(tx.date)) errors.push('Data inválida.');
  if (!tx.accountId) errors.push('Escolha a conta ou o cartão.');
  const account = accounts.find((a) => a.id === tx.accountId);
  if (tx.accountId && !account) errors.push('Conta ou cartão não encontrado.');
  if (account && account.kind === 'credit' && tx.type === 'income') {
    errors.push('Receitas devem entrar em uma conta, não em cartão de crédito.');
  }
  if (tx.categoryId && !categories.some((c) => c.id === tx.categoryId)) errors.push('Categoria inválida.');
  const count = tx.installments?.count || 1;
  if (!Number.isInteger(count) || count < 1 || count > 120) errors.push('Parcelas devem ficar entre 1 e 120.');
  if (count > 1 && account && account.kind !== 'credit') {
    errors.push('Parcelamento só é permitido em cartão de crédito.');
  }
  if (tx.installments?.firstRef && !/^\d{4}-\d{2}$/.test(tx.installments.firstRef)) {
    errors.push('Fatura inicial inválida.');
  }
  return errors;
}
