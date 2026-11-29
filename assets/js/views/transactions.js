import { state } from '../store.js';
import { entriesFor } from '../model.js';
import { brl, dateBR, monthLabelCap, toCSV, downloadFile, todayStamp } from '../format.js';
import { ui, esc, icon, debounce, toast, resetFilters } from '../ui.js';
import { emptyState } from '../components.js';
import { accountMark } from '../brands.js';
import { openTransactionForm } from '../forms.js';
import { exportStatementImage } from '../image-export.js';

function monthOptions(selected, anyLabel = '') {
  const refs = new Set();
  const now = new Date();
  for (let i = -18; i <= 12; i++) {
    const d = new Date(Date.UTC(now.getFullYear(), now.getMonth() + i, 1));
    refs.add(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  if (selected) refs.add(selected);
  const options = [...refs].sort().reverse()
    .map((ref) => `<option value="${ref}" ${ref === selected ? 'selected' : ''}>${esc(monthLabelCap(ref, { short: true }))}</option>`)
    .join('');
  return anyLabel
    ? `<option value="" ${selected ? '' : 'selected'}>${esc(anyLabel)}</option>${options}`
    : options;
}

export function filterTransactions() {
  const f = ui.filters;
  const q = f.q.trim().toLowerCase();
  const list = state.transactions.filter((tx) => {
    if (f.from && tx.date < f.from) return false;
    if (f.to && tx.date > f.to) return false;
    if (f.type !== 'all' && tx.type !== f.type) return false;
    if (f.accountId && tx.accountId !== f.accountId) return false;
    if (f.categoryId && tx.categoryId !== f.categoryId) return false;
    if (f.personId && tx.payerId !== f.personId && tx.beneficiaryId !== f.personId) return false;
    if (q) {
      const category = state.categories.find((c) => c.id === tx.categoryId)?.name || '';
      const account = state.accounts.find((a) => a.id === tx.accountId)?.name || '';
      const haystack = `${tx.description} ${tx.notes || ''} ${category} ${account}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
  return list.sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt)));
}

function filtersActive() {
  const f = ui.filters;
  return Boolean(f.q || f.type !== 'expense' || f.accountId || f.categoryId || f.personId);
}

function hasAnyTransaction() {
  return state.transactions.length > 0;
}

function personChipsHTML() {
  const current = ui.filters.personId;
  const chips = state.people.map((person) => `
    <button class="pill ${current === person.id ? 'on' : ''}" type="button" data-person="${esc(person.id)}">${esc(person.name)}</button>`).join('');
  return `
    <span class="chip-bar-label">Responsável</span>
    <button class="pill ${current ? '' : 'on'}" type="button" data-person="">Todos</button>
    ${chips}`;
}

function txItemHTML(tx) {
  const account = state.accounts.find((a) => a.id === tx.accountId);
  const category = state.categories.find((c) => c.id === tx.categoryId);
  const count = entriesFor(tx, account).length;
  const sub = [
    account ? account.name : 'sem conta',
    category ? category.name : 'sem categoria',
    count > 1 ? `${count}x` : '',
  ].filter(Boolean).join(' · ');
  const other = tx.beneficiaryId && tx.beneficiaryId !== state.settings.personId
    ? state.people.find((p) => p.id === tx.beneficiaryId)
    : null;
  const income = tx.type === 'income';

  return `
    <div class="tx-item" data-tx="${esc(tx.id)}" role="button" tabindex="0">
      <span class="tx-item-mark">${account ? accountMark(account, 42) : ''}</span>
      <span class="tx-item-main">
        <span class="tx-item-title">${esc(tx.description)}</span>
        <span class="tx-item-sub">${esc(sub)}</span>
      </span>
      <span class="tx-item-side">
        <span class="tx-item-amount ${income ? 'pos' : 'neg'}">${income ? '+' : '−'}${brl(tx.amountCents)}</span>
        ${other ? `<span class="chip chip-neg">${esc(other.name)}</span>` : ''}
      </span>
    </div>`;
}

export function renderTransactions(root) {
  const accounts = state.accounts.filter((a) => !a.archived);

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Lançamentos</h1>
        <p class="page-sub">Tudo que entrou e saiu, com filtros e exportação.</p>
      </div>
    </div>

    <form id="filter-form" autocomplete="off">
      <div class="tx-toolbar">
        <div class="seg seg-big" role="group" aria-label="Tipo de lançamento">
          <button type="button" data-type="expense" class="${ui.filters.type === 'expense' ? 'on' : ''}">Gastos</button>
          <button type="button" data-type="income" class="${ui.filters.type === 'income' ? 'on' : ''}">Entradas</button>
        </div>
        <div class="tx-tools">
          <button class="btn btn-sm" type="button" data-clear ${filtersActive() ? '' : 'hidden'}>Limpar</button>
          <button class="btn btn-sm" type="button" data-export title="Exportar a lista filtrada em CSV">${icon('download', 14)} CSV</button>
          <button class="btn btn-sm" type="button" data-export-img title="Exportar os gastos filtrados em imagem">${icon('image', 14)} PNG</button>
        </div>
      </div>

      <div class="search-field">
        <span class="search-ico" aria-hidden="true">${icon('search', 16)}</span>
        <input id="f-search" class="input" type="search" name="q" placeholder="Pesquisar por descrição, categoria ou conta"
          value="${esc(ui.filters.q)}" aria-label="Pesquisar lançamentos" />
      </div>

      <div class="chip-bar" id="person-chips">${personChipsHTML()}</div>

      <details class="more-filters">
        <summary>Mais filtros</summary>
        <div class="filters">
          <div class="field">
            <select class="select" name="accountId" aria-label="Conta ou cartão">
              <option value="">Todas as contas</option>
              ${accounts.map((a) => `<option value="${esc(a.id)}" ${a.id === ui.filters.accountId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <select class="select" name="categoryId" aria-label="Categoria">
              <option value="">Todas as categorias</option>
              ${state.categories.map((c) => `<option value="${esc(c.id)}" ${c.id === ui.filters.categoryId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="field f-period">
            <div class="period-row">
              <span class="period-sep" aria-hidden="true">de</span>
              <select class="select" id="f-from" name="fromMonth" aria-label="Mês inicial">${monthOptions(ui.filters.from.slice(0, 7), 'Início')}</select>
              <span class="period-sep" aria-hidden="true">até</span>
              <select class="select" id="f-to" name="toMonth" aria-label="Mês final">${monthOptions(ui.filters.to.slice(0, 7), 'Hoje')}</select>
            </div>
          </div>
        </div>
      </details>
    </form>

    <div class="tx-summary" id="tx-summary"></div>
    <div id="tx-list"></div>
  `;

  const listEl = root.querySelector('#tx-list');
  const summaryEl = root.querySelector('#tx-summary');
  const form = root.querySelector('#filter-form');
  const chipsEl = root.querySelector('#person-chips');
  const clearBtn = root.querySelector('[data-clear]');

  function paint() {
    const rows = filterTransactions();
    const expenses = rows.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amountCents, 0);
    const incomes = rows.filter((t) => t.type === 'income').reduce((s, t) => s + t.amountCents, 0);
    const isExpense = ui.filters.type === 'expense';
    const monthKeys = new Set(rows.map((tx) => tx.date.slice(0, 7)));

    summaryEl.innerHTML = `
      <span class="tx-summary-count">${rows.length} ${rows.length === 1 ? 'lançamento' : 'lançamentos'}</span>
      ${monthKeys.size > 1 ? `<span class="tx-totals">
        ${isExpense
          ? `<span class="muted">Saídas <strong>${brl(expenses)}</strong></span>`
          : `<span class="muted">Entradas <strong class="pos">${brl(incomes)}</strong></span>`}
      </span>` : ''}`;
    clearBtn.hidden = !filtersActive();

    if (!rows.length) {
      const empty = hasAnyTransaction();
      listEl.innerHTML = `<section class="panel">${emptyState({
        title: isExpense ? 'Nenhum gasto encontrado' : 'Nenhuma entrada encontrada',
        text: empty ? 'Nada neste período. Ajuste o mês, limpe os filtros ou mude a busca.' : 'Registre seu primeiro gasto ou entrada para começar.',
        actions: empty
          ? '<button class="btn" type="button" data-clear>Limpar filtros</button>'
          : '<button class="btn btn-primary" type="button" data-new>Novo lançamento</button>',
      })}</section>`;
      bindEmptyActions(root);
      return;
    }

    const visible = rows.slice(0, ui.txPage);
    const groups = new Map();
    for (const tx of visible) {
      const key = tx.date.slice(0, 7);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(tx);
    }

    let html = '';
    for (const [ref, items] of groups) {
      const monthTotal = items.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amountCents, 0);
      html += `
        <div class="tx-month">
          <span>${esc(monthLabelCap(ref))}</span>
          ${monthTotal > 0 ? `<span>${brl(monthTotal)} em saídas</span>` : ''}
        </div>
        <div class="tx-card">${items.map((tx) => txItemHTML(tx)).join('')}</div>`;
    }
    if (rows.length > visible.length) {
      html += `<div class="tx-more">
        <button class="btn" type="button" data-more>Mostrar mais ${Math.min(200, rows.length - visible.length)}</button>
      </div>`;
    }
    listEl.innerHTML = html;
    listEl.querySelector('[data-more]')?.addEventListener('click', () => {
      ui.txPage += 200;
      paint();
    });
  }

  function bindEmptyActions(container) {
    container.querySelectorAll('[data-new]').forEach((el) => el.addEventListener('click', () => openTransactionForm()));
    container.querySelectorAll('[data-clear]').forEach((el) => el.addEventListener('click', () => {
      resetFilters(ui.month);
      renderTransactions(root);
    }));
  }

  const applyText = debounce(() => {
    ui.filters.q = root.querySelector('#f-search').value;
    ui.txPage = 200;
    paint();
  }, 180);

  form.addEventListener('submit', (event) => event.preventDefault());
  form.querySelector('#f-search').addEventListener('input', applyText);

  form.querySelectorAll('[data-type]').forEach((button) => {
    button.addEventListener('click', () => {
      ui.filters.type = button.dataset.type;
      ui.txPage = 200;
      form.querySelectorAll('[data-type]').forEach((b) => b.classList.toggle('on', b === button));
      paint();
    });
  });

  chipsEl.addEventListener('click', (event) => {
    const pill = event.target.closest('[data-person]');
    if (!pill) return;
    ui.filters.personId = pill.dataset.person;
    ui.txPage = 200;
    chipsEl.innerHTML = personChipsHTML();
    paint();
  });

  form.querySelectorAll('select').forEach((select) => {
    select.addEventListener('change', () => {
      const name = select.name;
      if (name === 'fromMonth') ui.filters.from = select.value ? `${select.value}-01` : '';
      else if (name === 'toMonth') {
        if (!select.value) ui.filters.to = '';
        else {
          const [y, m] = select.value.split('-').map(Number);
          const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
          ui.filters.to = `${select.value}-${String(last).padStart(2, '0')}`;
        }
      } else {
        ui.filters[name] = select.value;
      }
      ui.txPage = 200;
      paint();
    });
  });

  clearBtn.addEventListener('click', () => {
    resetFilters(ui.month);
    renderTransactions(root);
  });

  form.querySelector('[data-export]').addEventListener('click', () => exportTransactionsCSV());

  form.querySelector('[data-export-img]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const rows = filterTransactions().filter((tx) => tx.type === 'expense');
    if (!rows.length) {
      toast('Nenhum gasto para exportar com os filtros atuais.', 'error');
      return;
    }
    button.disabled = true;
    try {
      const pages = await exportStatementImage(rows);
      toast(pages > 1 ? `Extrato exportado em ${pages} imagens.` : 'Extrato de gastos exportado em imagem.');
    } catch {
      toast('Não foi possível gerar a imagem.', 'error');
    } finally {
      button.disabled = false;
    }
  });

  listEl.addEventListener('click', (event) => {
    const row = event.target.closest('[data-tx]');
    if (row) openTransactionForm({ id: row.dataset.tx });
  });

  listEl.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const row = event.target.closest('[data-tx]');
    if (!row) return;
    event.preventDefault();
    openTransactionForm({ id: row.dataset.tx });
  });

  paint();
}

export function exportTransactionsCSV() {
  const rows = filterTransactions();
  if (!rows.length) {
    toast('Nada para exportar com os filtros atuais.', 'error');
    return;
  }
  const headers = [
    'Data', 'Tipo', 'Descrição', 'Categoria', 'Conta/Cartão', 'Forma',
    'Responsável', 'Parcelas', 'Valor total', 'Valor da parcela', 'Primeira fatura',
    'Última fatura', 'Observações',
  ];
  const body = rows.map((tx) => {
    const account = state.accounts.find((a) => a.id === tx.accountId);
    const category = state.categories.find((c) => c.id === tx.categoryId);
    const entries = entriesFor(tx, account);
    const count = entries.length;
    return [
      dateBR(tx.date),
      tx.type === 'income' ? 'Receita' : 'Despesa',
      tx.description,
      category?.name || '',
      account?.name || '',
      tx.method === 'credit' ? 'Crédito' : tx.method || '',
      state.people.find((p) => p.id === tx.beneficiaryId)?.name || '',
      count > 1 ? `${count}x` : '1x',
      (tx.amountCents / 100).toFixed(2).replace('.', ','),
      (entries[0].amountCents / 100).toFixed(2).replace('.', ','),
      monthLabelCap(entries[0].ref, { short: true }),
      monthLabelCap(entries[entries.length - 1].ref, { short: true }),
      tx.notes || '',
    ];
  });
  downloadFile(`lancamentos-${todayStamp()}.csv`, toCSV(headers, body), 'text/csv;charset=utf-8');
  toast(`${rows.length} lançamentos exportados.`);
}
