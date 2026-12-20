// The catalog chip in the top bar is a File menu, like Lightroom's: new, open, recent, save (Ctrl+S), save as
// (Ctrl+Shift+S), import (Ctrl+Shift+I), export (Ctrl+Shift+E). Edits are always kept in the app as you work;
// "Simpan" writes the catalog to its .fotolab file on the computer (the same file each time after the first).
import { $, toast, progress, ask } from './ui.js';
import { getKv, setKv, readAll, writeAll } from './store.js';
import { catalogs, activeCatalog, setActive, addCatalog, dbNameFor, packCatalog, unpackCatalog } from './core/catalog.js';

const DIRTY = () => 'fotolab.catalogDirty:' + activeCatalog(localStorage).id;
const SAVED = () => 'fotolab.catalogSaved:' + activeCatalog(localStorage).id;
const isDirty = () => localStorage.getItem(DIRTY()) === '1';
const mb = n => `${(n / 1048576).toFixed(n > 1e8 ? 0 : 1)} MB`;
const switchTo = id => { window.__fotolabLeaving = true; setActive(localStorage, id); location.reload(); }; // on purpose: no "leave?" box
const isHandle = h => h && typeof h.createWritable === 'function';
let fileName = null; // the .fotolab file this catalog saves to (once saved)

// ---- save ----
export async function saveCatalog({ as = false } = {}) {
  const cur = activeCatalog(localStorage);
  let handle = as ? null : await getKv('catalogFile').catch(() => null);
  if (!isHandle(handle)) handle = null;
  if (handle) { // the same file as last time: ask to write again if the app was restarted
    try {
      const ok = (await handle.queryPermission?.({ mode: 'readwrite' })) === 'granted' || (await handle.requestPermission?.({ mode: 'readwrite' })) === 'granted';
      if (!ok) handle = null;
    } catch { handle = null; }
  }
  const name = `${cur.name.replace(/[\\/:*?"<>|]/g, '_')}.fotolab`;
  if (!handle && window.showSaveFilePicker) {
    try { handle = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: 'Katalog FotoLab', accept: { 'application/octet-stream': ['.fotolab'] } }] }); }
    catch (e) { if (e.name === 'AbortError') return false; throw e; }
  }
  progress(0, 1, 'Simpan katalog');
  try {
    const stores = await readAll();
    stores.kv = (stores.kv || []).filter(([k]) => k !== 'catalogFile'); // a link to a file on this computer stays here
    const blob = packCatalog({ name: cur.name, stores });
    if (handle) {
      const w = await handle.createWritable(); await w.write(blob); await w.close();
      await setKv('catalogFile', handle); fileName = handle.name;
    } else { // no file access (some browsers): a download each time
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000); fileName = name;
    }
    localStorage.removeItem(DIRTY()); localStorage.setItem(SAVED(), String(Date.now())); showState();
    toast(`Katalog "${cur.name}" disimpan ke ${fileName} (${mb(blob.size)}).`);
    return true;
  } catch (e) { toast(`Gagal simpan katalog: ${e.message}`, { error: true }); return false; }
  finally { progress(1, 1); }
}

// ---- new / open ----
export async function newCatalog() {
  const name = (await ask('Nama katalog baru (contoh: Majlis Aisyah & Hakim):'))?.trim(); if (!name) return;
  switchTo(addCatalog(localStorage, name).id);
}
export async function openCatalogFile(f) {
  progress(0, 1, 'Buka katalog');
  try {
    const data = await unpackCatalog(f);
    // a name already in the list gets a number, so the two can be told apart
    const base = data.name || f.name.replace(/\.fotolab$/i, ''), names = new Set(catalogs(localStorage).map(c => c.name));
    let name = base, k = 2; while (names.has(name)) name = `${base} (${k++})`;
    const c = addCatalog(localStorage, name);
    await writeAll(dbNameFor(c.id), data.stores || {});
    toast(`Katalog "${c.name}" dibuka.`);
    switchTo(c.id);
  } catch (e) { toast(`${f.name}: ${e.message}`, { error: true }); }
  finally { progress(1, 1); }
}
async function pickCatalogFile() {
  if (window.showOpenFilePicker) {
    try {
      const [h] = await window.showOpenFilePicker({ types: [{ description: 'Katalog FotoLab', accept: { 'application/octet-stream': ['.fotolab'] } }] });
      return openCatalogFile(await h.getFile());
    } catch (e) { if (e.name !== 'AbortError') toast(e.message, { error: true }); return; }
  }
  const input = document.createElement('input'); input.type = 'file'; input.accept = '.fotolab';
  input.onchange = () => input.files[0] && openCatalogFile(input.files[0]);
  input.click();
}

// the .fotolab file of this catalog: its name, when it was last written, and whether there are newer changes
export async function catalogFileInfo() {
  const h = await getKv('catalogFile').catch(() => null);
  return { name: isHandle(h) ? h.name : fileName, savedAt: +localStorage.getItem(SAVED()) || null, dirty: isDirty() };
}

// ---- leaving the app: edits are kept automatically, but the .fotolab file is the copy on the computer ----
function leaveDialog() {
  return new Promise(resolve => {
    const dlg = document.createElement('dialog'); dlg.className = 'copy-dlg leave-dlg';
    dlg.innerHTML = `<form method="dialog"><h3>Simpan katalog ke fail sebelum keluar?</h3>
      <p class="dim small">Suntingan awak sudah disimpan automatik dalam app. Fail .fotolab ialah salinan di komputer (untuk backup atau pindah komputer), dan ada perubahan yang belum ditulis ke situ.</p>
      <div class="leave-btns"><button value="save" class="primary">Simpan dan keluar</button><button value="quit" class="outline">Keluar tanpa simpan</button><button value="cancel" class="outline">Batal</button></div></form>`;
    document.body.append(dlg);
    dlg.onclose = () => { const v = dlg.returnValue || 'cancel'; dlg.remove(); resolve(v); };
    dlg.showModal(); dlg.querySelector('[value=save]').focus();
  });
}
// true when the app may close now
async function okToLeave() {
  if (!isDirty()) return true;
  const v = await leaveDialog();
  if (v === 'quit') return true;
  if (v === 'save') return saveCatalog();
  return false;
}
function wireLeave() {
  const desk = window.fotolabDesktop;
  if (desk?.onClosing) { desk.onClosing(async () => { if (await okToLeave()) { window.__fotolabLeaving = true; desk.closeNow(); } }); return; }
  window.addEventListener('beforeunload', e => { if (!window.__fotolabLeaving && isDirty()) { e.preventDefault(); e.returnValue = ''; } }); // browser: its own "leave site?" box
}

// ---- the chip: name, and a dot while there are changes not yet saved to the file ----
function showState() {
  const el = $('#catalog-name'); if (!el) return;
  const dirty = localStorage.getItem(DIRTY()) === '1' && !!fileName;
  el.classList.toggle('dirty', dirty);
  el.title = dirty ? `Ada perubahan yang belum disimpan ke ${fileName} (Ctrl+S)` : fileName ? `Fail katalog: ${fileName}. Klik untuk menu Fail` : 'Klik untuk menu Fail: katalog baru, buka, simpan (Ctrl+S)';
}

// ---- the menu ----
const ITEMS = () => [
  ['new', 'Katalog baru…', ''],
  ['open', 'Buka katalog…', 'Ctrl+O'],
  ['recent'],
  ['-'],
  ['save', 'Simpan katalog', 'Ctrl+S'],
  ['saveas', 'Simpan katalog sebagai…', 'Ctrl+Shift+S'],
  ['-'],
  ['import', 'Import gambar…', 'Ctrl+Shift+I'],
  ['export', 'Export…', 'Ctrl+Shift+E'],
  ['-'],
  ['manage', 'Urus katalog…', ''],
];
function closeMenu() { $('#file-menu')?.remove(); document.removeEventListener('pointerdown', outside, true); }
const outside = e => { if (!e.target.closest('#file-menu, #catalog-name')) closeMenu(); };
function openMenu() {
  if ($('#file-menu')) return closeMenu();
  const cur = activeCatalog(localStorage), m = document.createElement('div');
  m.id = 'file-menu'; m.className = 'file-menu'; m.setAttribute('role', 'menu');
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  m.innerHTML = ITEMS().map(([id, label, key]) => {
    if (id === '-') return '<hr>';
    if (id === 'recent') return `<div class="fm-sub">Katalog</div>${catalogs(localStorage).map(c => `<button data-cat="${esc(c.id)}" class="${c.id === cur.id ? 'on' : ''}" role="menuitem"><span>${c.id === cur.id ? '✓ ' : ''}${esc(c.name)}</span></button>`).join('')}`;
    return `<button data-act="${id}" role="menuitem"><span>${label}</span><kbd>${key}</kbd></button>`;
  }).join('');
  document.body.append(m);
  const r = $('#catalog-name').getBoundingClientRect();
  Object.assign(m.style, { left: r.left + 'px', top: r.bottom + 6 + 'px' });
  m.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    closeMenu();
    if (b.dataset.cat) { if (b.dataset.cat !== cur.id) switchTo(b.dataset.cat); return; }
    run(b.dataset.act);
  };
  setTimeout(() => document.addEventListener('pointerdown', outside, true));
}
async function run(act) {
  if (act === 'new') return newCatalog();
  if (act === 'open') return pickCatalogFile();
  if (act === 'save') return saveCatalog();
  if (act === 'saveas') return saveCatalog({ as: true });
  if (act === 'import') return $('#btn-add')?.click();
  if (act === 'export') return $('#btn-export')?.click();
  if (act === 'manage') return (await import('./settings-ui.js')).openSettings('catalog');
}

export async function wireFileMenu() {
  // keys and the menu work at once; the saved file's name is read a moment later
  $('#catalog-name').onclick = openMenu;
  document.addEventListener('catalog-changed', () => { if (localStorage.getItem(DIRTY()) !== '1') { localStorage.setItem(DIRTY(), '1'); showState(); } });
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    const act = k === 's' ? (e.shiftKey ? 'saveas' : 'save') : k === 'o' && !e.shiftKey ? 'open' : e.shiftKey && k === 'i' ? 'import' : e.shiftKey && k === 'e' ? 'export' : null;
    if (!act) return;
    e.preventDefault(); e.stopPropagation(); closeMenu(); run(act);
  }, true);
  wireLeave();
  showState();
  const h = await getKv('catalogFile').catch(() => null);
  fileName = isHandle(h) ? h.name : null;
  showState();
}
