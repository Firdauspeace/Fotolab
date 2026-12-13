// IndexedDB storage for photos (original blob + recipe) and presets (compiled LUT). Works in pages and workers.
const DB = 'fotolab', VERSION = 1;
let dbp;
function db() {
  return (dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('presets')) d.createObjectStore('presets', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode), s = t.objectStore(store), req = fn(s);
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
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
