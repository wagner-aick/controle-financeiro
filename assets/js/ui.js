import { brl, monthLabelCap } from './format.js';
import { addMonths, monthOf, todayISO } from './model.js';

/** Estado da interface (independente dos dados). */
export const ui = {
  route: 'dashboard',
  month: monthOf(todayISO()),
  cardId: null,
  txPage: 200,
  filters: {
    q: '',
    type: 'expense',
    accountId: '',
    categoryId: '',
    personId: '',
    from: '',
    to: '',
  },
};

export function resetFilters(month = ui.month) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  ui.filters = {
    q: '',
    type: 'expense',
    accountId: '',
    categoryId: '',
    personId: '',
    from: `${month}-01`,
    to: `${month}-${String(last).padStart(2, '0')}`,
  };
  ui.txPage = 200;
}

export const NAV = [
  { id: 'dashboard', label: 'Visão geral', icon: 'grid', mobile: true },
  { id: 'transactions', label: 'Lançamentos', icon: 'list', mobile: true },
  { id: 'invoices', label: 'Faturas', icon: 'receipt', mobile: true },
  { id: 'accounts', label: 'Contas e cartões', icon: 'card', mobile: true, mobileLabel: 'Contas' },
  { id: 'people', label: 'Pessoas', icon: 'users', mobile: false },
  { id: 'settings', label: 'Ajustes', icon: 'sliders', mobile: true },
];

const ICONS = {
  grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.6"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
  receipt: '<path d="M6 2.5h12V22l-3-1.8-3 1.8-3-1.8L6 22Z"/><path d="M9.5 7.5h5M9.5 11h5M9.5 14.5h3"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2.2"/><path d="M2.5 10h19"/><path d="M6 15h3"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="3.6"/><path d="M21.5 21v-2a4 4 0 0 0-3-3.85"/><path d="M16.5 3.2a3.6 3.6 0 0 1 0 7.6"/>',
  sliders: '<path d="M4 21v-6.5M4 10.5V3M12 21v-9M12 8V3M20 21v-4M20 13V3"/><path d="M1.5 14.5h5M9.5 8h5M17.5 17h5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  pencil: '<path d="M16.6 3.4a2.9 2.9 0 0 1 4.1 4.1L7.3 20.9 2.5 22l1.1-4.8Z"/><path d="m14.5 5.5 4 4"/>',
  trash: '<path d="M3.5 6h17M8.5 6V3.8h7V6M18.8 6l-1 14.2H6.2L5.2 6"/><path d="M10 10.5v6M14 10.5v6"/>',
  search: '<circle cx="11" cy="11" r="7.2"/><path d="m20.5 20.5-4.4-4.4"/>',
  download: '<path d="M12 3.5v11.5"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M4 20.5h16"/>',
  image: '<rect x="3" y="4.5" width="18" height="15" rx="2.2"/><circle cx="8.8" cy="10" r="1.7"/><path d="m4 17.5 4.6-4.6 3.4 3.4 2.4-2.4 5.3 5.3"/>',
  upload: '<path d="M12 20.5V9"/><path d="m7.5 13.5 4.5-4.5 4.5 4.5"/><path d="M4 3.5h16"/>',
  chevronLeft: '<path d="m14.5 5-7 7 7 7"/>',
  chevronRight: '<path d="m9.5 5 7 7-7 7"/>',
  chevronDown: '<path d="m6 9.5 6 6 6-6"/>',
  x: '<path d="M6 6 18 18M18 6 6 18"/>',
  check: '<path d="m4.5 12.5 5 5 10-11"/>',
  refresh: '<path d="M20.5 12a8.5 8.5 0 1 1-2.5-6"/><path d="M20.5 3.5v6h-6"/>',
  alert: '<path d="M12 9.5v4.5M12 17.5h.01"/><path d="M10.2 3.9 2.4 17.5a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.8 3.9a2 2 0 0 0-3.6 0Z"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  tag: '<path d="M3 3h7.5l10 10a2 2 0 0 1 0 2.8l-4.7 4.7a2 2 0 0 1-2.8 0L3 10.5Z"/><path d="M7.5 7.5h.01"/>',
  wallet: '<path d="M20 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6"/><path d="M17 14h.01"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  arrowUp: '<path d="M12 20V5"/><path d="m5.5 11.5 6.5-6.5 6.5 6.5"/>',
  arrowDown: '<path d="M12 4v15"/><path d="m5.5 12.5 6.5 6.5 6.5-6.5"/>',
};

export function icon(name, size = 16) {
  const body = ICONS[name] || '';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

export function debounce(fn, wait = 220) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

/* ------------------------------------------------------------------ toasts */

export function toast(message, kind = '') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`.trim();
  el.textContent = message;
  while (root.children.length >= 3) root.firstElementChild.remove();
  root.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    const remove = () => el.remove();
    el.addEventListener('animationend', remove, { once: true });
    setTimeout(remove, 400);
  }, kind === 'error' ? 5200 : 2800);
}

/* ------------------------------------------------------------------ modal */

let modalStack = [];

export function openModal({ title, body, footer = '', narrow = false, onMount, onClose, formId = 'modal-form' }) {
  const root = document.getElementById('modal-root');
  const previousFocus = document.activeElement;
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal${narrow ? ' narrow' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-head">
        <h2 class="modal-title" id="modal-title">${esc(title)}</h2>
        <button type="button" class="btn btn-icon" data-modal-close aria-label="Fechar">${icon('x')}</button>
      </div>
      <form id="${formId}" novalidate>
        <div class="modal-body">${body}</div>
        ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
      </form>
    </div>`;
  root.appendChild(backdrop);
  document.body.classList.add('modal-open');

  let closing = false;
  const close = () => {
    if (closing) return;
    closing = true;
    backdrop.classList.add('closing');
    setTimeout(() => backdrop.remove(), 140);
    modalStack = modalStack.filter((m) => m !== close);
    if (!modalStack.length) document.body.classList.remove('modal-open');
    if (onClose) onClose();
    if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus();
  };

  modalStack.push(close);
  backdrop.addEventListener('mousedown', (event) => {
    if (event.target === backdrop) close();
  });
  backdrop.querySelector('[data-modal-close]').addEventListener('click', close);

  const modal = backdrop.querySelector('.modal');
  if (onMount) onMount({ modal, close, form: backdrop.querySelector('form') });

  const firstInput = modal.querySelector('input:not([type=hidden]), select, textarea, button[type=submit]');
  if (firstInput) setTimeout(() => firstInput.focus({ preventScroll: true }), 40);

  return { close, modal };
}

export function closeTopModal() {
  const close = modalStack[modalStack.length - 1];
  if (close) close();
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && modalStack.length) {
    event.preventDefault();
    closeTopModal();
  }
});

export function confirmDialog({
  title = 'Confirmar',
  message = '',
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  danger = false,
}) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value, close) => {
      if (settled) return;
      settled = true;
      resolve(value);
      close();
    };
    const { close } = openModal({
      title,
      narrow: true,
      body: `<p style="font-size:13.5px;line-height:1.55;color:var(--ink-2)">${message}</p>`,
      footer: `
        <button type="button" class="btn" data-cancel>${esc(cancelLabel)}</button>
        <button type="submit" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" style="${danger ? 'border-color:var(--neg)' : ''}">${esc(confirmLabel)}</button>`,
      onMount: ({ form, modal, close: closeFn }) => {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          finish(true, closeFn);
        });
        modal.querySelector('[data-cancel]').addEventListener('click', () => finish(false, closeFn));
      },
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      },
    });
    void close;
  });
}

/* ------------------------------------------------------------------ formatação auxiliar */

export function amountClass(type) {
  return type === 'income' ? 'pos' : '';
}

export function monthNavHTML() {
  return `
    <div class="month-nav">
      <button class="btn btn-icon" type="button" data-action="month-prev" aria-label="Mês anterior">${icon('chevronLeft')}</button>
      <div class="month-label">${esc(monthLabelCap(ui.month))}</div>
      <button class="btn btn-icon" type="button" data-action="month-next" aria-label="Próximo mês">${icon('chevronRight')}</button>
    </div>`;
}

export function isCurrentMonth() {
  return ui.month === monthOf(todayISO());
}

export function shiftMonth(delta) {
  ui.month = addMonths(ui.month, delta);
}

export function brlHTML(cents) {
  const value = Number(cents) || 0;
  return `${value < 0 ? '−' : ''}${brl(Math.abs(value))}`;
}

export function accountLabel(account) {
  if (!account) return '—';
  return account.kind === 'credit' ? account.name : account.name;
}

export function methodLabel(method) {
  return {
    credit: 'Crédito',
    pix: 'Pix',
    cash: 'Dinheiro',
    debit: 'Débito',
    boleto: 'Boleto',
    transfer: 'Transferência',
  }[method] || '—';
}

export const METHODS = ['credit', 'pix', 'debit', 'cash', 'boleto', 'transfer'];
