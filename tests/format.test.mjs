import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, moneyInput, brl, money, csvCell, toCSV, dateBR, monthLabel, daysUntil, pct } from '../assets/js/format.js';

test('parseMoney aceita formatos brasileiros', () => {
  assert.equal(parseMoney('1.234,56'), 123456);
  assert.equal(parseMoney('1234,56'), 123456);
  assert.equal(parseMoney('1234.56'), 123456);
  assert.equal(parseMoney('12'), 1200);
  assert.equal(parseMoney('12,5'), 1250);
  assert.equal(parseMoney('R$ 1.234'), 123400);
  assert.equal(parseMoney('0,05'), 5);
  assert.equal(parseMoney('-30,10'), -3010);
  assert.equal(parseMoney(''), null);
  assert.equal(parseMoney('abc'), null);
});

test('parseMoney não perde centavos por float', () => {
  assert.equal(parseMoney('0,07'), 7);
  assert.equal(parseMoney('8.388,61'), 838861);
  assert.equal(parseMoney('1.000.000,00'), 100000000);
});

test('moneyInput devolve valor editável', () => {
  assert.equal(moneyInput(123456), '1234,56');
  assert.equal(moneyInput(5), '0,05');
});

test('brl e money formatam em pt-BR', () => {
  assert.equal(brl(123456).replace(/\u00a0/g, ' '), 'R$ 1.234,56');
  assert.equal(money(123456), '1.234,56');
  assert.equal(pct(0.2567), '26%');
});

test('csv escapa separador, aspas e quebra de linha', () => {
  assert.equal(csvCell('simples'), 'simples');
  assert.equal(csvCell('a;b'), '"a;b"');
  assert.equal(csvCell('diz "oi"'), '"diz ""oi"""');
  assert.equal(csvCell('linha\noutra'), '"linha\noutra"');
  assert.equal(csvCell(null), '');
});

test('toCSV usa BOM e ponto e vírgula', () => {
  const csv = toCSV(['Data', 'Valor'], [['01/11/2026', '1,00']]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.equal(csv.slice(1), 'Data;Valor\r\n01/11/2026;1,00');
});

test('datas e meses em pt-BR', () => {
  assert.equal(dateBR('2026-11-29'), '29/11/2026');
  assert.equal(monthLabel('2026-11'), 'novembro de 2026');
  assert.equal(monthLabel('2026-11', { short: true }), 'nov/26');
  assert.equal(daysUntil('2026-12-05', '2026-11-29'), 6);
});
