// Catalogs: separate collections (photos' edits, albums, presets, previews), one database each; the originals stay in
// their folders on the computer. Also the .fotolab file to save / move / back up a catalog. Pure (storage passed in).
const KEY = 'fotolab.catalogs', ACTIVE = 'fotolab.catalog';
export const DEFAULT = { id: 'default', name: 'Katalog utama' };
export const dbNameFor = id => (!id || id === 'default' ? 'fotolab' : `fotolab-${id}`);

export function catalogs(storage) {
  let list = [];
  try { list = JSON.parse(storage.getItem(KEY)) || []; } catch { /* broken: start again */ }
  return list.some(c => c.id === 'default') ? list : [{ ...DEFAULT }, ...list];
}
const save = (storage, list) => storage.setItem(KEY, JSON.stringify(list));
export const activeId = storage => { const id = storage.getItem(ACTIVE); return catalogs(storage).some(c => c.id === id) ? id : 'default'; };
export const activeCatalog = storage => catalogs(storage).find(c => c.id === activeId(storage));
export const setActive = (storage, id) => storage.setItem(ACTIVE, id);
export function addCatalog(storage, name, now = Date.now()) {
  const c = { id: now.toString(36) + Math.random().toString(36).slice(2, 6), name: String(name).trim() || 'Katalog baru', created: now };
  save(storage, [...catalogs(storage), c]);
  return c;
}
export function renameCatalog(storage, id, name) {
  if (!String(name).trim()) return;
  save(storage, catalogs(storage).map(c => (c.id === id ? { ...c, name: String(name).trim() } : c)));
}
export function removeCatalog(storage, id) {
  if (id === 'default') throw new Error('Katalog utama tak boleh dipadam.');
  save(storage, catalogs(storage).filter(c => c.id !== id));
  if (storage.getItem(ACTIVE) === id) setActive(storage, 'default');
}

// ---- .fotolab file: "FLKAT1" + uint32 JSON length + JSON + the blobs one after another ----
const MAGIC = 'FLKAT1';
const isBlob = v => typeof Blob !== 'undefined' && v instanceof Blob;
const TYPED = ['Float32Array', 'Uint8Array', 'Uint16Array', 'Uint8ClampedArray', 'Int32Array', 'Float64Array'];
// data: {name, stores: {photos: [...], presets: [...], albums: [...], kv: [[key, value]]}} -> Blob
export function packCatalog(data) {
  const blobs = [];
  const walk = v => {
    if (isBlob(v)) { blobs.push(v); return { __blob: blobs.length - 1, type: v.type, size: v.size, ...(v.name ? { name: v.name, lastModified: v.lastModified } : {}) }; }
    if (ArrayBuffer.isView(v) && TYPED.includes(v.constructor.name)) { const b = new Blob([v]); blobs.push(b); return { __typed: v.constructor.name, __blob: blobs.length - 1, size: b.size }; }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      if (typeof v.kind === 'string' && typeof v.getFileHandle === 'function') return null; // folder handles can't travel
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    }
    return v;
  };
  const json = new TextEncoder().encode(JSON.stringify({ version: 1, ...walk(data) }));
  const head = new Uint8Array(10); head.set([...MAGIC].map(c => c.charCodeAt(0))); new DataView(head.buffer).setUint32(6, json.length);
  return new Blob([head, json, ...blobs], { type: 'application/octet-stream' });
}
export async function unpackCatalog(file) {
  const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
  if (String.fromCharCode(...head.slice(0, 6)) !== MAGIC) throw new Error('Ini bukan fail katalog FotoLab (.fotolab).');
  const len = new DataView(head.buffer).getUint32(6), data = JSON.parse(new TextDecoder().decode(await file.slice(10, 10 + len).arrayBuffer()));
  // blob offsets in the order they were written
  const sizes = [];
  const scan = v => { if (v && typeof v === 'object') { if ('__blob' in v) sizes[v.__blob] = v.size; else Object.values(v).forEach(scan); } };
  scan(data);
  const offsets = []; let o = 10 + len;
  for (let i = 0; i < sizes.length; i++) { offsets[i] = o; o += sizes[i] ?? 0; }
  const back = async v => {
    if (Array.isArray(v)) return Promise.all(v.map(back));
    if (v && typeof v === 'object') {
      if ('__blob' in v) {
        const part = file.slice(offsets[v.__blob], offsets[v.__blob] + v.size, v.type || '');
        if (v.__typed) { const C = globalThis[v.__typed]; return new C(await part.arrayBuffer()); }
        return v.name ? new File([part], v.name, { type: v.type, lastModified: v.lastModified }) : part;
      }
      return Object.fromEntries(await Promise.all(Object.entries(v).map(async ([k, x]) => [k, await back(x)])));
    }
    return v;
  };
  return back(data);
}
