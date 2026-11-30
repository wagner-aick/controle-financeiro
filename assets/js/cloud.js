// Nuvem: autenticação por e-mail/senha e sincronização com o Supabase.
// Fala direto com a API REST do Supabase por fetch, sem SDK e sem build.

import { CLOUD } from './config.js';
import { state, snapshot, importSnapshot, emit } from './store.js';

const SESSION_KEY = 'financas:session';

export const cloudStatus = {
  state: 'off', // off | auth | syncing | ok | error
  message: '',
  lastSyncAt: 0,
  dirty: false,
};

let session = null;
let pushTimer = null;

export function isCloudEnabled() {
  return Boolean(CLOUD.url && CLOUD.anonKey);
}

export function currentUser() {
  return session ? session.user : null;
}

function base() {
  return CLOUD.url.replace(/\/+$/, '');
}

function headers(extra = {}) {
  const out = {
    apikey: CLOUD.anonKey,
    'Content-Type': 'application/json',
    ...extra,
  };
  if (session?.access_token) out.Authorization = `Bearer ${session.access_token}`;
  return out;
}

function decodeJwt(token) {
  const part = token.split('.')[1] || '';
  const pad = part.replace(/-/g, '+').replace(/_/g, '/');
  const json = atob(pad + '='.repeat((4 - (pad.length % 4)) % 4));
  return JSON.parse(json);
}

const AUTH_MESSAGES = [
  [/invalid login credentials/i, 'E-mail ou senha incorretos.'],
  [/email not confirmed/i, 'Confirme seu e-mail antes de entrar.'],
  [/user already registered/i, 'Esta conta já existe. Entre com a senha.'],
  [/password should be at least (\d+)/i, 'A senha precisa ter pelo menos $1 caracteres.'],
  [/email rate limit exceeded|over_email_send_rate_limit/i, 'Muitos e-mails enviados. Tente de novo em alguns minutos.'],
  [/unable to validate email address|invalid format/i, 'E-mail inválido.'],
  [/signups not allowed|signup is disabled/i, 'Cadastro desativado neste app.'],
  [/jwt expired|token has expired/i, 'Sessão expirada. Entre novamente.'],
  [/invalid api key/i, 'Chave do projeto inválida em config.js.'],
  [/database error saving new user/i, 'Cadastro desativado. Este app é privado.'],
];

function translate(raw) {
  for (const [pattern, text] of AUTH_MESSAGES) {
    if (pattern.test(raw)) return raw.replace(pattern, text);
  }
  return raw;
}

function errorMessage(data, fallback) {
  if (!data) return fallback;
  const raw =
    data.error_description ||
    data.msg ||
    data.message ||
    data.error ||
    (typeof data === 'string' ? data : '');
  return raw ? translate(String(raw)) : fallback;
}

async function authRequest(path, body) {
  const res = await fetch(`${base()}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: CLOUD.anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(errorMessage(data, 'Não foi possível falar com o servidor.'));
  return data;
}

function storeSession(payload) {
  if (!payload?.access_token) {
    session = null;
    localStorage.removeItem(SESSION_KEY);
    return null;
  }
  const claims = decodeJwt(payload.access_token);
  session = {
    access_token: payload.access_token,
    refresh_token: payload.refresh_token,
    expires_at: Date.now() + (payload.expires_in || 3600) * 1000,
    user: { id: claims.sub, email: claims.email || payload.user?.email || '' },
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

function readSession() {
  if (session) return session;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.access_token || !parsed?.user?.id) return null;
    session = parsed;
    return session;
  } catch {
    return null;
  }
}

async function refreshSession() {
  const current = readSession();
  if (!current?.refresh_token) return null;
  try {
    const data = await authRequest('token?grant_type=refresh_token', {
      refresh_token: current.refresh_token,
    });
    return storeSession(data);
  } catch {
    storeSession(null);
    return null;
  }
}

export async function restoreSession() {
  const current = readSession();
  if (!current) return null;
  if (current.expires_at && current.expires_at - 60_000 < Date.now()) return refreshSession();
  return current;
}

export async function signIn(email, password) {
  const data = await authRequest('token?grant_type=password', {
    email: email.trim(),
    password,
  });
  storeSession(data);
  cloudStatus.state = 'ok';
  cloudStatus.message = '';
  return session;
}

export async function signUp(email, password) {
  const data = await authRequest('signup', { email: email.trim(), password });
  if (data?.access_token) {
    storeSession(data);
    cloudStatus.state = 'ok';
    return { session, needsConfirmation: false };
  }
  return { session: null, needsConfirmation: true };
}

export async function signOut() {
  if (session?.access_token) {
    fetch(`${base()}/auth/v1/logout`, { method: 'POST', headers: headers() }).catch(() => {});
  }
  storeSession(null);
  cloudStatus.state = 'auth';
  cloudStatus.message = '';
  cloudStatus.lastSyncAt = 0;
}

export function resetPassword(email) {
  return authRequest('recover', { email: email.trim() }).then(() => true);
}

function uid() {
  return readSession()?.user?.id || null;
}

export async function pullCloud({ force = false } = {}) {
  const id = uid();
  if (!id) throw new Error('Sessão expirada. Entre novamente.');
  const url = `${base()}/rest/v1/${CLOUD.table}?select=payload,updated_at&user_id=eq.${id}`;
  const res = await fetch(url, { headers: headers() });
  if (!res.ok) throw new Error(await httpError(res));
  const rows = await res.json();
  if (!rows.length) return null;
  const row = rows[0];
  return { payload: row.payload, updatedAt: row.updated_at };
}

export async function pushCloud() {
  const id = uid();
  if (!id) throw new Error('Sessão expirada. Entre novamente.');
  if (session.expires_at - 60_000 < Date.now()) await refreshSession();
  const res = await fetch(`${base()}/rest/v1/${CLOUD.table}`, {
    method: 'POST',
    headers: headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
    body: JSON.stringify([
      { user_id: id, payload: snapshot(), updated_at: new Date().toISOString() },
    ]),
  });
  if (!res.ok) throw new Error(await httpError(res));
  cloudStatus.lastSyncAt = Date.now();
  cloudStatus.dirty = false;
  cloudStatus.state = 'ok';
  cloudStatus.message = '';
  return cloudStatus.lastSyncAt;
}

async function httpError(res) {
  const data = await res.json().catch(() => null);
  if (res.status === 401) return 'Sessão expirada. Entre novamente.';
  if (res.status === 403) return 'Sem permissão para acessar estes dados.';
  return errorMessage(data, `Falha na nuvem (${res.status}).`);
}

// Carrega a versão mais nova entre o aparelho e o servidor.
export async function initialSync() {
  cloudStatus.state = 'syncing';
  try {
    const remote = await pullCloud();
    const localAt = Number(new Date(state.settings?.updatedAt || 0));
    const remotePayloadAt = Number(new Date(remote?.payload?.data?.settings?.updatedAt || 0));
    // instalação nova: nada foi editado ainda, então a nuvem manda
    const untouched = !!state.settings && state.settings.createdAt === state.settings.updatedAt;

    if (remote && (remotePayloadAt > localAt || untouched)) {
      await importSnapshot(remote.payload, { replace: true });
      cloudStatus.lastSyncAt = Number(new Date(remote.updatedAt));
      cloudStatus.state = 'ok';
      return 'pull';
    }
    if (state.transactions.length || state.accounts.length) {
      await pushCloud();
      return 'push';
    }
    cloudStatus.state = 'ok';
    return 'none';
  } catch (err) {
    cloudStatus.state = 'error';
    cloudStatus.message = err.message;
    throw err;
  }
}

export function scheduleCloudPush(delay = 1500) {
  if (!isCloudEnabled() || !uid()) return;
  cloudStatus.dirty = true;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(async () => {
    cloudStatus.state = 'syncing';
    emit();
    try {
      await pushCloud();
    } catch (err) {
      cloudStatus.state = 'error';
      cloudStatus.message = err.message;
    }
    emit();
  }, delay);
}

export async function syncNow() {
  cloudStatus.state = 'syncing';
  emit();
  try {
    await pushCloud();
  } catch (err) {
    cloudStatus.state = 'error';
    cloudStatus.message = err.message;
    emit();
    throw err;
  }
  emit();
}

export async function pullNow() {
  cloudStatus.state = 'syncing';
  emit();
  try {
    const remote = await pullCloud({ force: true });
    if (remote?.payload) await importSnapshot(remote.payload, { replace: true });
    cloudStatus.lastSyncAt = Date.now();
    cloudStatus.state = 'ok';
    cloudStatus.message = '';
    return Boolean(remote);
  } catch (err) {
    cloudStatus.state = 'error';
    cloudStatus.message = err.message;
    throw err;
  } finally {
    emit();
  }
}
