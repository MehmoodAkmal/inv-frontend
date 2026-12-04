import { clear, createStore, del, get, set, values } from 'idb-keyval';

/**
 * Tiny key-value stores for the Counter, kept in IndexedDB so they survive a
 * reload, a crash or a dead battery:
 *  - catalog: one entry per organisation + branch (products, customers, prices)
 *  - queue:   sales made at the counter that the server has not confirmed yet
 *
 * Each store lives in its own database (idb-keyval opens one object store per
 * database). When IndexedDB is missing (very old browsers, some private modes)
 * localStorage is used instead so a queued sale is still kept.
 */

const hasIndexedDB = () => {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
};

function localStore(prefix) {
  const k = (key) => `${prefix}:${key}`;
  const keys = () => {
    const out = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(`${prefix}:`)) out.push(key);
    }
    return out;
  };
  return {
    get: async (key) => {
      const raw = window.localStorage.getItem(k(key));
      return raw ? JSON.parse(raw) : undefined;
    },
    set: async (key, value) => window.localStorage.setItem(k(key), JSON.stringify(value)),
    del: async (key) => window.localStorage.removeItem(k(key)),
    values: async () => keys().map((key) => JSON.parse(window.localStorage.getItem(key))),
    clear: async () => keys().forEach((key) => window.localStorage.removeItem(key)),
  };
}

function idbStore(dbName, storeName) {
  let store = null;
  const s = () => (store ??= createStore(dbName, storeName));
  return {
    get: (key) => get(key, s()),
    set: (key, value) => set(key, value, s()),
    del: (key) => del(key, s()),
    values: () => values(s()),
    clear: () => clear(s()),
  };
}

function makeStore(dbName, storeName) {
  let impl = null;
  const pick = () => (impl ??= hasIndexedDB() ? idbStore(dbName, storeName) : localStore(dbName));
  return {
    get: (key) => pick().get(key),
    set: (key, value) => pick().set(key, value),
    del: (key) => pick().del(key),
    values: () => pick().values(),
    clear: () => pick().clear(),
  };
}

export const catalogStore = makeStore('inventory-pos-catalog', 'catalog');
export const queueStore = makeStore('inventory-pos-queue', 'sales');
