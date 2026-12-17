import { wireInspector, refreshInspector } from './inspector.js';
import { putPhoto, listPhotos, getPhoto, deletePhoto, getKv, setKv, DB } from './store.js';
import { defaultRecipe } from './core/render.js';
import { renderRecipe } from './render-browser.js';
import { $, toast, progress, pool, startJob, endJob } from './ui.js';
import { presetName } from './presets-ui.js';
import { readCaptureTime, readExif, formatInfo, imageSize } from './core/exif.js';
import { belongsTo, folderTree, remapFolder, importPath } from './core/photo-folders.js';
import { groupPhotos, SORTS, whenLabel, matchesSearch } from './core/groups.js';
import { isEdited } from './core/edited.js';
import { icon } from './icons.js';
import { chooseImports, isRaw, rawErrorText } from './core/rawfiles.js';
import { developRaw } from './raw.js';

export const photos = new Map(); // id -> {id, name, recipe, thumb, time, aspect, lastModified, added}
const meta = p => ({ id: p.id, name: p.name, recipe: p.recipe, thumb: p.thumb, time: p.time, aspect: p.aspect, faces: p.faces, pick: p.pick, facesOrient: p.facesOrient, rating: p.rating, protect: p.protect, cull: p.cull, lastModified: p.lastModified, added: p.added, folder: p.folder, keywords: p.keywords, raw: p.raw, linked: p.linked, meta: p.meta, source: p.source, w: p.w, h: p.h });
// the owner's marks, kept in memory: written with every save so two quick saves never undo each other
const marks = (full, p) => Object.assign(full, { pick: p.pick, rating: p.rating, protect: p.protect, cull: p.cull, folder: p.folder, keywords: p.keywords });
export const selected = new Set();
let order = [], anchor = null;
const THUMB = 480;

export function onSelectionChange() {
  const n = selected.size;
  $('#btn-apply-sel').disabled = n === 0;
  $('#btn-apply-sel').textContent = n ? `Apply ke ${n} dipilih` : 'Apply ke gambar dipilih';
  $('#btn-apply-all').textContent = `Apply ke semua (${visibleIds().length})`;
  $('#lib-delete').disabled = n === 0;
  if ($('#lib-move')) $('#lib-move').disabled = n === 0;
  $('#lib-delete').textContent = n ? `Padam (${n})` : 'Padam';
  $('#lib-reset').textContent = n ? `Set semula edit (${n})` : 'Set semula edit';
  $('#btn-export span').textContent = `Eksport ${n || (folderNow ? folderPhotos().filter(p => p.pick !== 'reject').length : keptIds().length)} gambar`;
  for (const el of $('#grid').children) {
    el.classList.toggle('sel', selected.has(el.dataset.id));
    el.classList.toggle('rejected', photos.get(el.dataset.id)?.pick === 'reject');
  }
  const active = n === 1 ? photos.get([...selected][0]) : null;
  showInfo(active);
  if (!$('#view-photos').hidden) refreshInspector(active);
  const c = $('#status-count');
  c.textContent = `${visibleIds().length} gambar`;
  if (n) { const b = document.createElement('b'); b.textContent = `${n} dipilih`; c.append(' · ', b); }
}

// Camera info of the one selected photo.
function showInfo(p) {
  const box = $('#photo-info'); if (!box) return;
  box.hidden = !p; if (!p) return;
  const f = formatInfo(p.meta);
  $('#pi-name').textContent = p.name;
  $('#pi-camera').textContent = f.camera; $('#pi-lens').textContent = f.lens; $('#pi-exposure').textContent = f.exposure;
  $('#pi-when').textContent = whenLabel(p.time ?? null);
  $('#pi-folder').textContent = p.folder || p.source?.folder || '–';
}

// Grid order and group headers (Ikut import / Masa diambil / Folder / Kamera / Babak), remembered.
const SORT_KEY = 'fotolab.sort';
export const sortMode = () => { const m = localStorage.getItem(SORT_KEY); return SORTS.some(s => s[0] === m) ? m : 'import'; };
export function applySort(mode = sortMode()) {
  localStorage.setItem(SORT_KEY, mode);
  const grid = $('#grid');
  grid.querySelectorAll('.grp-head').forEach(h => h.remove());
  const tiles = new Map([...grid.querySelectorAll('.tile')].map(t => [t.dataset.id, t]));
  const groups = groupPhotos([...photos.values()], mode);
  order = [];
  for (const g of groups) {
    if (g.label) {
      const h = document.createElement('div');
      h.className = 'grp-head'; h.dataset.key = g.key;
      h.innerHTML = '<b></b><span></span>';
      h.querySelector('b').textContent = g.label;
      h.querySelector('span').textContent = `${g.ids.length} gambar`;
      h.title = 'Klik untuk pilih semua dalam kumpulan ni';
      h.onclick = () => { selected.clear(); g.ids.filter(id => shows(photos.get(id))).forEach(id => selected.add(id)); updateCount(); };
      grid.append(h);
    }
    for (const id of g.ids) { const t = tiles.get(id); if (t) { grid.append(t); order.push(id); } }
  }
}
export function wireSort() {
  const sel = $('#lib-sort');
  sel.replaceChildren(...SORTS.map(([v, l]) => new Option(l, v)));
  sel.value = sortMode();
  sel.onchange = () => { applySort(sel.value); applyFilter(); onSelectionChange(); };
}

function updateCount() {
  $('#empty').hidden = photos.size > 0;
  onSelectionChange();
}

async function makeThumb(blob) {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image', resizeWidth: THUMB, resizeQuality: 'medium' });
  const s = Math.min(1, THUMB / Math.max(bmp.width, bmp.height));
  const c = new OffscreenCanvas(Math.round(bmp.width * s), Math.round(bmp.height * s));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  return { blob: await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 }), aspect: c.width / c.height };
}

const head = f => f.slice(0, 512 * 1024).arrayBuffer();
// what the catalog keeps of a linked original: a 2560 px JPEG (enough to view, cull and edit when the drive is away)
const PREVIEW = 2560;
// Proxy: a lighter copy for editing, grid and album layout (export always reads the original). Tetapan -> Katalog.
export const proxyPct = () => { const v = +localStorage.getItem('fotolab.proxy'); return [40, 60, 80, 100].includes(v) ? v : 60; };
async function proxyOf(f, pct, keepCopy = false) {
  const probe = await createImageBitmap(f, { imageOrientation: 'from-image' }), big = Math.max(probe.width, probe.height);
  const s = Math.min(1, Math.max(pct / 100, 1600 / big)); // never smaller than the editor's own working size
  if (s >= 1 && !keepCopy) { probe.close(); return null; } // small already: no proxy needed
  const c = new OffscreenCanvas(Math.max(1, Math.round(probe.width * s)), Math.max(1, Math.round(probe.height * s)));
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(probe, 0, 0, c.width, c.height); probe.close();
  const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 }); blob.scaled = s < 1;
  return blob;
}
async function previewOf(f) {
  const probe = await createImageBitmap(f, { imageOrientation: 'from-image' });
  const s = Math.min(1, PREVIEW / Math.max(probe.width, probe.height));
  const c = new OffscreenCanvas(Math.round(probe.width * s), Math.round(probe.height * s));
  c.getContext('2d').drawImage(probe, 0, 0, c.width, c.height); probe.close();
  return c.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
}

// Photos not marked Dibuang in the Pilih tab, in library order.
export const keptIds = () => order.filter(id => photos.get(id)?.pick !== 'reject');
export const libraryOrder = () => [...order];

// Decision from the Pilih tab: 'keep' | 'reject' | null (undecided).
export async function setPick(ids, pick) {
  for (const id of ids) {
    const p = photos.get(id); if (!p) continue;
    p.pick = pick ?? undefined;
    const full = await getPhoto(id); marks(full, p); await putPhoto(full);
  }
  onSelectionChange();
}

// Pilih tab: stars 0-5 and Protect (a protected photo is never thrown out by mistake)
export async function setKeywords(id, keywords) {
  const p = photos.get(id);
  if (!p) return;
  p.keywords = keywords.trim();
  const full = await getPhoto(id);
  if (full) { marks(full, p); await putPhoto(full); }
  applyFilter();
  onSelectionChange();
}

export async function setRating(ids, rating) {
  for (const id of ids) {
    const p = photos.get(id); if (!p) continue;
    p.rating = rating || undefined;
    const full = await getPhoto(id); marks(full, p); await putPhoto(full);
    tileTags(id);
  }
}
export async function setProtect(ids, on) {
  for (const id of ids) {
    const p = photos.get(id); if (!p) continue;
    p.protect = on || undefined;
    const full = await getPhoto(id); marks(full, p); await putPhoto(full);
    tileTags(id);
  }
}
function tileTags(id) {
  const p = photos.get(id), el = $('#grid').querySelector(`[data-id="${id}"] .tags`); if (!p || !el) return;
  el.textContent = (p.rating ? '★'.repeat(p.rating) : '') + (p.protect ? ' 🔒' : '');
  el.hidden = !el.textContent.trim();
}

export async function setCull(id, cull) {
  const p = photos.get(id); if (!p) return;
  p.cull = cull;
  const full = await getPhoto(id); marks(full, p); await putPhoto(full);
}

// Pixel size of the photo (imported before 0.9: read from the file header once, then kept).
export async function ensureSize(id) {
  const p = photos.get(id); if (!p) return null;
  if (p.w && p.h) return { w: p.w, h: p.h };
  const full = await getPhoto(id);
  let sz = imageSize(await head(full.blob));
  if (!sz) { const b = await createImageBitmap(full.blob, { imageOrientation: 'from-image' }); sz = { w: b.width, h: b.height }; b.close(); }
  full.w = p.w = sz.w; full.h = p.h = sz.h; await putPhoto(full);
  return sz;
}

// Fill time/aspect for photos imported before phase 2.
export async function ensureMeta(id) {
  const p = photos.get(id);
  if (p.aspect && p.time !== undefined) return p;
  const full = await getPhoto(id);
  if (full.time === undefined) full.time = readCaptureTime(await head(full.blob));
  if (!full.aspect) { const b = await createImageBitmap(full.thumb); full.aspect = b.width / b.height; b.close(); }
  full.lastModified ??= full.blob.lastModified;
  await putPhoto(full);
  Object.assign(p, { time: full.time, aspect: full.aspect, lastModified: full.lastModified, added: full.added });
  return p;
}

// ---- thumbnail rendering (lazy, limited concurrency) ----
const queue = new Set();
let running = 0;
function scheduleRender(id) { queue.add(id); pump(); }
function pump() {
  while (running < 3 && queue.size) {
    const id = queue.values().next().value; queue.delete(id); running++;
    renderTile(id).catch(e => console.error(e)).finally(() => { running--; pump(); });
  }
}
async function renderTile(id) {
  const p = photos.get(id), tile = $('#grid').querySelector(`[data-id="${id}"]`);
  if (!p || !tile) return;
  const bmp = await createImageBitmap(p.thumb);
  const off = await renderRecipe(bmp, beforeMode ? defaultRecipe() : p.recipe, THUMB); bmp.close();
  tile.classList.toggle('edited', isEdited(p.recipe));
  let cv = tile.querySelector('canvas');
  if (!cv) { cv = document.createElement('canvas'); tile.prepend(cv); }
  cv.width = off.width; cv.height = off.height;
  cv.getContext('2d').drawImage(off, 0, 0);
  cv.dataset.ready = '1';
  const badge = tile.querySelector('.badge'), name = presetName(p.recipe.presetId);
  badge.textContent = name || ''; badge.hidden = !name;
}
const io = new IntersectionObserver(entries => {
  for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); scheduleRender(e.target.dataset.id); }
}, { root: $('.lib-scroll'), rootMargin: '400px' });

// ---- Semua / Dah edit / Belum edit, and Sebelum / Selepas on the tiles ----
const FILTER_KEY = 'fotolab.filter';
let filter = ['all', 'edited', 'unedited'].includes(localStorage.getItem(FILTER_KEY)) ? localStorage.getItem(FILTER_KEY) : 'all';
let beforeMode = false;
let query = '';
const shows = p => inFolder(p) && (filter === 'all' || (filter === 'edited') === isEdited(p.recipe)) && matchesSearch(p, query);

// ---- photo folders (in the catalog): All / a folder / photos in no folder ----
const NONE = '__none', FKEY = () => 'fotolab.folderNow:' + DB;
let pfolders = [], folderNow = localStorage.getItem(FKEY()) || null;
export const inFolder = p => belongsTo(p.folder, folderNow);
export const folderKey = () => folderNow;
export const folderPhotos = () => [...photos.values()].filter(inFolder);
const relativePaths = new WeakMap();
export const photoFolders = () => [...pfolders];
export const currentFolder = () => (folderNow && folderNow !== NONE ? folderNow : null);
const saveFolders = () => setKv('photoFolders', pfolders);
function validFolder(name) {
  if (name.split('/').every(part => part.trim() && ![NONE, '__new'].includes(part))) return true;
  toast('Nama folder tidak sah.', { error: true });
  return false;
}
export async function addPhotoFolder(name) {
  name = String(name || '').trim(); if (!name || !validFolder(name)) return null;
  if (!pfolders.includes(name)) { pfolders = folderTree([...pfolders, name]); await saveFolders(); }
  renderFolders(); return name;
}
export async function openFolder(name) {
  folderNow = name || null; if (folderNow) localStorage.setItem(FKEY(), folderNow); else localStorage.removeItem(FKEY());
  $('.lib-scroll').scrollTop = 0;
  anchor = null; selected.clear(); renderFolders(); applyFilter(); onSelectionChange();
}
export async function setFolder(ids, name) {
  for (const id of ids) {
    const p = photos.get(id); if (!p) continue;
    p.folder = name || undefined;
    const full = await getPhoto(id); marks(full, p); await putPhoto(full);
  }
  renderFolders(); applyFilter(); onSelectionChange();
}
export async function renameFolder(from, to) {
  to = String(to || '').trim(); if (!to || to === from || !validFolder(to)) return;
  if (pfolders.includes(to)) return toast(`Folder "${to}" dah ada.`, { error: true });
  const rename = path => remapFolder(path, from, to);
  const next = pfolders.map(rename);
  if (to.startsWith(from + '/') || new Set(next).size !== next.length) return toast(`Folder "${to}" dah ada.`, { error: true });
  for (const p of photos.values()) {
    if (!belongsTo(p.folder, from)) continue;
    const full = await getPhoto(p.id);
    full.folder = rename(p.folder);
    await putPhoto(full);
    p.folder = full.folder;
  }
  pfolders = folderTree(next);
  await saveFolders();
  await openFolder(rename(folderNow));
}
export async function removeFolder(name) {
  pfolders = pfolders.filter(f => !belongsTo(f, name));
  await saveFolders();
  await setFolder([...photos.values()].filter(p => belongsTo(p.folder, name)).map(p => p.id), null);
  await openFolder(folderNow);
}
export function renderFolders() {
  const bar = $('#folder-bar'); if (!bar) return;
  const all = [...photos.values()], totals = new Map();
  let loose = 0;
  for (const p of all) {
    if (!p.folder) { loose++; continue; }
    let path = '';
    for (const part of p.folder.split('/')) {
      path = path ? path + '/' + part : part;
      totals.set(path, (totals.get(path) || 0) + 1);
    }
  }
  const n = path => totals.get(path) || 0;
  if (folderNow === NONE && !loose) folderNow = null;
  if (folderNow && folderNow !== NONE && !pfolders.includes(folderNow)) folderNow = null;
  const chip = (id, label, count, own) => `<span class="fchip${(folderNow ?? '') === id ? ' on' : ''}" data-folder="${id}"><button class="fopen">${label} <b>${count}</b></button>${own ? '<button class="fren" title="Tukar nama folder">✎</button><button class="fdel" title="Buang folder (gambar tak dipadam)">✕</button>' : ''}</span>`;
  const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  bar.innerHTML = `<span class="fb-label">Folder</span>${chip('', 'Semua gambar', all.length)}${pfolders.map(f => chip(esc(f), `📁 ${esc(f)}`, n(f), true)).join('')}${pfolders.length && loose ? chip(NONE, 'Tanpa folder', loose) : ''}<button id="folder-add" class="outline fadd">+ Folder</button>`;
  for (const row of bar.querySelectorAll('.fchip')) {
    const path = row.dataset.folder;
    if (!path || path === NONE) continue;
    const parts = path.split('/');
    row.style.paddingLeft = Math.min(60, (parts.length - 1) * 14) + 'px';
    row.title = path;
    row.querySelector('.fopen').firstChild.textContent = '📁 ' + parts.at(-1) + ' ';
  }
  if (currentFolder()) {
    const child = document.createElement('button');
    child.id = 'folder-child';
    child.className = 'outline fadd';
    child.textContent = '+ Subfolder';
    bar.append(child);
  }
  const head = document.querySelector('#library .lib-head h1');
  if (head) head.textContent = folderNow === NONE ? 'Tanpa folder' : folderNow || 'Semua gambar';
  const mv = $('#lib-move');
  if (mv) mv.replaceChildren(new Option('Pindah ke folder…', ''), ...pfolders.map(f => new Option(`📁 ${f}`, f)), new Option('+ Folder baru…', '__new'), new Option('Keluarkan dari folder', NONE));
}
function wireFolders() {
  const bar = $('#folder-bar'); if (!bar) return;
  bar.onclick = async e => {
    if (e.target.closest('#folder-child')) {
      const { ask } = await import('./ui.js');
      const name = (await ask('Nama subfolder:'))?.trim();
      if (!name) return;
      const folder = await addPhotoFolder(currentFolder() + '/' + name);
      if (!folder) return;
      await setFolder([...selected], folder);
      return openFolder(folder);
    }
    if (e.target.closest('#folder-add')) { const { ask } = await import('./ui.js'); const n = await ask('Nama folder baru (contoh: Akad, Sanding, Persandingan):'); const f = await addPhotoFolder(n); if (f) { await setFolder([...selected], f); await openFolder(f); } return; }
    const c = e.target.closest('.fchip'); if (!c) return;
    const name = c.dataset.folder;
    if (e.target.closest('.fren')) { const { ask } = await import('./ui.js'); const renamed = (await ask('Nama baru folder:', name.split('/').at(-1)))?.trim();
      if (renamed) await renameFolder(name, name.slice(0, name.lastIndexOf('/') + 1) + renamed);
      return; }
    if (e.target.closest('.fdel')) { if (confirm(`Buang folder "${name}" dan semua subfolder? Gambar kekal dalam katalog.`)) await removeFolder(name); return; }
    openFolder(name || null);
  };
  // drag photos onto a folder to move them
  bar.ondragover = e => { const c = e.target.closest('.fchip'); if (c && e.dataTransfer.types.includes('text/x-fotolab-photos')) { e.preventDefault(); c.classList.add('drop'); } };
  bar.ondragleave = e => e.target.closest('.fchip')?.classList.remove('drop');
  bar.ondrop = async e => {
    const c = e.target.closest('.fchip'); if (!c) return;
    e.preventDefault(); e.stopPropagation(); c.classList.remove('drop');
    const ids = JSON.parse(e.dataTransfer.getData('text/x-fotolab-photos') || '[]'), f = c.dataset.folder;
    await setFolder(ids, f === NONE || !f ? null : f);
    toast(`${ids.length} gambar dipindah ke ${f && f !== NONE ? `folder ${f}` : 'Tanpa folder'}.`);
  };
  const mv = $('#lib-move');
  if (mv) mv.onchange = async () => {
    const v = mv.value, ids = [...selected]; mv.value = ''; if (!v || !ids.length) return;
    let f = v;
    if (v === '__new') { const { ask } = await import('./ui.js'); f = await addPhotoFolder(await ask('Nama folder baru:')); if (!f) return; }
    await setFolder(ids, f === NONE ? null : f);
    toast(`${ids.length} gambar dipindah ke ${f === NONE ? 'Tanpa folder' : `folder ${f}`}.`);
  };
}
// the order the editor's filmstrip and arrow keys follow: what the grid shows (this folder), or everything
export const navOrder = id => {
  const visible = visibleIds();
  if (visible.includes(id)) return visible;
  const photo = photos.get(id);
  if (!photo || !inFolder(photo)) return [...order];
  return order.filter(key => photos.has(key) && inFolder(photos.get(key)));
};
export const visibleIds = () => order.filter(id => photos.has(id) && shows(photos.get(id)));
export function applyFilter(f = filter) {
  filter = f; localStorage.setItem(FILTER_KEY, f);
  const grid = $('#grid');
  let head = null, any = false;
  const closeHead = () => { if (head) head.hidden = !any; };
  for (const el of grid.children) {
    if (el.classList.contains('grp-head')) { closeHead(); head = el; any = false; continue; }
    const p = photos.get(el.dataset.id), on = !!p && shows(p);
    el.hidden = !on; if (on) any = true;
    if (!on) selected.delete(el.dataset.id);
  }
  closeHead();
  const all = folderPhotos(), ed = all.filter(p => isEdited(p.recipe)).length;
  const n = { all: all.length, edited: ed, unedited: all.length - ed };
  for (const b of document.querySelectorAll('#lib-filter [data-f]')) {
    b.classList.toggle('on', b.dataset.f === f); b.setAttribute('aria-pressed', String(b.dataset.f === f));
    b.querySelector('b').textContent = n[b.dataset.f];
  }
  const empty = $('#filter-empty');
  if (empty) { empty.hidden = !(all.length && !visibleIds().length); empty.innerHTML = query ? `Tiada gambar untuk carian "<b></b>".` : 'Tiada gambar dalam tapisan ni. Tekan <b>Semua</b>.'; if (query) empty.querySelector('b').textContent = query; }
}
export function setBefore(on) {
  if (beforeMode === on) return;
  beforeMode = on;
  $('#lib-before')?.classList.toggle('on', on); $('#lib-after')?.classList.toggle('on', !on);
  $('#grid').classList.toggle('before', on);
  refreshTiles(order);
}
// grid zoom: tile size, remembered
export function setZoom(px) {
  px = Math.max(120, Math.min(480, Math.round(px / 20) * 20));
  $('#grid').style.setProperty('--tile', `${px}px`); $('#lib-zoom').value = px;
  localStorage.setItem('fotolab.zoom', px);
}
export function wireFilter() {
  setZoom(+localStorage.getItem('fotolab.zoom') || 220);
  $('#lib-zoom').oninput = e => setZoom(+e.target.value);
  $('#lib-zoom-in').onclick = () => setZoom(+$('#lib-zoom').value + 40);
  $('#lib-zoom-out').onclick = () => setZoom(+$('#lib-zoom').value - 40);
  $('#library').addEventListener('wheel', e => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); setZoom(+$('#lib-zoom').value - Math.sign(e.deltaY) * 40); }, { passive: false });
  $('#lib-delete').onclick = () => removeSelected();
  $('#lib-search').oninput = e => { query = e.target.value; applyFilter(); onSelectionChange(); };
  $('#lib-filter').onclick = e => { const b = e.target.closest('[data-f]'); if (b) { applyFilter(b.dataset.f); onSelectionChange(); } };
  $('#lib-before').onclick = () => setBefore(true);
  $('#lib-after').onclick = () => setBefore(false);
}

export function refreshTiles(ids) {
  for (const id of ids) {
    const cv = $('#grid').querySelector(`[data-id="${id}"] canvas`);
    if (cv) delete cv.dataset.ready;
    scheduleRender(id);
  }
  applyFilter();
  onSelectionChange();
}

function addTile(p) {
  const el = document.createElement('div');
  el.className = 'tile'; el.dataset.id = p.id; el.dataset.name = p.name;
  el.innerHTML = `<span class="badge" hidden></span><span class="tags" hidden></span><span class="name"></span><i class="edit-dot" title="Dah edit"></i><button class="view-btn" title="Lihat besar (Space)" aria-label="Lihat besar">${icon('eye')}</button>`;
  el.querySelector('.name').textContent = p.name;
  el.title = p.name;
  el.draggable = true; // onto a folder above the grid
  el.ondragstart = e => { const ids = selected.has(p.id) ? [...selected] : [p.id]; e.dataTransfer.setData('text/x-fotolab-photos', JSON.stringify(ids)); e.dataTransfer.effectAllowed = 'move'; };
  $('#grid').append(el);
  order.push(p.id);
  tileTags(p.id);
  io.observe(el);
}

export function handleTileClick(e) {
  const el = e.target.closest('.tile'); if (!el) return;
  const id = el.dataset.id;
  if (e.shiftKey && anchor) {
    const [a, b] = [order.indexOf(anchor), order.indexOf(id)].sort((x, y) => x - y);
    if (!(e.ctrlKey || e.metaKey)) selected.clear();
    order.slice(a, b + 1).filter(x => photos.has(x) && shows(photos.get(x))).forEach(x => selected.add(x));
  } else if (e.ctrlKey || e.metaKey) {
    selected.has(id) ? selected.delete(id) : selected.add(id); anchor = id;
  } else {
    const only = selected.size === 1 && selected.has(id);
    selected.clear(); if (!only) selected.add(id); anchor = id;
  }
  updateCount();
}

export async function loadLibrary() {
  for (const p of (await listPhotos()).sort((a, b) => a.added - b.added)) {
    photos.set(p.id, meta(p));
    addTile(p);
  }
  pfolders = (await getKv('photoFolders').catch(() => null)) || [];
  for (const p of photos.values()) if (p.folder && !pfolders.includes(p.folder)) pfolders.push(p.folder);
  pfolders = folderTree(pfolders);
  renderFolders(); wireFolders(); wireInspector();
  applySort();
  applyFilter();
  updateCount();
}

// Where the original lives on disk (desktop app) and which folder it came from.
function sourceOf(f) {
  let path = null;
  try { path = window.fotolabDesktop?.pathFor?.(f) || null; } catch { /* browser */ }
  const rel = f.webkitRelativePath || '';
  const folder = path ? path.replace(/[\\/][^\\/]*$/, '').replace(/^.*[\\/]/, '') : rel.includes('/') ? rel.split('/').slice(-2, -1)[0] : null;
  return { path, folder: folder || null };
}

export async function importFiles(files, { folder } = {}) {
  const into = folder !== undefined ? folder : currentFolder();
  if (into) await addPhotoFolder(into);
  const { files: ok, pairs, skipped } = chooseImports(files);
  const destinations = new Map(ok.map(file => [file, importPath(into, relativePaths.get(file) || file.webkitRelativePath || '')]));
  pfolders = folderTree([...pfolders, ...new Set([...destinations.values()].filter(Boolean))]);
  await saveFolders();
  const notes = [skipped && `${skipped} fail bukan gambar dilangkau`, pairs && `${pairs} JPEG kamera dilangkau sebab RAW yang sama ada`].filter(Boolean);
  if (notes.length) toast(notes.join('. ') + '.');
  let done = 0, saved = 0;
  const errors = [];
  progress(0, ok.length, 'Import');
  const job = startJob('Import');
  await pool(ok.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), 3, async f => {
    if (!(await job.gate())) return;
    try {
      const dev = isRaw(f.name) ? await developRaw(f) : null; // RAW: default develop kept as a full-size fallback JPEG
      if (job.cancelled) return;
      // desktop app, JPEG / PNG with a known place on disk: the original stays there; the catalog keeps a preview
      const src = sourceOf(f), linked = !dev && !!src.path, pct = proxyPct();
      // what the catalog keeps: a proxy to edit on; the full picture only when it lives nowhere else
      const full = dev?.blob ?? f, onDisk = !!src.path;
      const blob = (pct < 100 || linked ? await proxyOf(full, pct, linked) : null) ?? full;
      const original = !onDisk && blob !== full ? full : undefined;
      const t = await makeThumb(blob);
      const hd = dev ? null : await head(f), info = dev ? dev.meta : readExif(hd), sz = dev ? { w: dev.w, h: dev.h } : imageSize(hd);
      const rec = { id: crypto.randomUUID(), name: f.name, blob, raw: !!dev, thumb: t.blob, aspect: t.aspect, time: info?.time ?? null,
        meta: info, source: src, linked: linked || undefined, original, folder: destinations.get(f) || undefined, proxy: blob.scaled ? pct : undefined, w: sz?.w, h: sz?.h, lastModified: f.lastModified, recipe: defaultRecipe(), added: Date.now() + done };
      if (job.cancelled) return;
      await putPhoto(rec);
      photos.set(rec.id, meta(rec));
      addTile(rec);
      saved++;
    } catch (e) {
      console.error(f.name, e);
      errors.push(isRaw(f.name) ? rawErrorText(f.name, e, e.model) : `${f.name}: fail ni tak dapat dibaca (rosak atau bukan gambar).`);
    }
    progress(++done, ok.length, 'Import');
  });
  progress(1, 1, 'Import'); endJob();
  if (job.cancelled) toast(`Import dibatalkan. ${saved} gambar sempat diimport.`);
  if (errors.length) toast(errors.length === 1 ? errors[0] : `${errors.length} fail gagal dibuka. ${errors[0]}`, { error: true, ms: 8000 });
  applySort();
  applyFilter();
  updateCount(); renderFolders();
}

export async function setRecipe(id, recipe) {
  const p = photos.get(id); if (!p) return;
  p.recipe = recipe;
  const full = await getPhoto(id); full.recipe = recipe; marks(full, p); await putPhoto(full);
  refreshTiles([id]);
}

// Save many recipes at once (bulk apply / undo), then redraw their tiles.
export async function setRecipes(map) {
  for (const [id, recipe] of map) {
    const p = photos.get(id); if (!p) continue;
    p.recipe = recipe;
    const full = await getPhoto(id); if (!full) continue;
    full.recipe = recipe; await putPhoto(full);
  }
  refreshTiles([...map.keys()].filter(id => photos.has(id)));
  document.dispatchEvent(new CustomEvent('recipes-changed', { detail: [...map.keys()] }));
}

export async function applyPreset(ids, presetId, amount) {
  let done = 0;
  progress(0, ids.length, 'Apply');
  for (const id of ids) {
    const p = photos.get(id);
    p.recipe = { ...p.recipe, presetId: presetId || null, amount };
    const full = await getPhoto(id); full.recipe = p.recipe; await putPhoto(full);
    progress(++done, ids.length, 'Apply');
  }
  refreshTiles(ids);
}

export async function removeSelected() {
  const prot = [...selected].filter(id => photos.get(id)?.protect);
  if (prot.length) { prot.forEach(id => selected.delete(id)); toast(`${prot.length} gambar dilindungi tak dibuang. Buka kunci di tab Pilih Gambar (kekunci L).`); }
  if (!selected.size || !confirm(`Buang ${selected.size} gambar dari senarai? (Fail asal tak disentuh.)`)) { updateCount(); return; }
  for (const id of selected) {
    await deletePhoto(id); photos.delete(id);
    $('#grid').querySelector(`[data-id="${id}"]`)?.remove();
  }
  order = order.filter(id => photos.has(id));
  selected.clear(); applySort(); applyFilter(); updateCount(); renderFolders();
}

// Collect files from a drop (supports folders).
export async function filesFromDrop(dt) {
  const entries = [...dt.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return [...dt.files];
  const out = [];
  const walk = async e => {
    if (e.isFile) {
      const file = await new Promise((res, rej) => e.file(res, rej));
      relativePaths.set(file, e.fullPath);
      out.push(file);
    }
    else if (e.isDirectory) {
      const r = e.createReader();
      for (;;) {
        const batch = await new Promise((res, rej) => r.readEntries(res, rej));
        if (!batch.length) break;
        for (const c of batch) await walk(c);
      }
    }
  };
  for (const e of entries) await walk(e);
  return out;
}

export async function filesFromDirectory(dir, prefix = dir.name) {
  const out = [];
  for await (const h of dir.values()) {
    if (h.kind === 'file') {
      const file = await h.getFile();
      relativePaths.set(file, prefix + '/' + h.name);
      out.push(file);
    } else out.push(...await filesFromDirectory(h, prefix + '/' + h.name));
  }
  return out;
}
