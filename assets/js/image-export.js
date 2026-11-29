import { state } from './store.js';
import { brl, dateBR, todayStamp } from './format.js';
import { ui } from './ui.js';

const SCALE = 2;
const W = 880;
const PAD = 40;
const PAGE_H = 1244;
const HEAD_H = 216;
const FOOT_H = 56;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

const C = {
  bg: '#ffffff',
  ink: '#15171a',
  ink2: '#3f4448',
  muted: '#74797f',
  line: '#e6e6e0',
  soft: '#f6f6f3',
  accent: '#1d5c4d',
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
  if (q) parts.push(`busca "${q}"`);
  if (from && to) parts.push(`${dateBR(from)} a ${dateBR(to)}`);
  else if (from) parts.push(`desde ${dateBR(from)}`);
  else if (to) parts.push(`até ${dateBR(to)}`);
  return parts.filter(Boolean).join(' · ') || 'Todos os gastos';
}

function pageBlocks(rows) {
  const pages = [];
  let page = [];
  let y = HEAD_H;

  const push = (block) => {
    const limit = PAGE_H - FOOT_H;
    if (y + block.h > limit && page.length) {
      pages.push(page);
      page = [];
      y = HEAD_H;
    }
    page.push({ ...block, y });
    y += block.h;
  };

  for (const tx of rows) push({ kind: 'row', tx, h: 34 });
  if (page.length) pages.push(page);
  return pages;
}

function drawHeader(ctx, rows, pageIndex, pageCount) {
  const right = W - PAD;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = C.ink;
  ctx.font = f(22, 600);
  ctx.textAlign = 'left';
  ctx.fillText('Extrato de gastos', PAD, 56);

  ctx.font = f(11.5, 500);
  ctx.fillStyle = C.muted;
  ctx.textAlign = 'right';
  ctx.fillText(`gerado em ${new Date().toLocaleString('pt-BR')}`, right, 50);

  ctx.textAlign = 'left';
  ctx.font = f(11.5, 400);
  ctx.fillStyle = C.muted;
  ctx.fillText(fit(ctx, filtersLine(), W - PAD * 2), PAD, 78);

  const expenses = rows.reduce((s, t) => s + t.amountCents, 0);
  const cells = [
    ['Total em gastos', brl(expenses)],
    ['Lançamentos', String(rows.length)],
  ];
  const gap = 12;
  const cellW = (W - PAD * 2 - gap) / 2;
  cells.forEach(([label, value], i) => {
    const x = PAD + i * (cellW + gap);
    ctx.fillStyle = C.soft;
    ctx.beginPath();
    ctx.roundRect(x, 100, cellW, 66, 8);
    ctx.fill();
    ctx.fillStyle = C.muted;
    ctx.font = f(9.5, 600);
    ctx.fillText(label.toUpperCase(), x + 14, 124);
    ctx.fillStyle = C.ink;
    ctx.font = f(18, 600);
    ctx.fillText(fit(ctx, value, cellW - 28), x + 14, 150);
  });

  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, 188.5);
  ctx.lineTo(right, 188.5);
  ctx.stroke();

  ctx.font = f(9.5, 600);
  ctx.fillStyle = C.muted;
  ctx.textAlign = 'left';
  ctx.fillText('DATA', PAD, 206);
  ctx.fillText('DESCRIÇÃO', PAD + 66, 206);
  ctx.fillText('CATEGORIA', PAD + 372, 206);
  ctx.fillText('CONTA', PAD + 500, 206);
  ctx.textAlign = 'right';
  ctx.fillText('VALOR', right, 206);
  ctx.textAlign = 'left';

  if (pageCount > 1) {
    ctx.textAlign = 'right';
    ctx.fillStyle = C.muted;
    ctx.font = f(9.5, 500);
    ctx.fillText(`${pageIndex + 1} / ${pageCount}`, right, 78);
    ctx.textAlign = 'left';
  }
}

function drawBlock(ctx, block) {
  const right = W - PAD;
  const { tx } = block;
  const category = state.categories.find((c) => c.id === tx.categoryId)?.name || 'Sem categoria';
  const account = state.accounts.find((a) => a.id === tx.accountId)?.name || '';
  const base = block.y + 22;

  ctx.fillStyle = C.muted;
  ctx.font = f(11.5, 400);
  ctx.fillText(dateBR(tx.date).slice(0, 5), PAD, base);

  ctx.fillStyle = C.ink;
  ctx.font = f(12.5, 500);
  ctx.fillText(fit(ctx, tx.description, 290), PAD + 66, base);

  ctx.fillStyle = C.muted;
  ctx.font = f(11.5, 400);
  ctx.fillText(fit(ctx, category, 118), PAD + 372, base);
  ctx.fillText(fit(ctx, account, 118), PAD + 500, base);

  ctx.textAlign = 'right';
  ctx.fillStyle = C.ink;
  ctx.font = f(12.5, 600);
  ctx.fillText(`−${brl(tx.amountCents)}`, right, base);
  ctx.textAlign = 'left';

  ctx.strokeStyle = '#f0f0ec';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, block.y + block.h - 0.5);
  ctx.lineTo(right, block.y + block.h - 0.5);
  ctx.stroke();
}

function drawFooter(ctx, height, count) {
  const y = height - 30;
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, y - 16.5);
  ctx.lineTo(W - PAD, y - 16.5);
  ctx.stroke();
  ctx.fillStyle = C.muted;
  ctx.font = f(10, 400);
  ctx.fillText(`Finanças · ${count} ${count === 1 ? 'lançamento' : 'lançamentos'}`, PAD, y);
  ctx.textAlign = 'right';
  ctx.fillText(dateBR(new Date().toISOString().slice(0, 10)), W - PAD, y);
  ctx.textAlign = 'left';
}

function renderPage(blocks, rows, pageIndex, pageCount) {
  const lastY = blocks.length ? blocks[blocks.length - 1].y + blocks[blocks.length - 1].h : HEAD_H;
  const height = Math.max(HEAD_H + 80, Math.min(PAGE_H, lastY + FOOT_H + 10));

  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = height * SCALE;
  const ctx = canvas.getContext('2d');
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, height);

  drawHeader(ctx, rows, pageIndex, pageCount);
  for (const block of blocks) drawBlock(ctx, block);
  drawFooter(ctx, height, rows.length);
  return canvas;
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
  const pages = pageBlocks(rows);
  const stamp = todayStamp();
  for (let i = 0; i < pages.length; i++) {
    const canvas = renderPage(pages[i], rows, i, pages.length);
    const name = pages.length > 1 ? `extrato-${stamp}-${i + 1}.png` : `extrato-${stamp}.png`;
    await saveCanvas(canvas, name);
    if (i < pages.length - 1) await new Promise((r) => setTimeout(r, 250));
  }
  return pages.length;
}
