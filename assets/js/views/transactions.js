import { state, getTransaction } from '../store.js';
import { entriesFor } from '../model.js';
import { brl, dateBR, monthLabelCap, toCSV, downloadFile, todayStamp } from '../format.js';
import { ui, esc, icon, debounce, toast, resetFilters } from '../ui.js';
import { txRowHTML, txHeadHTML, emptyState } from '../components.js';
import { openTransactionForm, deleteTransactionFlow } from '../forms.js';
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
  return Boolean(f.q || f.type !== 'all' || f.accountId || f.categoryId || f.personId);
}

function hasAnyTransaction() {
  return state.transactions.length > 0;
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

    <form class="panel" id="filter-form" autocomplete="off">
      <div class="panel-body pad-sm filters">
        <div class="filter-search">
          <div class="field f-search">
            <input id="f-search" class="input input-search" name="q" placeholder="Buscar por descrição, categoria, conta"
              value="${esc(ui.filters.q)}" aria-label="Buscar lançamentos" />
          </div>
          <div class="filter-actions">
            <button class="btn btn-sm" type="button" data-clear>Limpar</button>
            <button class="btn btn-sm" type="button" data-export title="Exportar a lista filtrada em CSV">${icon('download', 14)} CSV</button>
            <button class="btn btn-sm" type="button" data-export-img title="Exportar os gastos filtrados em imagem">${icon('image', 14)} PNG</button>
          </div>
        </div>
        <div class="field f-narrow">
          <select class="select" name="type" aria-label="Tipo">
            <option value="all">Tudo</option>
            <option value="expense" ${ui.filters.type === 'expense' ? 'selected' : ''}>Despesas</option>
            <option value="income" ${ui.filters.type === 'income' ? 'selected' : ''}>Receitas</option>
          </select>
        </div>
        <div class="field f-mid">
          <select class="select" name="accountId" aria-label="Conta ou cartão">
            <option value="">Todas as contas</option>
            ${accounts.map((a) => `<option value="${esc(a.id)}" ${a.id === ui.filters.accountId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field f-mid">
          <select class="select" name="categoryId" aria-label="Categoria">
            <option value="">Todas as categorias</option>
            ${state.categories.map((c) => `<option value="${esc(c.id)}" ${c.id === ui.filters.categoryId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field f-mid">
          <select class="select" name="personId" aria-label="Pessoa">
            <option value="">Todas as pessoas</option>
            ${state.people.map((p) => `<option value="${esc(p.id)}" ${p.id === ui.filters.personId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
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
    </form>

    <section class="panel">
      <div class="panel-head" id="tx-summary"></div>
      <div class="panel-body tight" id="tx-list"></div>
    </section>
  `;

  const listEl = root.querySelector('#tx-list');
  const summaryEl = root.querySelector('#tx-summary');
  const form = root.querySelector('#filter-form');

  function paint() {
    const rows = filterTransactions();
    const expenses = rows.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amountCents, 0);
    const incomes = rows.filter((t) => t.type === 'income').reduce((s, t) => s + t.amountCents, 0);

    summaryEl.innerHTML = `
      <div class="panel-title">${rows.length} ${rows.length === 1 ? 'lançamento' : 'lançamentos'}</div>
      <div class="tx-totals">
        <span class="muted">Saídas <strong>${brl(expenses)}</strong></span>
        <span class="muted">Entradas <strong class="pos">${brl(incomes)}</strong></span>
      </div>`;

    if (!rows.length) {
      const empty = hasAnyTransaction();
      listEl.innerHTML = emptyState({
        title: 'Nenhum lançamento encontrado',
        text: empty ? 'Nada neste período. Ajuste o mês, limpe os filtros ou mude a busca.' : 'Registre seu primeiro gasto ou entrada para começar.',
        actions: empty
          ? '<button class="btn" type="button" data-clear>Limpar filtros</button>'
          : '<button class="btn btn-primary" type="button" data-new>Novo lançamento</button>',
      });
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

    let html = txHeadHTML();
    for (const [ref, items] of groups) {
      const monthTotal = items.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amountCents, 0);
      html += `<div class="row-group">${esc(monthLabelCap(ref))} <span style="float:right;text-transform:none;letter-spacing:0">${brl(monthTotal)} em saídas</span></div>`;
      html += items.map((tx) => txRowHTML(tx)).join('');
    }
    if (rows.length > visible.length) {
      html += `<div style="padding:12px 16px;text-align:center">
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

  form.querySelector('#f-search').addEventListener('input', applyText);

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

  form.querySelector('[data-clear]').addEventListener('click', () => {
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
    const edit = event.target.closest('[data-edit]');
    if (edit) {
      event.stopPropagation();
      openTransactionForm({ id: edit.dataset.edit });
      return;
    }
    const del = event.target.closest('[data-del]');
    if (del) {
      event.stopPropagation();
      const tx = getTransaction(del.dataset.del);
      if (tx) deleteTransactionFlow(tx);
      return;
    }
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
