import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMonths,
  invoiceRefFor,
  invoiceDates,
  splitAmount,
  entriesFor,
  monthlySummary,
  invoiceList,
  remainingCommitment,
  balancesByPerson,
  accountBalance,
  validateTransaction,
  monthsBetween,
  monthSpan,
  isValidISO,
  spendingCapacity,
} from '../assets/js/model.js';

const visa = { id: 'c1', kind: 'credit', closingDay: 25, dueDay: 5 };
const nubank = { id: 'c2', kind: 'credit', closingDay: 5, dueDay: 15 };
const conta = { id: 'a1', kind: 'account' };

test('addMonths atravessa anos e aceita negativos', () => {
  assert.equal(addMonths('2026-01', 1), '2026-02');
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(addMonths('2026-03', -14), '2025-01');
  assert.equal(monthsBetween('2025-11', '2026-02'), 3);
  assert.deepEqual(monthSpan('2026-11', '2027-01'), ['2026-11', '2026-12', '2027-01']);
});

test('fatura: compra antes do fechamento cai no mês corrente', () => {
  assert.equal(invoiceRefFor('2026-11-10', 25), '2026-11');
  assert.equal(invoiceRefFor('2026-11-25', 25), '2026-11');
});

test('fatura: compra depois do fechamento cai no mês seguinte', () => {
  assert.equal(invoiceRefFor('2026-11-26', 25), '2026-12');
  assert.equal(invoiceRefFor('2026-12-31', 25), '2027-01');
});

test('fatura: fechamento no fim do mês curto é ajustado', () => {
  // fevereiro de 2027 tem 28 dias; fechamento dia 31 vira dia 28
  assert.equal(invoiceRefFor('2027-02-28', 31), '2027-02');
  assert.equal(invoiceRefFor('2027-02-28', 27), '2027-03');
});

test('vencimento anterior ao fechamento cai no mês seguinte', () => {
  const { close, due } = invoiceDates('2026-11', 25, 5);
  assert.equal(close, '2026-11-25');
  assert.equal(due, '2026-12-05');

  const same = invoiceDates('2026-11', 5, 15);
  assert.equal(same.close, '2026-11-05');
  assert.equal(same.due, '2026-11-15');
});

test('divisão de parcelas preserva o total em centavos', () => {
  assert.deepEqual(splitAmount(10000, 3), [3334, 3333, 3333]);
  assert.deepEqual(splitAmount(999, 1), [999]);
  assert.deepEqual(splitAmount(500, 4), [125, 125, 125, 125]);
  assert.equal(splitAmount(19999, 7).reduce((a, b) => a + b, 0), 19999);
});

test('parcelas ocupam faturas consecutivas', () => {
  const tx = {
    id: 't1', type: 'expense', date: '2026-11-20', amountCents: 100000,
    accountId: 'c1', installments: { count: 5 },
  };
  const entries = entriesFor(tx, visa);
  assert.equal(entries.length, 5);
  assert.deepEqual(entries.map((e) => e.ref), [
    '2026-11', '2026-12', '2027-01', '2027-02', '2027-03',
  ]);
  assert.deepEqual(entries.map((e) => e.due), [
    '2026-12-05', '2027-01-05', '2027-02-05', '2027-03-05', '2027-04-05',
  ]);
  assert.equal(entries.reduce((s, e) => s + e.amountCents, 0), 100000);
});

test('fatura inicial manual sobrepõe o cálculo pela data', () => {
  const tx = {
    id: 't2', type: 'expense', date: '2026-11-20', amountCents: 30000,
    accountId: 'c1', installments: { count: 3, firstRef: '2027-01' },
  };
  assert.deepEqual(entriesFor(tx, visa).map((e) => e.ref), ['2027-01', '2027-02', '2027-03']);
});

test('gasto à vista em conta não gera parcelas', () => {
  const tx = { id: 't3', type: 'expense', date: '2026-11-20', amountCents: 4590, accountId: 'a1' };
  assert.deepEqual(entriesFor(tx, conta), [
    { index: 1, count: 1, ref: '2026-11', close: '2026-11-20', due: '2026-11-20', amountCents: 4590 },
  ]);
});

test('resumo por caixa considera o vencimento, não a data da compra', () => {
  const txs = [
    { id: 'i1', type: 'income', date: '2026-11-05', amountCents: 800000, accountId: 'a1' },
    { id: 'x1', type: 'expense', date: '2026-11-20', amountCents: 120000, accountId: 'c1', installments: { count: 3 } },
    { id: 'x2', type: 'expense', date: '2026-11-10', amountCents: 20000, accountId: 'a1' },
  ];
  const cash = monthlySummary(txs, [visa, conta], '2026-12', { basis: 'cash' });
  assert.equal(cash.expenseCents, 40000); // 1a parcela vence 05/12
  assert.equal(cash.incomeCents, 0);

  const purch = monthlySummary(txs, [visa, conta], '2026-11', { basis: 'purchase' });
  assert.equal(purch.expenseCents, 140000);
  assert.equal(purch.incomeCents, 800000);
  assert.equal(purch.balanceCents, 660000);
});

test('resumo por caixa soma apenas o que vence no mês', () => {
  const txs = [
    { id: 'i1', type: 'income', date: '2026-11-05', amountCents: 500000, accountId: 'a1' },
    { id: 'x1', type: 'expense', date: '2026-11-20', amountCents: 120000, accountId: 'c1', installments: { count: 3 } },
  ];
  const nov = monthlySummary(txs, [visa, conta], '2026-11');
  assert.equal(nov.expenseCents, 0);
  assert.equal(nov.balanceCents, 500000);
});

test('lista de faturas agrupa por referência e ordena', () => {
  const txs = [
    { id: 'x1', type: 'expense', date: '2026-11-20', amountCents: 90000, accountId: 'c1', installments: { count: 2 } },
    { id: 'x2', type: 'expense', date: '2026-11-01', amountCents: 10000, accountId: 'c1' },
  ];
  const list = invoiceList(txs, visa);
  assert.deepEqual(list.map((i) => i.ref), ['2026-11', '2026-12']);
  assert.equal(list[0].totalCents, 55000);
  assert.equal(list[1].totalCents, 45000);
});

test('cartão com fechamento 5 e vencimento 15 mantém fatura no mesmo mês', () => {
  const txs = [
    { id: 'x1', type: 'expense', date: '2026-11-03', amountCents: 10000, accountId: 'c2' },
  ];
  const [inv] = invoiceList(txs, nubank);
  assert.equal(inv.ref, '2026-11');
  assert.equal(inv.due, '2026-11-15');
});

test('comprometimento futuro ignora parcelas já vencidas', () => {
  const txs = [
    { id: 'x1', type: 'expense', date: '2026-11-20', amountCents: 30000, accountId: 'c1', installments: { count: 3 } },
  ];
  const { total, items } = remainingCommitment(txs, [visa, conta], '2026-12-06');
  assert.equal(total, 20000);
  assert.equal(items[0].last.ref, '2027-01');
});

test('dívida por pessoa considera o que já foi pago', () => {
  const txs = [
    { id: 'x1', type: 'expense', date: '2026-11-01', amountCents: 10000, accountId: 'a1', payerId: 'me', beneficiaryId: 'p1' },
    { id: 'x2', type: 'expense', date: '2026-11-02', amountCents: 5000, accountId: 'a1', payerId: 'me', beneficiaryId: 'me' },
    { id: 'x3', type: 'expense', date: '2026-11-03', amountCents: 7000, accountId: 'a1', payerId: 'me', beneficiaryId: 'p1' },
    { id: 'x4', type: 'expense', date: '2026-11-04', amountCents: 4000, accountId: 'a1', payerId: 'p2', beneficiaryId: 'me' },
  ];
  const balances = balancesByPerson(txs, [{ id: 's1', personId: 'p1', amountCents: 6000, date: '2026-11-10' }], 'me');
  const p1 = balances.find((b) => b.personId === 'p1');
  assert.equal(p1.theyOweCents, 17000);
  assert.equal(p1.receivedCents, 6000);
  assert.equal(p1.openToReceiveCents, 11000);
  const p2 = balances.find((b) => b.personId === 'p2');
  assert.equal(p2.openToPayCents, 4000);
  assert.equal(p2.openCents, -4000);
});

test('saldo de conta soma receitas e desconta despesas', () => {
  const txs = [
    { id: 'i1', type: 'income', amountCents: 500000, accountId: 'a1' },
    { id: 'x1', type: 'expense', amountCents: 120000, accountId: 'a1' },
    { id: 'x2', type: 'expense', amountCents: 9000, accountId: 'c1' },
  ];
  assert.equal(accountBalance(txs, { id: 'a1', kind: 'account', openingBalanceCents: 10000 }), 390000);
  assert.equal(accountBalance(txs, { id: 'c1', kind: 'credit' }), null);
});

test('validação bloqueia parcelamento fora do cartão e receita em cartão', () => {
  const accounts = [visa, conta];
  const base = { description: 'Teste', amountCents: 1000, date: '2026-11-01', type: 'expense', accountId: 'a1' };
  assert.deepEqual(validateTransaction(base, { accounts }), []);

  const parcelado = { ...base, installments: { count: 3 } };
  assert.match(validateTransaction(parcelado, { accounts }).join(' '), /cartão de crédito/);

  const receitaCartao = { ...base, type: 'income', accountId: 'c1' };
  assert.match(validateTransaction(receitaCartao, { accounts }).join(' '), /Receitas/);

  assert.ok(validateTransaction({ ...base, amountCents: 0 }, { accounts }).length > 0);
  assert.ok(validateTransaction({ ...base, date: '2026-02-30' }, { accounts }).length > 0);
});

test('capacidade de gasto usa orçamento quando definido', () => {
  const r = spendingCapacity({ incomeCents: 100000, expenseCents: 40000, budgetCents: 70000 });
  assert.equal(r.ceilingCents, 70000);
  assert.equal(r.availableCents, 30000);
  const r2 = spendingCapacity({ incomeCents: 100000, expenseCents: 120000 });
  assert.equal(r2.availableCents, -20000);
});

test('isValidISO rejeita datas impossíveis', () => {
  assert.equal(isValidISO('2026-02-29'), false);
  assert.equal(isValidISO('2028-02-29'), true);
  assert.equal(isValidISO('2026-13-01'), false);
  assert.equal(isValidISO('2026-1-1'), false);
});
