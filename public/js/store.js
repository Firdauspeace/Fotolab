// IndexedDB storage for photos (original blob + recipe), presets (compiled LUT) and the album layout. Works in pages and workers.
// One database per catalog. Pages read the active catalog; workers get its database name as their worker name.
import { activeId, dbNameFor } from './core/catalog.js';
export const DB = typeof localStorage !== 'undefined' ? dbNameFor(activeId(localStorage)) : (typeof self !== 'undefined' && /^fotolab/.test(self.name || '') ? self.name : 'fotolab');
const VERSION = 3, STORES = ['photos', 'presets', 'albums', 'kv'];
let dbp;
const db = () => (dbp ??= openDb(DB));
export function openDb(name) {
  return new Promise((res, rej) => {
    const r = indexedDB.open(name, VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('presets')) d.createObjectStore('presets', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('albums')) d.createObjectStore('albums', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); // small settings that hold blobs / folder handles
    };
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); };
    r.onerror = () => rej(r.error);
  });
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode), s = t.objectStore(store), req = fn(s);
    t.oncomplete = () => { res(req?.result); if (mode === 'readwrite' && typeof document !== 'undefined') document.dispatchEvent(new Event('catalog-changed')); };
    t.onerror = () => rej(t.error);
  });
}
// Commit a batch in one transaction so failed writes cannot leave a partial edit.
export function putRecipes(map) {
  return tx('photos', 'readwrite', store => {
    for (const [id, recipe] of map) {
      const request = store.get(id);
      request.onsuccess = () => {
        if (request.result) store.put({ ...request.result, recipe });
      };
    }
  });
}
export const putPhoto = p => tx('photos', 'readwrite', s => s.put(p));
export const getPhoto = id => tx('photos', 'readonly', s => s.get(id));
export const listPhotos = () => tx('photos', 'readonly', s => s.getAll());
export const deletePhoto = id => tx('photos', 'readwrite', s => s.delete(id));
export async function updateRecipe(id, recipe) {
  const p = await getPhoto(id);
  if (p) { p.recipe = recipe; await putPhoto(p); }
}
export const putPreset = p => tx('presets', 'readwrite', s => s.put(p));
export const getPreset = id => tx('presets', 'readonly', s => s.get(id));
export const listPresets = () => tx('presets', 'readonly', s => s.getAll());
export const deletePreset = id => tx('presets', 'readwrite', s => s.delete(id));
export const putAlbum = a => tx('albums', 'readwrite', s => s.put(a));
export const getAlbum = (id = 'current') => tx('albums', 'readonly', s => s.get(id));

export const getKv = key => tx('kv', 'readonly', s => s.get(key));
export const setKv = (key, value) => tx('kv', 'readwrite', s => s.put(value, key));

// ---- whole catalog in / out (the .fotolab file) ----
export async function readAll() {
  const d = await db(), out = {};
  for (const name of STORES) {
    out[name] = await new Promise((res, rej) => {
      const t = d.transaction(name), st = t.objectStore(name);
      if (name !== 'kv') { const q = st.getAll(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); return; }
      const keys = st.getAllKeys(), vals = st.getAll();
      t.oncomplete = () => res(keys.result.map((k, i) => [k, vals.result[i]])); t.onerror = () => rej(t.error);
    });
  }
  return out;
}
export async function writeAll(dbName, stores) {
  const d = await openDb(dbName);
  try {
    await new Promise((res, rej) => {
      const t = d.transaction(STORES, 'readwrite');
      for (const name of STORES) for (const row of stores[name] ?? []) name === 'kv' ? t.objectStore('kv').put(row[1], row[0]) : t.objectStore(name).put(row);
      t.oncomplete = res; t.onerror = () => rej(t.error);
    });
  } finally { d.close(); }
}
export const deleteDb = name => new Promise((res, rej) => { const r = indexedDB.deleteDatabase(name); r.onsuccess = res; r.onerror = () => rej(r.error); r.onblocked = res; });
