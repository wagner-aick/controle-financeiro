import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptJSON, decryptJSON, isEncryptedEnvelope } from '../assets/js/crypto.js';

test('ida e volta com a mesma senha', async () => {
  const payload = { transactions: [{ id: 'x', amountCents: 123456 }], nome: 'Finanças' };
  const envelope = await encryptJSON(payload, 'senha-forte-123');
  assert.ok(isEncryptedEnvelope(envelope));
  assert.equal(JSON.stringify(envelope).includes('123456'), false);
  const out = await decryptJSON(envelope, 'senha-forte-123');
  assert.deepEqual(out, payload);
});

test('senha errada falha', async () => {
  const envelope = await encryptJSON({ a: 1 }, 'senha-correta-1');
  await assert.rejects(() => decryptJSON(envelope, 'senha-errada-2'), /Senha incorreta/);
});

test('senha curta é rejeitada', async () => {
  await assert.rejects(() => encryptJSON({ a: 1 }, '123'), /pelo menos 8/);
});

test('salt e iv são aleatórios a cada chamada', async () => {
  const a = await encryptJSON({ a: 1 }, 'senha-forte-123');
  const b = await encryptJSON({ a: 1 }, 'senha-forte-123');
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.data, b.data);
});
