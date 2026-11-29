/**
 * Criptografia dos backups/sincronização: AES-256-GCM com chave derivada
 * da sua senha por PBKDF2-SHA256. Sem a senha, o arquivo no GitHub é inútil.
 */

const KDF_ITERATIONS = 210000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const enc = new TextEncoder();
const dec = new TextDecoder();

function toBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fromBase64(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveKey(passphrase, salt, iterations = KDF_ITERATIONS) {
  const material = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptJSON(value, passphrase) {
  if (!passphrase || passphrase.length < 8) {
    throw new Error('A senha precisa ter pelo menos 8 caracteres.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(passphrase, salt);
  const plaintext = enc.encode(JSON.stringify(value));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext));
  return {
    v: 1,
    alg: 'AES-GCM',
    kdf: `PBKDF2-SHA256:${KDF_ITERATIONS}`,
    salt: toBase64(salt),
    iv: toBase64(iv),
    data: toBase64(ciphertext),
  };
}

export async function decryptJSON(envelope, passphrase) {
  if (!envelope || envelope.alg !== 'AES-GCM') throw new Error('Arquivo de backup inválido.');
  const iterations = Number(String(envelope.kdf || '').split(':')[1]) || KDF_ITERATIONS;
  const salt = fromBase64(envelope.salt);
  const iv = fromBase64(envelope.iv);
  const key = await deriveKey(passphrase, salt, iterations);
  let plaintext;
  try {
    plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, fromBase64(envelope.data));
  } catch {
    throw new Error('Senha incorreta ou arquivo corrompido.');
  }
  return JSON.parse(dec.decode(plaintext));
}

export function isEncryptedEnvelope(value) {
  return Boolean(value && value.v === 1 && value.alg === 'AES-GCM' && value.data);
}
