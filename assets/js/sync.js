/**
 * Sincronização opcional com um repositório privado no GitHub.
 * O arquivo enviado é sempre criptografado (AES-GCM) antes de sair do dispositivo.
 * O token fica apenas neste navegador; a senha nunca é gravada.
 */
import { encryptJSON, decryptJSON } from './crypto.js';
import { emit, snapshot, state, syncStatus, importSnapshot } from './store.js';

const CONFIG_KEY = 'financas:sync';
const DEVICE_KEY = 'financas:device';

let sessionPassphrase = null;
let autoTimer = null;
let pushing = false;

export const DEFAULT_PATH = 'dados/financas.enc.json';

export function getConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveConfig(patch) {
  const current = getConfig() || {};
  const { passphrase, ...rest } = patch;
  const next = { ...current, ...rest };
  if (passphrase) sessionPassphrase = passphrase;
  localStorage.setItem(CONFIG_KEY, JSON.stringify(next));
  if (next.token && next.owner && next.repo) {
    syncStatus.state = sessionPassphrase ? 'ok' : 'locked';
  }
  return next;
}

export function clearConfig() {
  localStorage.removeItem(CONFIG_KEY);
  sessionPassphrase = null;
  syncStatus.state = 'off';
  syncStatus.dirty = false;
  emit();
}

export function isConfigured() {
  const cfg = getConfig();
  return Boolean(cfg && cfg.token && cfg.owner && cfg.repo);
}

export function isUnlocked() {
  return Boolean(sessionPassphrase);
}

export function unlock(passphrase) {
  sessionPassphrase = passphrase;
  if (isConfigured()) syncStatus.state = 'ok';
}

export function lock() {
  sessionPassphrase = null;
  if (isConfigured()) syncStatus.state = 'locked';
  emit();
}

function deviceId() {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = Math.random().toString(36).slice(2, 10);
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

function b64encode(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function b64decode(base64) {
  const binary = atob(String(base64).replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function apiMessage(status, body) {
  const apiError = body && typeof body === 'object' ? body.message : '';
  if (status === 401) return 'Token inválido ou expirado.';
  if (status === 403) return 'Sem permissão. O token precisa de Contents: Read and write neste repositório.';
  if (status === 404) return 'Repositório, branch ou arquivo não encontrado.';
  if (status === 409 || status === 422) return 'Conflito ao salvar. Tente sincronizar novamente.';
  return apiError || `Falha na API do GitHub (${status}).`;
}

async function request(cfg, path, init = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cfg.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });

  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const error = new Error(apiMessage(res.status, body));
    error.status = res.status;
    throw error;
  }
  return body;
}

export async function checkRepo(cfg = getConfig()) {
  if (!cfg?.owner || !cfg?.repo || !cfg?.token) throw new Error('Preencha usuário, repositório e token.');
  const repo = await request(cfg, `/repos/${cfg.owner}/${cfg.repo}`);
  return {
    fullName: repo.full_name,
    isPrivate: Boolean(repo.private),
    defaultBranch: repo.default_branch || 'main',
    canPush: Boolean(repo.permissions?.push),
  };
}

/** Lê o arquivo remoto. Retorna null quando ainda não existe. */
export async function fetchRemote(cfg = getConfig()) {
  if (!cfg?.owner || !cfg?.repo || !cfg?.token) throw new Error('Sincronização não configurada.');
  const branch = cfg.branch || 'main';
  const path = cfg.path || DEFAULT_PATH;
  const url = `/repos/${cfg.owner}/${cfg.repo}/contents/${encodeURI(path)}?ref=${encodeURIComponent(branch)}`;
  let file;
  try {
    file = await request(cfg, url);
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
  if (Array.isArray(file) || !file.content) throw new Error('O caminho configurado não aponta para um arquivo.');
  let json = null;
  try {
    json = JSON.parse(b64decode(file.content));
  } catch {
    throw new Error('Arquivo remoto não é um backup válido.');
  }
  return { sha: file.sha, json, size: file.size, updatedAt: json?.exportedAt || null };
}

export async function decryptRemote(file) {
  if (!file) return null;
  if (!sessionPassphrase) throw new Error('Informe a senha de backup para desbloquear.');
  return decryptJSON(file.json, sessionPassphrase);
}

function buildEnvelope() {
  const payload = snapshot();
  payload.meta = {
    updatedAt: state.settings?.updatedAt || new Date().toISOString(),
    device: deviceId(),
  };
  return payload;
}

export async function pushRemote({ silent = false } = {}) {
  if (!isConfigured()) throw new Error('Sincronização não configurada.');
  if (!sessionPassphrase) throw new Error('Sincronização bloqueada. Informe a senha.');
  if (pushing) return null;
  pushing = true;
  syncStatus.state = 'syncing';
  if (!silent) emit();
  try {
    const cfg = getConfig();
    const envelope = await encryptJSON(buildEnvelope(), sessionPassphrase);
    const existing = await fetchRemote(cfg);
    const body = {
      message: `Backup ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
      content: b64encode(JSON.stringify(envelope)),
      branch: cfg.branch || 'main',
    };
    if (existing?.sha) body.sha = existing.sha;
    await request(cfg, `/repos/${cfg.owner}/${cfg.repo}/contents/${encodeURI(cfg.path || DEFAULT_PATH)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
    syncStatus.dirty = false;
    syncStatus.lastSyncAt = new Date().toISOString();
    syncStatus.state = 'ok';
    syncStatus.message = 'Sincronizado';
    emit();
    return true;
  } catch (err) {
    syncStatus.state = 'error';
    syncStatus.message = err.message;
    emit();
    throw err;
  } finally {
    pushing = false;
  }
}

/** Baixa, descriptografa e aplica o backup remoto. */
export async function pullAndApply({ force = false } = {}) {
  const cfg = getConfig();
  const remote = await fetchRemote(cfg);
  if (!remote) return { applied: false, reason: 'empty' };
  const payload = await decryptRemote(remote);
  const remoteAt = payload?.meta?.updatedAt || payload?.exportedAt || '';
  const localAt = state.settings?.updatedAt || '';
  if (!force && remoteAt && localAt && remoteAt <= localAt) {
    return { applied: false, reason: 'local-newer', remoteAt, localAt };
  }
  await importSnapshot(payload, { replace: true });
  syncStatus.dirty = false;
  syncStatus.lastSyncAt = new Date().toISOString();
  syncStatus.state = 'ok';
  syncStatus.message = 'Dados recebidos do GitHub';
  emit();
  return { applied: true, remoteAt, localAt, counts: countPayload(payload) };
}

export function countPayload(payload) {
  const data = payload?.data || {};
  return {
    transactions: data.transactions?.length || 0,
    accounts: data.accounts?.length || 0,
  };
}

/** Sincronização completa: escolhe o lado mais recente e envia o resultado. */
export async function syncNow() {
  const remote = await fetchRemote(getConfig());
  if (remote) {
    const payload = await decryptRemote(remote);
    const remoteAt = payload?.meta?.updatedAt || payload?.exportedAt || '';
    const localAt = state.settings?.updatedAt || '';
    if (remoteAt > localAt && !syncStatus.dirty) {
      await importSnapshot(payload, { replace: true });
    }
  }
  return pushRemote();
}

export function schedulePush(delay = 4000) {
  if (!isConfigured() || !isUnlocked()) return;
  clearTimeout(autoTimer);
  autoTimer = setTimeout(() => {
    pushRemote({ silent: true }).catch((err) => {
      console.warn('Falha ao sincronizar:', err.message);
    });
  }, delay);
}

/** Após o primeiro desbloqueio, decide automaticamente entre baixar e enviar. */
export async function unlockAndSync(passphrase) {
  unlock(passphrase);
  const remote = await fetchRemote(getConfig());
  if (!remote) {
    await pushRemote();
    return { mode: 'created' };
  }
  const payload = await decryptRemote(remote);
  const remoteAt = payload?.meta?.updatedAt || payload?.exportedAt || '';
  const localAt = state.settings?.updatedAt || '';
  if (remoteAt > localAt) {
    await importSnapshot(payload, { replace: true });
    syncStatus.lastSyncAt = new Date().toISOString();
    syncStatus.dirty = false;
    syncStatus.state = 'ok';
    syncStatus.message = 'Dados recebidos do GitHub';
    emit();
    return { mode: 'pulled', counts: countPayload(payload) };
  }
  if (syncStatus.dirty) await pushRemote();
  syncStatus.state = 'ok';
  emit();
  return { mode: 'pushed' };
}
