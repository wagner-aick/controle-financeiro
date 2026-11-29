import { state } from '../store.js';
import { invoiceList, invoiceDates, entriesFor, addMonths, todayISO, monthOf } from '../model.js';
import { brl, dateBR, dateShort, monthLabelCap, toCSV, downloadFile, todayStamp, pct } from '../format.js';
import { ui, esc, icon, toast } from '../ui.js';
import { invoiceStatus, emptyState, creditAccounts, cardMeta } from '../components.js';

let expanded = new Set();

function invoiceRows(card, today) {
  const list = invoiceList(state.transactions, card);
  const current = monthOf(today);
  const byRef = new Map(list.map((inv) => [inv.ref, inv]));

  for (let i = 0; i <= 11; i++) {
    const ref = addMonths(current, i);
    if (!byRef.has(ref)) {
      const { close, due } = invoiceDates(ref, card.closingDay || 1, card.dueDay || 10);
      byRef.set(ref, { ref, close, due, totalCents: 0, lines: [] });
    }
  }
  for (const inv of list) {
    if (inv.ref < current && !byRef.has(inv.ref)) byRef.set(inv.ref, inv);
  }
  return [...byRef.values()].sort((a, b) => a.ref.localeCompare(b.ref));
}

function limitUsage(card, today) {
  const list = invoiceList(state.transactions, card);
  const open = list.filter((inv) => inv.due >= today).reduce((sum, inv) => sum + inv.totalCents, 0);
  if (!card.limitCents) return null;
  return { open, limit: card.limitCents, ratio: open / card.limitCents };
}

export function renderInvoices(root) {
  const today = todayISO();
  const cards = creditAccounts();
  const active = cards.find((c) => c.id === ui.cardId) || cards[0] || null;

  if (!active) {
    root.innerHTML = `
      <div class="page-head"><div>
        <h1 class="page-title">Faturas</h1>
        <p class="page-sub">Acompanhe o que vence em cada cartão.</p>
      </div></div>
      <section class="panel">${emptyState({
        title: 'Nenhum cartão de crédito',
        text: 'Cadastre um cartão com dia de fechamento e vencimento. O app distribui as compras parceladas nas faturas certas.',
        actions: '<a class="btn btn-primary" href="#/accounts">Cadastrar cartão</a>',
      })}</section>`;
    return;
  }

  ui.cardId = active.id;
  const rows = invoiceRows(active, today);
  const usage = limitUsage(active, today);
  const nextInvoices = rows.filter((inv) => inv.due >= today).slice(0, 12);
  const forecast = nextInvoices.reduce((sum, inv) => sum + inv.totalCents, 0);

  const installments = state.transactions
    .filter((tx) => tx.accountId === active.id && tx.type === 'expense' && (tx.installments?.count || 1) > 1)
    .map((tx) => {
      const entries = entriesFor(tx, active);
      const paid = entries.filter((e) => e.due < today).length;
      const remaining = entries.filter((e) => e.due >= today);
      return { tx, entries, paid, remaining };
    })
    .filter((item) => item.remaining.length > 0)
    .sort((a, b) => a.remaining[a.remaining.length - 1].due.localeCompare(b.remaining[b.remaining.length - 1].due));

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Faturas</h1>
        <p class="page-sub">${esc(monthLabelCap(monthOf(today)))} · ${brl(forecast)} previstos nos próximos meses</p>
      </div>
      <button class="btn" type="button" data-export>${icon('download', 14)} Exportar fatura</button>
    </div>

    ${cards.length > 1 ? `<div class="chips-select" style="margin-bottom:14px">
      ${cards.map((card) => `<button type="button" class="chip-option ${card.id === active.id ? 'on' : ''}" data-card="${esc(card.id)}">${esc(card.name)}</button>`).join('')}
    </div>` : ''}

    <section class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title">${esc(active.name)}</div>
          <div class="panel-sub">${esc(cardMeta(active))}</div>
        </div>
        ${usage ? `<div style="text-align:right">
          <div class="panel-title">${brl(usage.open)} <span class="panel-sub">de ${brl(usage.limit)}</span></div>
          <div class="panel-sub">${pct(usage.ratio)} do limite em aberto</div>
        </div>` : ''}
      </div>
      ${usage ? `<div class="panel-body pad-sm"><div class="bar ${usage.ratio > 1 ? 'neg' : usage.ratio > 0.8 ? 'warn' : ''}"><span style="width:${Math.min(100, Math.max(2, usage.ratio * 100))}%"></span></div></div>` : ''}
      <div class="panel-body tight" id="invoice-list">
        ${rows.map((inv) => {
          const isOpen = expanded.has(inv.ref);
          const status = inv.totalCents === 0 ? { label: 'sem lançamentos', kind: '' } : invoiceStatus(inv, today);
          return `
            <div class="row row-invoice" data-ref="${inv.ref}" tabindex="0" role="button" aria-expanded="${isOpen}">
              <div class="inv-title">
                <div class="desc-title" style="text-transform:capitalize">${esc(monthLabelCap(inv.ref))}</div>
                <div class="desc-sub">fecha ${dateShort(inv.close)} · vence ${dateShort(inv.due)}</div>
              </div>
              <div class="inv-status">${inv.totalCents > 0 ? `<span class="chip ${status.kind ? `chip-${status.kind}` : ''}">${esc(status.label)}</span>` : '<span class="chip">sem lançamentos</span>'}</div>
              <div class="c-amount inv-amount">${brl(inv.totalCents)}</div>
              <div class="muted inv-items" style="font-size:11.5px">${inv.lines.length ? `${inv.lines.length} ${inv.lines.length === 1 ? 'item' : 'itens'}` : ''}</div>
              <div class="muted inv-chev">${icon(isOpen ? 'chevronDown' : 'chevronRight', 15)}</div>
            </div>
            ${isOpen ? `<div class="panel-body" style="background:var(--surface-2);border-bottom:1px solid var(--line)">
              ${inv.lines.length ? `<div style="display:grid;gap:8px">
                ${[...inv.lines].sort((a, b) => a.tx.date.localeCompare(b.tx.date)).map(({ tx, entry }) => `
                  <div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;font-size:12.5px">
                    <div style="min-width:0">
                      <div class="desc-title">${esc(tx.description)}</div>
                      <div class="desc-sub">${esc(dateBR(tx.date))} · ${esc(state.categories.find((c) => c.id === tx.categoryId)?.name || 'Sem categoria')}${entry.count > 1 ? ` · parcela ${entry.index}/${entry.count}` : ''}</div>
                    </div>
                    <div style="font-variant-numeric:tabular-nums">${brl(entry.amountCents)}</div>
                  </div>`).join('')}
              </div>` : '<p class="field-hint">Nenhuma compra nesta fatura.</p>'}
            </div>` : ''}`;
        }).join('')}
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <div class="panel-title">Compras parceladas em andamento</div>
        <span class="panel-sub">${installments.length} ${installments.length === 1 ? 'compra' : 'compras'}</span>
      </div>
      <div class="panel-body tight">
        ${installments.length ? installments.map(({ tx, entries, paid, remaining }) => {
          const last = remaining[remaining.length - 1];
          return `
            <div class="row row-installment">
              <div class="inst-name">
                <div class="desc-title">${esc(tx.description)}</div>
                <div class="desc-sub">${entries[0].count}x de ${brl(entries[0].amountCents)} · até ${esc(monthLabelCap(last.ref, { short: true }))}</div>
              </div>
              <div class="inst-progress">
                <div class="desc-sub" style="margin:0 0 4px">${paid} de ${entries.length} pagas</div>
                <div class="bar"><span style="width:${Math.max(3, (paid / entries.length) * 100)}%"></span></div>
              </div>
              <div class="c-amount inst-amount" style="font-size:12px">${brl(remaining.reduce((s, e) => s + e.amountCents, 0))}<span class="inst">restante</span></div>
              <button class="btn btn-icon inst-action" type="button" data-edit="${esc(tx.id)}" aria-label="Editar">${icon('pencil', 14)}</button>
            </div>`;
        }).join('') : emptyState({
          title: 'Nenhum parcelamento ativo',
          text: 'Compras divididas em parcelas continuam aparecendo aqui até a última fatura.',
        })}
      </div>
    </section>
  `;

  root.querySelectorAll('[data-card]').forEach((el) => {
    el.addEventListener('click', () => {
      ui.cardId = el.dataset.card;
      expanded = new Set();
      renderInvoices(root);
    });
  });

  root.querySelectorAll('[data-ref]').forEach((row) => {
    const toggle = () => {
      if (expanded.has(row.dataset.ref)) expanded.delete(row.dataset.ref);
      else expanded.add(row.dataset.ref);
      renderInvoices(root);
    };
    row.addEventListener('click', toggle);
    row.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggle();
      }
    });
  });

  root.querySelectorAll('[data-edit]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const { openTransactionForm } = await import('../forms.js');
      openTransactionForm({ id: btn.dataset.edit });
    });
  });

  root.querySelector('[data-export]').addEventListener('click', () => exportInvoiceCSV(active, rows));
}

export function exportInvoiceCSV(card, rows) {
  const headers = ['Fatura', 'Vencimento', 'Data da compra', 'Descrição', 'Categoria', 'Parcela', 'Valor'];
  const body = [];
  for (const inv of rows) {
    for (const { tx, entry } of inv.lines) {
      body.push([
        monthLabelCap(inv.ref),
        dateBR(inv.due),
        dateBR(tx.date),
        tx.description,
        state.categories.find((c) => c.id === tx.categoryId)?.name || '',
        `${entry.index}/${entry.count}`,
        (entry.amountCents / 100).toFixed(2).replace('.', ','),
      ]);
    }
  }
  if (!body.length) {
    toast('Este cartão ainda não tem lançamentos.', 'error');
    return;
  }
  const slug = card.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
  downloadFile(`fatura-${slug}-${todayStamp()}.csv`, toCSV(headers, body), 'text/csv;charset=utf-8');
  toast(`${body.length} itens exportados.`);
}
