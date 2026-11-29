/**
 * Persistência local. IndexedDB com fallback para localStorage.
 * Os dados nunca saem do dispositivo por padrão.
 */

const DB_NAME = 'financas';
const DB_VERSION = 1;
export const STORES = ['transactions', 'accounts', 'people', 'categories', 'settlements', 'settings'];

const hasIDB = (() => {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
})();

let dbPromise = null;

function openIDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Banco bloqueado em outra aba.'));
  });
  return dbPromise;
}

const lsKey = (store) => `financas:${store}`;

function lsRead(store) {
  try {
    const raw = localStorage.getItem(lsKey(store));
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function lsWrite(store, rows) {
  localStorage.setItem(lsKey(store), JSON.stringify(rows));
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const storage = {
  async all(store) {
    if (!hasIDB) return lsRead(store);
    const db = await openIDB();
    return new Promise((resolve, reject) => {
      const req = db.transaction(store, 'readonly').objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  },

  async put(store, value) {
    if (!hasIDB) {
      const rows = lsRead(store);
      const i = rows.findIndex((r) => r.id === value.id);
      if (i >= 0) rows[i] = value;
      else rows.push(value);
      lsWrite(store, rows);
      return value;
    }
    const db = await openIDB();
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    await txDone(tx);
    return value;
  },

  async bulkPut(store, values) {
    if (!values.length) return;
    if (!hasIDB) {
      const rows = lsRead(store);
      const map = new Map(rows.map((r) => [r.id, r]));
      for (const v of values) map.set(v.id, v);
      lsWrite(store, [...map.values()]);
      return;
    }
    const db = await openIDB();
    const tx = db.transaction(store, 'readwrite');
    const os = tx.objectStore(store);
    for (const v of values) os.put(v);
    await txDone(tx);
  },

  async remove(store, id) {
    if (!hasIDB) {
      lsWrite(store, lsRead(store).filter((r) => r.id !== id));
      return;
    }
    const db = await openIDB();
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(id);
    await txDone(tx);
  },

  async clear(store) {
    if (!hasIDB) {
      localStorage.removeItem(lsKey(store));
      return;
    }
    const db = await openIDB();
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).clear();
    await txDone(tx);
  },

  async clearAll() {
    for (const store of STORES) await this.clear(store);
  },
};
