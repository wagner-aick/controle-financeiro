const escText = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const GLYPHS = {
  wallet: '<path d="M3.5 8A2.5 2.5 0 0 1 6 5.5h11A2.5 2.5 0 0 1 19.5 8v9A2.5 2.5 0 0 1 17 19.5H6A2.5 2.5 0 0 1 3.5 17z"/><path d="M3.5 9.5h9.8a2 2 0 0 1 0 4H3.5"/>',
  bank: '<path d="M3 9.6 12 4.2l9 5.4"/><path d="M5.5 10.6v7.2M9.9 10.6v7.2M14.1 10.6v7.2M18.5 10.6v7.2"/><path d="M3.4 20h17.2"/>',
  cash: '<rect x="2.8" y="6.6" width="18.4" height="10.8" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.2 12h.01M17.8 12h.01"/>',
  savings: '<path d="M4.6 13.4a6.1 6.1 0 0 1 6.1-6.1h3.1a6.1 6.1 0 0 1 5.6 3.6h1.1v3.2h-1.5a6.1 6.1 0 0 1-2.7 2.9v1.8h-3v-1.2H9.3V19h-3v-2.1a6.1 6.1 0 0 1-1.7-3.5z"/><circle cx="8.6" cy="11.4" r=".9"/>',
  invest: '<path d="M4 19.4V13M9.6 19.4V8.8M15.2 19.4v-5.1M20.8 19.4V4"/><path d="M3 19.6h18.6"/>',
  card: '<rect x="2.8" y="5.4" width="18.4" height="13.2" rx="2.4"/><path d="M2.8 10h18.4"/><path d="M6 14.6h3.2"/>',
  other: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H11l2 2.4h4.5A2.5 2.5 0 0 1 20 9.9v6.6a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"/>',
};

export const BRANDS = [
  { id: 'nu', name: 'Nubank', color: '#820ad1', fg: '#ffffff', short: 'nu' },
  { id: 'inter', name: 'Inter', color: '#ff7a00', fg: '#ffffff', short: 'in' },
  { id: 'mp', name: 'Mercado Pago', color: '#0b9de0', fg: '#ffffff', short: 'MP' },
  { id: 'ml', name: 'Mercado Livre', color: '#ffe600', fg: '#2c2500', short: 'ML' },
  { id: 'c6', name: 'C6 Bank', color: '#242424', fg: '#ffffff', short: 'C6' },
  { id: 'itau', name: 'Itaú', color: '#ec7000', fg: '#ffffff', short: 'itaú' },
  { id: 'bradesco', name: 'Bradesco', color: '#cc092f', fg: '#ffffff', short: 'B' },
  { id: 'santander', name: 'Santander', color: '#ec0000', fg: '#ffffff', short: 'S' },
  { id: 'caixa', name: 'Caixa', color: '#0070af', fg: '#ffffff', short: 'CX' },
  { id: 'bb', name: 'Banco do Brasil', color: '#f9dd16', fg: '#2b2400', short: 'BB' },
  { id: 'picpay', name: 'PicPay', color: '#21c25e', fg: '#ffffff', short: 'P' },
  { id: 'neon', name: 'Neon', color: '#00a8e8', fg: '#ffffff', short: 'N' },
  { id: 'cea', name: 'C&A', color: '#111111', fg: '#ffffff', short: 'C&A' },
  { id: 'renner', name: 'Renner', color: '#e30613', fg: '#ffffff', short: 'R' },
  { id: 'riachuelo', name: 'Riachuelo', color: '#b4001f', fg: '#ffffff', short: 'R' },
  { id: 'magalu', name: 'Magalu', color: '#0086ff', fg: '#ffffff', short: 'M' },
  { id: 'amazon', name: 'Amazon', color: '#ff9900', fg: '#241300', short: 'a' },
  { id: 'shopee', name: 'Shopee', color: '#ee4d2d', fg: '#ffffff', short: 'S' },
  { id: 'shein', name: 'Shein', color: '#111111', fg: '#ffffff', short: 'S' },
  { id: 'paypal', name: 'PayPal', color: '#003087', fg: '#ffffff', short: 'PP' },
  { id: 'wise', name: 'Wise', color: '#9fe870', fg: '#163300', short: 'W' },
  { id: 'alelo', name: 'Alelo', color: '#f58220', fg: '#ffffff', short: 'A' },
  { id: 'vr', name: 'VR', color: '#00a650', fg: '#ffffff', short: 'VR' },
];

export const GENERIC_MARKS = [
  { id: 'wallet', name: 'Carteira' },
  { id: 'bank', name: 'Conta bancária' },
  { id: 'cash', name: 'Dinheiro' },
  { id: 'savings', name: 'Poupança' },
  { id: 'invest', name: 'Investimentos' },
  { id: 'card', name: 'Cartão' },
  { id: 'other', name: 'Outro' },
];

const BRAND_BY_ID = new Map(BRANDS.map((b) => [b.id, b]));
const GENERIC_BY_ID = new Map(GENERIC_MARKS.map((g) => [g.id, g]));

const NAME_HINTS = [
  [/nubank|roxinho/i, 'nu'],
  [/inter/i, 'inter'],
  [/mercado\s*pago|mercadopago/i, 'mp'],
  [/mercado\s*livre|mercadolivre/i, 'ml'],
  [/\bc6\b/i, 'c6'],
  [/ita[uú]/i, 'itau'],
  [/bradesco/i, 'bradesco'],
  [/santander/i, 'santander'],
  [/caixa/i, 'caixa'],
  [/banco\s*do\s*brasil|\bbb\b/i, 'bb'],
  [/picpay/i, 'picpay'],
  [/neon/i, 'neon'],
  [/c\s*&\s*a|\bcea\b/i, 'cea'],
  [/renner/i, 'renner'],
  [/riachuelo/i, 'riachuelo'],
  [/magalu|magazine/i, 'magalu'],
  [/amazon/i, 'amazon'],
  [/shopee/i, 'shopee'],
  [/shein/i, 'shein'],
  [/paypal/i, 'paypal'],
  [/wise/i, 'wise'],
  [/alelo/i, 'alelo'],
  [/\bvr\b|vale\s*refei/i, 'vr'],
];

export function guessIcon(name) {
  const value = String(name || '');
  for (const [pattern, id] of NAME_HINTS) if (pattern.test(value)) return id;
  return '';
}

function monogramScale(text) {
  const len = [...String(text)].length;
  if (len <= 1) return 0.46;
  if (len === 2) return 0.37;
  return 0.3;
}

function letterOf(name) {
  return String(name || '?').trim().charAt(0).toUpperCase() || '?';
}

export function markHTML(icon, name, size = 28) {
  const style = `--mk-size:${size}px`;
  const brand = BRAND_BY_ID.get(icon);
  if (brand) {
    const fs = Math.round(size * monogramScale(brand.short) * 10) / 10;
    return `<span class="mark" style="${style};--mk-fs:${fs}px;--mk-bg:${brand.color};--mk-fg:${brand.fg}" aria-hidden="true"><span class="mark-t">${escText(brand.short)}</span></span>`;
  }
  const generic = GENERIC_BY_ID.get(icon);
  if (generic && size >= 20) {
    return `<span class="mark mark-line" style="${style}" aria-hidden="true"><svg viewBox="0 0 24 24" width="${Math.round(size * 0.58)}" height="${Math.round(size * 0.58)}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[generic.id]}</svg></span>`;
  }
  const letter = letterOf(name);
  const scale = size >= 20 ? monogramScale(letter) : 0.54;
  const fs = Math.round(size * scale * 10) / 10;
  return `<span class="mark" style="${style};--mk-fs:${fs}px;--mk-bg:var(--line);--mk-fg:var(--ink-2)" aria-hidden="true"><span class="mark-t">${escText(letter)}</span></span>`;
}

export function accountMark(account, size = 28) {
  if (!account) return markHTML('', '', size);
  return markHTML(account.icon, account.name, size);
}

export function markSpec(icon, name) {
  const brand = BRAND_BY_ID.get(icon);
  if (brand) return { bg: brand.color, fg: brand.fg, text: brand.short, outline: false };
  return { bg: null, fg: null, text: letterOf(name), outline: true };
}

export function pickerHTML(selected, kind = 'credit') {
  const genericOrder = kind === 'credit' ? ['card', 'wallet', 'other'] : ['wallet', 'bank', 'cash', 'savings', 'invest', 'card', 'other'];
  const generic = genericOrder.map((id) => GENERIC_MARKS.find((g) => g.id === id)).filter(Boolean);
  const tile = (id, label, inner) => `
    <button type="button" class="mark-tile ${selected === id ? 'on' : ''}" data-mark="${id}" title="${escText(label)}" aria-label="${escText(label)}" aria-pressed="${selected === id}">${inner}</button>`;
  return `
    <div class="mark-picker" role="group" aria-label="Ícone da conta">
      ${tile('', 'Inicial do nome', markHTML('', 'A', 28))}
      ${generic.map((g) => tile(g.id, g.name, markHTML(g.id, '', 28))).join('')}
      <span class="mark-divider" aria-hidden="true"></span>
      ${BRANDS.map((b) => tile(b.id, b.name, markHTML(b.id, b.name, 28))).join('')}
    </div>`;
}
