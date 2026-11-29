/** Formatação e parsing — pt-BR, centavos inteiros. */

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function brl(cents) {
  const value = (Number(cents) || 0) / 100;
  return brlFormatter.format(value);
}

/** "R$ 1.234,56" sem o símbolo, útil em tabelas */
export function money(cents) {
  return numberFormatter.format((Number(cents) || 0) / 100);
}

export function pct(ratio, digits = 0) {
  if (ratio == null || !Number.isFinite(ratio)) return '—';
  return `${(ratio * 100).toFixed(digits).replace('.', ',')}%`;
}

/**
 * Converte texto digitado em centavos.
 * Aceita "1.234,56", "1234,56", "1234.56", "R$ 12", "12,5", "-30".
 * Retorna null quando não há número.
 */
export function parseMoney(input) {
  if (typeof input === 'number') return Math.round(input * 100);
  let text = String(input ?? '').trim();
  if (!text) return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  text = text.replace(/[^\d.,-]/g, '');
  if (text.startsWith('-')) {
    negative = true;
    text = text.slice(1);
  }
  text = text.replace(/-/g, '');
  if (!text) return null;

  const hasComma = text.includes(',');
  let intPart;
  let decPart = '';

  if (hasComma) {
    const lastComma = text.lastIndexOf(',');
    intPart = text.slice(0, lastComma).replace(/\./g, '');
    decPart = text.slice(lastComma + 1).replace(/\D/g, '');
  } else if ((text.match(/\./g) || []).length > 1) {
    intPart = text.replace(/\./g, '');
  } else if (/\.\d{3}$/.test(text) && !/\.\d{1,2}$/.test(text)) {
    intPart = text.replace(/\./g, '');
  } else {
    const [i, d = ''] = text.split('.');
    intPart = i;
    decPart = d;
  }

  intPart = intPart.replace(/\D/g, '') || '0';
  decPart = decPart.replace(/\D/g, '');
  if (!intPart && !decPart) return null;

  const cents = Number(intPart) * 100 + Number((decPart + '00').slice(0, 2));
  if (!Number.isFinite(cents)) return null;
  return negative ? -cents : cents;
}

/** Valor pronto para preencher um input de formulário. */
export function moneyInput(cents) {
  return ((Number(cents) || 0) / 100).toFixed(2).replace('.', ',');
}

export function dateBR(iso) {
  if (!iso) return '—';
  const [y, m, d] = String(iso).split('-');
  return `${d}/${m}/${y}`;
}

export function dateShort(iso) {
  if (!iso) return '—';
  const [, m, d] = String(iso).split('-');
  return `${d}/${m}`;
}

export const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

export const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function monthLabel(ref, { short = false } = {}) {
  if (!ref) return '—';
  const [y, m] = String(ref).split('-').map(Number);
  return short ? `${MONTHS_SHORT[m - 1]}/${String(y).slice(2)}` : `${MONTHS[m - 1]} de ${y}`;
}

export function monthLabelCap(ref, opts) {
  const label = monthLabel(ref, opts);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

export function daysUntil(iso, today) {
  if (!iso) return null;
  const a = Date.UTC(...String(today).split('-').map((v, i) => (i === 1 ? Number(v) - 1 : Number(v))));
  const b = Date.UTC(...String(iso).split('-').map((v, i) => (i === 1 ? Number(v) - 1 : Number(v))));
  return Math.round((b - a) / 86400000);
}

/** Célula CSV segura para Excel pt-BR (separador ";"). */
export function csvCell(value) {
  const text = value == null ? '' : String(value);
  if (/[";\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCSV(headers, rows) {
  const all = [headers, ...rows];
  return '\uFEFF' + all.map((row) => row.map(csvCell).join(';')).join('\r\n');
}

export function downloadFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function todayStamp() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
