import { state, personName } from './store.js';
import { brl, dateShort, daysUntil } from './format.js';
import { esc, icon } from './ui.js';
import { todayISO } from './model.js';

export function accountById(id) {
  return state.accounts.find((a) => a.id === id) || null;
}

export function categoryById(id) {
  return state.categories.find((c) => c.id === id) || null;
}

/** Linha de lançamento usada na visão geral e em lançamentos. */
export function txRowHTML(tx, { interactive = true, actions = true, compact = false } = {}) {
  const account = accountById(tx.accountId);
  const category = categoryById(tx.categoryId);
  const count = tx.installments?.count || 1;
  const isIncome = tx.type === 'income';
  const other = tx.beneficiaryId && tx.beneficiaryId !== state.settings.personId ? personName(tx.beneficiaryId) : '';
  const payerOther = tx.payerId && tx.payerId !== state.settings.personId ? personName(tx.payerId) : '';
  const subParts = [];
  if (compact) {
    if (category) subParts.push(category.name);
    if (account) subParts.push(account.name);
  }
  if (tx.notes) subParts.push(tx.notes);
  if (other) subParts.push(`responsável: ${other}`);
  if (payerOther) subParts.push(`pago por ${payerOther}`);
  if (tx.seriesId) subParts.push('repetição mensal');

  return `
    <div class="row tx-row${compact ? ' compact' : ''}${interactive ? ' interactive' : ''}" ${interactive ? `data-tx="${esc(tx.id)}" tabindex="0" role="button"` : ''}>
      <div class="c-desc">
        <div class="desc-title">${esc(tx.description)}</div>
        ${subParts.length ? `<div class="desc-sub">${esc(subParts.join(' · '))}</div>` : ''}
      </div>
      <div class="c-meta">
        <span class="c-date">${esc(dateShort(tx.date))}</span>
        <span class="c-cat">${esc(category ? category.name : 'Sem categoria')}</span>
        <span class="sep">·</span>
        <span class="c-acc">${esc(account ? account.name : '—')}</span>
        <span class="sep">·</span>
        <span class="c-actions">
          ${actions && !compact ? `
            <button type="button" class="btn btn-icon" data-edit="${esc(tx.id)}" aria-label="Editar ${esc(tx.description)}">${icon('pencil', 14)}</button>
            <button type="button" class="btn btn-icon btn-danger" data-del="${esc(tx.id)}" aria-label="Excluir ${esc(tx.description)}">${icon('trash', 14)}</button>
          ` : ''}
        </span>
      </div>
      <div class="c-amount ${isIncome ? 'pos' : ''}">
        ${isIncome ? '+' : ''}${brl(tx.amountCents)}
        ${count > 1 ? `<span class="inst">${count}x de ${brl(Math.round(tx.amountCents / count))}</span>` : ''}
      </div>
    </div>`;
}

export function txHeadHTML() {
  return `
    <div class="row row-head tx-row">
      <span class="c-date">Data</span>
      <span class="c-desc">Descrição</span>
      <span class="c-cat">Categoria</span>
      <span class="c-acc">Conta</span>
      <span class="c-amount">Valor</span>
      <span class="c-actions"></span>
    </div>`;
}

export function invoiceStatus(invoice, today = todayISO()) {
  const days = daysUntil(invoice.due, today);
  if (days < 0) return { label: `venceu ${dateShort(invoice.due)}`, kind: 'neg' };
  if (days === 0) return { label: 'vence hoje', kind: 'warn' };
  if (days <= 7) return { label: `vence em ${days} ${days === 1 ? 'dia' : 'dias'}`, kind: 'warn' };
  return { label: `vence ${dateShort(invoice.due)}`, kind: '' };
}

export function chip(text, kind = '') {
  return `<span class="chip${kind ? ` chip-${kind}` : ''}">${esc(text)}</span>`;
}

/** Cartão de crédito: nome, fechamento, vencimento. */
export function cardMeta(account) {
  return `fecha dia ${account.closingDay || '—'} · vence dia ${account.dueDay || '—'}`;
}

export function emptyState({ title, text, actions = '' }) {
  return `
    <div class="empty">
      <div class="empty-title">${esc(title)}</div>
      ${text ? `<p class="empty-text">${esc(text)}</p>` : ''}
      ${actions ? `<div class="empty-actions">${actions}</div>` : ''}
    </div>`;
}

export function creditAccounts() {
  return state.accounts.filter((a) => a.kind === 'credit');
}
