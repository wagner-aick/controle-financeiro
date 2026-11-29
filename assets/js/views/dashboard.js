import { state } from '../store.js';
import {
  monthlySummary,
  remainingCommitment,
  nextOpenInvoice,
  balancesByPerson,
  spendingCapacity,
  entriesFor,
  todayISO,
} from '../model.js';
import { brl, pct, monthLabelCap } from '../format.js';
import { ui, esc, icon } from '../ui.js';
import { txRowHTML, txHeadHTML, invoiceStatus, emptyState, creditAccounts } from '../components.js';
import { openTransactionForm } from '../forms.js';
import { accountMark } from '../brands.js';

export function renderDashboard(root) {
  const today = todayISO();
  const summary = monthlySummary(state.transactions, state.accounts, ui.month, { basis: 'purchase' });
  const balances = balancesByPerson(state.transactions, state.settlements, state.settings.personId);
  const toReceive = balances.reduce((sum, b) => sum + Math.max(0, b.openToReceiveCents), 0);
  const toPay = balances.reduce((sum, b) => sum + Math.max(0, b.openToPayCents), 0);
  const capacity = spendingCapacity({
    incomeCents: summary.incomeCents,
    expenseCents: summary.expenseCents,
    budgetCents: state.settings.monthlyBudgetCents,
  });
  const commitment = remainingCommitment(state.transactions, state.accounts, today);
  const ongoing = commitment.items.filter((item) => (item.tx.installments?.count || 1) > 1);
  const ongoingTotal = ongoing.reduce((sum, item) => sum + item.amountCents, 0);
  const cards = creditAccounts();
  const nextInvoices = cards
    .map((card) => ({ card, invoice: nextOpenInvoice(state.transactions, card, today) }))
    .filter((item) => item.invoice && item.invoice.totalCents > 0)
    .sort((a, b) => a.invoice.due.localeCompare(b.invoice.due));

  const incomeLines = summary.lines.filter((l) => l.type === 'income').length;
  const expenseLines = summary.lines.filter((l) => l.type === 'expense').length;

  const recent = [...state.transactions]
    .filter((tx) => tx.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 5);
  const recentList = recent.length
    ? recent
    : [...state.transactions].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);

  const accountTotals = new Map();
  for (const line of summary.lines) {
    if (line.type !== 'expense' || !line.account) continue;
    const current = accountTotals.get(line.account.id) || { account: line.account, amountCents: 0, count: 0 };
    current.amountCents += line.amountCents;
    current.count += 1;
    accountTotals.set(line.account.id, current);
  }
  const byAccount = [...accountTotals.values()].sort((a, b) => b.amountCents - a.amountCents);
  const maxAccount = byAccount.length ? byAccount[0].amountCents : 0;

  const categories = summary.byCategory
    .map((row) => ({ ...row, name: state.categories.find((c) => c.id === row.categoryId)?.name || 'Sem categoria' }))
    .sort((a, b) => b.amountCents - a.amountCents);
  const maxCategory = categories.length ? categories[0].amountCents : 0;
  const shownCategories = categories.slice(0, 6);

  const isEmpty = state.transactions.length === 0;
  const ratio = capacity.usedRatio;
  const barClass = ratio != null && ratio > 1 ? 'neg' : ratio != null && ratio > 0.8 ? 'warn' : '';

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Visão geral</h1>
        <p class="page-sub">${esc(monthLabelCap(ui.month))} · entradas e gastos do mês</p>
      </div>
    </div>

    <div class="stack">
    ${isEmpty ? `
      <section class="panel">
        ${emptyState({
          title: 'Comece pelo primeiro lançamento',
          text: 'Registre um gasto ou uma entrada. O app calcula faturas, parcelas e o seu saldo do mês automaticamente.',
          actions: `
            <button class="btn btn-primary" type="button" data-new>Novo lançamento</button>
            <a class="btn" href="#/accounts">Cadastrar cartão</a>`,
        })}
      </section>` : ''}

    <div class="kpis">
      <div class="kpi">
        <div class="kpi-label">${icon('arrowDown', 12)} Entradas</div>
        <div class="kpi-value ${summary.incomeCents > 0 ? 'pos' : ''}">${brl(summary.incomeCents)}</div>
        <div class="kpi-note">${incomeLines ? `${incomeLines} ${incomeLines === 1 ? 'lançamento' : 'lançamentos'}` : 'nenhuma entrada'}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">${icon('arrowUp', 12)} Saídas</div>
        <div class="kpi-value">${brl(summary.expenseCents)}</div>
        <div class="kpi-note">${expenseLines ? `${expenseLines} ${expenseLines === 1 ? 'lançamento' : 'lançamentos'}` : 'nenhum gasto'}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Saldo do mês</div>
        <div class="kpi-value ${summary.balanceCents < 0 ? 'neg' : summary.balanceCents > 0 ? 'pos' : ''}">${brl(summary.balanceCents)}</div>
        <div class="kpi-note">${summary.incomeCents > 0 ? `${pct(summary.expenseCents / summary.incomeCents)} da renda usada` : 'sem entradas no mês'}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">${toPay > toReceive ? 'A pagar' : 'A receber'}</div>
        <div class="kpi-value ${toPay > toReceive ? 'neg' : toReceive > 0 ? 'pos' : ''}">${brl(toPay > toReceive ? toPay : toReceive)}</div>
        <div class="kpi-note">${toPay > 0 && toReceive > 0
          ? `${toPay > toReceive ? `a receber ${brl(toReceive)}` : `você deve ${brl(toPay)}`}`
          : toPay > 0
            ? 'a outras pessoas'
            : toReceive > 0
              ? 'de outras pessoas'
              : 'nada pendente'}</div>
      </div>
    </div>

    ${capacity.ceilingCents > 0 ? `
    <section class="panel">
      <div class="panel-head">
        <div class="panel-title">Limite de gastos <span class="panel-sub">${state.settings.monthlyBudgetCents > 0 ? 'definido por você' : 'baseado na renda do mês'}</span></div>
        <button class="link-btn" type="button" data-go="#/settings">ajustar</button>
      </div>
      <div class="panel-body">
        <div class="budget">
          <div class="budget-top">
            <span class="muted" style="font-size:12px">${brl(summary.expenseCents)} de ${brl(capacity.ceilingCents)}</span>
            <span class="budget-amount ${capacity.availableCents < 0 ? 'neg' : (ratio || 0) > 0.8 ? 'warn' : ''}">
              ${capacity.availableCents >= 0 ? `restam ${brl(capacity.availableCents)}` : `estourou ${brl(Math.abs(capacity.availableCents))}`}
            </span>
          </div>
          <div class="bar ${barClass}"><span style="width:${Math.min(100, Math.max(2, (ratio || 0) * 100))}%"></span></div>
          <div class="budget-top">
            <span class="muted" style="font-size:11.5px">${pct(ratio)} usado</span>
            <span class="muted" style="font-size:11.5px">${ongoingTotal > 0 ? `${brl(ongoingTotal)} em parcelas futuras` : 'sem parcelas futuras'}</span>
          </div>
        </div>
      </div>
    </section>` : ''}

    <div class="grid-2">
      <section class="panel cat-panel">
        <div class="panel-head">
          <div class="panel-title">Gastos por categoria</div>
          <span class="panel-sub">${esc(monthLabelCap(ui.month, { short: true }))}</span>
        </div>
        <div class="panel-body">
          ${shownCategories.length ? `
            <div class="cat-list">
              ${shownCategories.map((c) => `
                <div class="cat-item">
                  <span class="cat-name">${esc(c.name)}</span>
                  <span class="cat-value">${brl(c.amountCents)}</span>
                  <div class="bar"><span style="width:${maxCategory ? Math.max(2, (c.amountCents / maxCategory) * 100) : 0}%"></span></div>
                </div>`).join('')}
            </div>
            ${categories.length > shownCategories.length ? `<p class="field-hint" style="margin-top:12px">+ ${categories.length - shownCategories.length} categorias com gasto no mês</p>` : ''}
            <div class="cat-foot">
              <span>Total em saídas</span>
              <strong>${brl(summary.expenseCents)}</strong>
            </div>
          ` : emptyState({ title: 'Sem gastos no período', text: 'Nenhum gasto registrado neste mês.' })}
        </div>
      </section>

      <section class="panel cat-panel">
        <div class="panel-head">
          <div class="panel-title">Gastos por conta</div>
          <a class="link-btn" href="#/accounts">ver contas</a>
        </div>
        <div class="panel-body">
          ${byAccount.length ? `
            <div class="cat-list">
              ${byAccount.map((item) => `
                <div class="acc-line">
                  ${accountMark(item.account, 26)}
                  <span class="acc-line-text">
                    <span class="acc-line-name">${esc(item.account.name)}</span>
                    <span class="acc-line-sub">${item.count} ${item.count === 1 ? 'lançamento' : 'lançamentos'}</span>
                  </span>
                  <span class="cat-value">${brl(item.amountCents)}</span>
                  <div class="bar"><span style="width:${maxAccount ? Math.max(2, (item.amountCents / maxAccount) * 100) : 0}%"></span></div>
                </div>`).join('')}
            </div>
            <div class="cat-foot">
              <span>Total em saídas</span>
              <strong>${brl(summary.expenseCents)}</strong>
            </div>
          ` : emptyState({ title: 'Nenhuma conta usada no mês', text: 'Os gastos aparecem aqui separados por cartão ou conta.' })}
        </div>
      </section>
    </div>

    <div class="grid-2 top">
    <section class="panel">
      <div class="panel-head">
        <div class="panel-title">Próximas faturas</div>
        <a class="link-btn" href="#/invoices">ver faturas</a>
      </div>
      <div class="panel-body tight">
        ${nextInvoices.length ? nextInvoices.map(({ card, invoice }) => {
          const status = invoiceStatus(invoice, today);
          return `
            <div class="row row-2">
              <div class="row-lead">
                ${accountMark(card, 24)}
                <div class="row-lead-text">
                  <div class="desc-title">${esc(card.name)}</div>
                  <div class="desc-sub">fatura ${esc(monthLabelCap(invoice.ref, { short: true }))} · ${esc(status.label)}</div>
                </div>
              </div>
              <div class="c-amount">${brl(invoice.totalCents)}</div>
            </div>`;
        }).join('') : cards.length
          ? emptyState({ title: 'Sem faturas em aberto', text: 'As compras no cartão aparecem aqui assim que forem lançadas.' })
          : emptyState({
              title: 'Nenhum cartão cadastrado',
              text: 'Cadastre um cartão com dia de fechamento e vencimento para o app calcular as faturas.',
              actions: `<a class="btn" href="#/accounts">Cadastrar cartão</a>`,
            })}
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <div class="panel-title">Parcelas em andamento</div>
        <span class="panel-sub">${ongoingTotal > 0 ? brl(ongoingTotal) : ''}</span>
      </div>
      <div class="panel-body tight">
        ${ongoing.length ? ongoing.slice(0, 4).map((item) => {
          const entries = entriesFor(item.tx, item.account);
          const paid = entries.length - item.entries.length;
          return `
            <div class="row row-2">
              <div>
                <div class="desc-title">${esc(item.tx.description)}</div>
                <div class="desc-sub">${paid}/${entries.length} pagas · até ${esc(monthLabelCap(item.last.ref, { short: true }))} · ${esc(item.account.name)}</div>
              </div>
              <div class="c-amount">${brl(item.amountCents)}<span class="inst">restante</span></div>
            </div>`;
        }).join('') : emptyState({ title: 'Nenhuma parcela futura', text: 'Compras parceladas no cartão aparecem aqui com a data da última parcela.' })}
      </div>
    </section>
    </div>

    <section class="panel">
      <div class="panel-head">
        <div class="panel-title">Últimos lançamentos</div>
        <a class="link-btn" href="#/transactions">ver todos</a>
      </div>
      ${recentList.length ? `
        ${txHeadHTML()}
        ${recentList.map((tx) => txRowHTML(tx, { interactive: false, actions: false })).join('')}
      ` : `<div class="panel-body tight">${emptyState({ title: 'Nada por aqui ainda' })}</div>`}
    </section>
    </div>
  `;

  root.querySelectorAll('[data-go]').forEach((el) => {
    el.addEventListener('click', () => { location.hash = el.dataset.go; });
  });
  root.querySelectorAll('[data-new]').forEach((el) => {
    el.addEventListener('click', () => openTransactionForm());
  });
}
