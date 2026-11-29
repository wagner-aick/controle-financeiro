import { state, personName } from './store.js';
import { brl, dateBR, todayStamp } from './format.js';
import { ui, methodLabel } from './ui.js';
import { markSpec } from './brands.js';

const SCALE = 2;
const W = 880;
const PAD = 24;
const PAGE_H = 1244;
const TOP = 136;
const ROW_H = 72;
const FOOT_H = 56;
const CARD_W = W - PAD * 2;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

const C = {
  bg: '#f4f4f1',
  card: '#ffffff',
  ink: '#15171a',
  ink2: '#3f4448',
  muted: '#74797f',
  line: '#e9e9e3',
  soft: '#f1f1ec',
  accent: '#1d5c4d',
  accentSoft: '#e7f0ec',
  neg: '#a53c2c',
  negSoft: '#fbeae7',
};

const f = (size, weight = 400) => `${weight} ${size}px ${FONT}`;

function fit(ctx, text, maxWidth) {
  const value = String(text ?? '');
  if (ctx.measureText(value).width <= maxWidth) return value;
  let cut = value;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
  return `${cut}…`;
}

function filtersLine() {
  const parts = [];
  const { accountId, categoryId, personId, from, to, q } = ui.filters;
  if (accountId) parts.push(state.accounts.find((a) => a.id === accountId)?.name || '');
  if (categoryId) parts.push(state.categories.find((c) => c.id === categoryId)?.name || '');
  if (personId) parts.push(state.people.find((p) => p.id === personId)?.name || '');
  if (q) parts.push(`"${q}"`);
  if (from && to) parts.push(`${dateBR(from)} a ${dateBR(to)}`);
  else if (from) parts.push(`desde ${dateBR(from)}`);
  else if (to) parts.push(`até ${dateBR(to)}`);
  return parts.filter(Boolean).join(' · ') || 'Todos os gastos';
}

function drawMark(ctx, spec, x, y, size) {
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, size * 0.3);
  if (spec.outline) {
    ctx.fillStyle = C.soft;
    ctx.fill();
  } else {
    ctx.fillStyle = spec.bg;
    ctx.fill();
  }
  const len = [...spec.text].length;
  const fs = Math.max(7, Math.round(size * (len <= 1 ? 0.46 : len === 2 ? 0.37 : 0.3) * 10) / 10);
  ctx.fillStyle = spec.outline ? C.muted : spec.fg;
  ctx.font = f(fs, 700);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(fit(ctx, spec.text, size - 4), x + size / 2, y + size / 2 + 0.2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function chip(ctx, text, right, y) {
  ctx.font = f(10, 600);
  const width = Math.min(140, ctx.measureText(text).width + 16);
  const x = right - width;
  ctx.beginPath();
  ctx.roundRect(x, y, width, 19, 9.5);
  ctx.fillStyle = C.negSoft;
  ctx.fill();
  ctx.fillStyle = C.neg;
  ctx.textAlign = 'center';
  ctx.fillText(fit(ctx, text, width - 12), x + width / 2, y + 13.5);
  ctx.textAlign = 'left';
}

function subLine(tx, account) {
  const parts = [];
  if (account) parts.push(account.name);
  const count = tx.installments?.count || 1;
  if (count > 1) parts.push(`${count}x de ${brl(Math.round(tx.amountCents / count))}`);
  else if (tx.method) parts.push(methodLabel(tx.method));
  return parts.join(' · ');
}

function drawRow(ctx, tx, y, isLast) {
  const account = state.accounts.find((a) => a.id === tx.accountId);
  const left = PAD + 18;
  const right = W - PAD - 18;
  const mark = 36;

  drawMark(ctx, markSpec(account?.icon, account?.name), left, y + (ROW_H - mark) / 2, mark);

  const textX = left + mark + 14;
  const amountW = 152;
  const textW = right - textX - amountW - 16;

  ctx.fillStyle = C.ink;
  ctx.font = f(13.5, 650);
  ctx.fillText(fit(ctx, String(tx.description).toUpperCase(), textW), textX, y + 30);

  ctx.fillStyle = C.muted;
  ctx.font = f(11.5, 400);
  ctx.fillText(fit(ctx, subLine(tx, account), textW), textX, y + 49);

  ctx.fillStyle = C.neg;
  ctx.font = f(14, 650);
  ctx.textAlign = 'right';
  ctx.fillText(`−${brl(tx.amountCents)}`, right, y + 30);
  ctx.textAlign = 'left';

  const other = tx.beneficiaryId && tx.beneficiaryId !== state.settings.personId ? personName(tx.beneficiaryId) : '';
  if (other) chip(ctx, other, right, y + 40);

  if (!isLast) {
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, y + ROW_H + 0.5);
    ctx.lineTo(right, y + ROW_H + 0.5);
    ctx.stroke();
  }
}

function drawHeader(ctx, rows, pageIndex, pageCount) {
  const right = W - PAD;

  ctx.fillStyle = C.muted;
  ctx.font = f(10.5, 650);
  ctx.fillText('FINANÇAS', PAD, 46);

  ctx.fillStyle = C.ink;
  ctx.font = f(23, 650);
  ctx.fillText('Extrato de gastos', PAD, 76);

  const label = fit(ctx, filtersLine(), 400);
  ctx.font = f(12, 500);
  const pillW = Math.min(430, ctx.measureText(label).width + 28);
  ctx.beginPath();
  ctx.roundRect(right - pillW, 34, pillW, 34, 17);
  ctx.fillStyle = C.card;
  ctx.fill();
  ctx.fillStyle = C.ink2;
  ctx.textAlign = 'right';
  ctx.fillText(label, right - 14, 56);
  ctx.textAlign = 'left';

  const total = rows.reduce((s, t) => s + t.amountCents, 0);
  ctx.font = f(12.5, 650);
  ctx.fillStyle = C.ink;
  const totalText = `${brl(total)} em gastos`;
  ctx.fillText(totalText, PAD, 110);
  const totalW = ctx.measureText(totalText).width;
  ctx.font = f(12.5, 400);
  ctx.fillStyle = C.muted;
  const countText = `${rows.length} ${rows.length === 1 ? 'lançamento' : 'lançamentos'}`;
  ctx.fillText(countText, PAD + totalW + 8, 110);

  if (pageCount > 1) {
    ctx.textAlign = 'right';
    ctx.fillStyle = C.muted;
    ctx.font = f(11, 500);
    ctx.fillText(`${pageIndex + 1} / ${pageCount}`, right, 110);
    ctx.textAlign = 'left';
  }
}

function drawFooter(ctx, height) {
  ctx.fillStyle = C.muted;
  ctx.font = f(10.5, 400);
  ctx.fillText(`gerado em ${new Date().toLocaleString('pt-BR')}`, PAD, height - 24);
  ctx.textAlign = 'right';
  ctx.fillText('Finanças', W - PAD, height - 24);
  ctx.textAlign = 'left';
}

function renderPage(rows, pageIndex, pageCount) {
  const cardH = rows.length * ROW_H;
  const height = TOP + cardH + 24 + FOOT_H;

  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = height * SCALE;
  const ctx = canvas.getContext('2d');
  ctx.scale(SCALE, SCALE);

  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, height);

  drawHeader(ctx, rows, pageIndex, pageCount);

  ctx.save();
  ctx.shadowColor = 'rgba(21, 23, 26, 0.07)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  ctx.beginPath();
  ctx.roundRect(PAD, TOP, CARD_W, cardH, 18);
  ctx.fillStyle = C.card;
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.roundRect(PAD, TOP, CARD_W, cardH, 18);
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(PAD, TOP, CARD_W, cardH, 18);
  ctx.clip();
  rows.forEach((tx, i) => drawRow(ctx, tx, TOP + i * ROW_H, i === rows.length - 1));
  ctx.restore();

  drawFooter(ctx, height);
  return canvas;
}

function paginate(rows) {
  const perPage = Math.max(1, Math.floor((PAGE_H - TOP - 24 - FOOT_H) / ROW_H));
  const pages = [];
  for (let i = 0; i < rows.length; i += perPage) pages.push(rows.slice(i, i + perPage));
  return pages;
}

function saveCanvas(canvas, filename) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) return resolve(false);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      resolve(true);
    }, 'image/png');
  });
}

export async function exportStatementImage(allRows) {
  const rows = allRows.filter((tx) => tx.type === 'expense');
  if (!rows.length) return 0;
  const pages = paginate(rows);
  const stamp = todayStamp();
  for (let i = 0; i < pages.length; i++) {
    const canvas = renderPage(pages[i], i, pages.length);
    const name = pages.length > 1 ? `extrato-${stamp}-${i + 1}.png` : `extrato-${stamp}.png`;
    await saveCanvas(canvas, name);
    if (i < pages.length - 1) await new Promise((r) => setTimeout(r, 250));
  }
  return pages.length;
}
