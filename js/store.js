// Local persistence. Transactions and rules live in IndexedDB on this device;
// the Apps Script URL and token live in localStorage (as plain settings).

const DB = 'expense-lens', STORE = 'kv', KEY = 'state';
const SETTINGS_KEY = 'expenseLens.settings';

export const emptyState = () => ({
  transactions: [],   // normalized rows, see normalize.js
  rules: [],          // { id, keyword, category, updatedAt }
  tombstones: {},     // id -> deletion timestamp (so deletes survive a sync merge)
  accounts: {},       // account label -> 'credit' | 'bank'
  profiles: {},       // account label -> { positiveIsOut } remembered from the last import
  lastSync: null,
});

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(req.result); };
    t.onerror = t.onabort = () => { db.close(); reject(t.error); };
  }));
}

export async function loadState() {
  try { return { ...emptyState(), ...((await tx('readonly', (s) => s.get(KEY))) || {}) }; }
  catch (e) { console.warn('Could not read local data', e); return emptyState(); }
}
export const saveState = (state) => tx('readwrite', (s) => s.put(state, KEY));

export function loadSettings() {
  try { return { url: '', token: '', ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') }; }
  catch { return { url: '', token: '' }; }
}
export const saveSettings = (s) => localStorage.setItem(SETTINGS_KEY, JSON.stringify({ url: s.url.trim(), token: s.token.trim() }));
