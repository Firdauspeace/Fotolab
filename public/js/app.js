import { icon } from './icons.js';
import { $, toast, progress, startJob, endJob } from './ui.js';
import { refreshPresets, importPresetFiles, selectedPresetId, presets, addFolder } from './presets-ui.js';
import { openBulk, ensureFaces } from './bulk.js';
import { applySettings } from './core/sync.js';
import { defaultRecipe } from './core/render.js';
import { activeCatalog } from './core/catalog.js';
import * as lib from './library.js';

const openEditor = async id => (await import('./editor.js')).openEditor(id);
const openSettings = async (tab = 'keys') => (await import('./settings-ui.js')).openSettings(tab);

$('#catalog-name').textContent = activeCatalog(localStorage).name; // before anything slow loads
for (const [id, image] of Object.entries({photos:'images', pick:'list-checks', editor:'sliders-horizontal', album:'book-open'})) {
  const b = $('#nav-' + id); b.querySelector('svg')?.remove(); b.insertAdjacentHTML('afterbegin', icon(image));
}
$('#btn-settings').innerHTML = icon('settings-2') + '<span>Tetapan</span>';
$('#btn-add').innerHTML = icon('plus') + 'Import';
$('#btn-open').innerHTML = icon('folder-open');
$('#btn-export').innerHTML = icon('download') + '<span>Eksport</span>';
await refreshPresets();
lib.wireSort();
lib.wireFilter();
await lib.loadLibrary();

$('#btn-add').onclick = () => $('#file-input').click();
$('#file-input').onchange = async e => {
  const files = [...e.target.files];
  e.target.value = '';
  if (files.length && !$('#editor').hidden) await showView('photos');
  if ($('#editor').hidden) await lib.importFiles(files);
};
$('#folder-input').onchange = $('#file-input').onchange;
$('#btn-open').onclick = async () => {
  // desktop app: a folder input gives File objects whose disk paths are known (RAW is re-read from there)
  if (window.fotolabDesktop) return $('#folder-input').click();
  if (!window.showDirectoryPicker) return $('#file-input').click();
  try {
    const files = await lib.filesFromDirectory(await window.showDirectoryPicker({ id: 'fotolab-open' }));
    if (!$('#editor').hidden) await showView('photos');
    if ($('#editor').hidden) await lib.importFiles(files);
  }
  catch (e) { if (e.name !== 'AbortError') toast(e.message, { error: true }); }
};

$('#btn-import-preset').onclick = () => $('#preset-input').click();
$('#btn-preset-folder').onclick = () => { const n = prompt('Nama folder baru (contoh: Wedding Hangat):'); if (n?.trim()) addFolder(n); };
$('#preset-input').onchange = async e => { await importPresetFiles([...e.target.files]); e.target.value = ''; };
$('#amount').oninput = () => { $('#amount-out').textContent = `${$('#amount').value}%`; };

const amount = () => Number($('#amount').value) / 100;
// Apply the chosen preset with a preview first (and Undo after)
function applyChosen(ids) {
  const id = selectedPresetId(), p = presets.find(x => x.id === id), a = amount();
  if (p?.kind === 'user') {
    const skin = p.snippet.groups?.includes('skin');
    return openBulk({ title: `Preset "${p.name}"`, ids, action: 'Apply',
      make: async (pid, r) => { const out = applySettings(r, p.snippet); if (skin && !out.faces) out.faces = await ensureFaces(pid); return out; } });
  }
  return openBulk({ title: p ? `Preset "${p.name}"` : 'Buang preset warna', ids, action: 'Apply',
    note: p ? `Kekuatan ${Math.round(a * 100)}%.` : '', make: (pid, r) => ({ ...r, presetId: id || null, amount: a }) });
}
$('#btn-apply-all').onclick = () => applyChosen(lib.visibleIds());
// Set semula edit: every edit gone, back to the original (faces found stay; Undo after)
$('#lib-reset').onclick = () => {
  const ids = lib.selected.size ? [...lib.selected] : lib.visibleIds();
  openBulk({ title: 'Set semula edit', ids, action: 'Set semula', note: 'Preset, Develop, retouch, crop, putar, AI Fill dan layer dibuang. Fail asal tak disentuh.',
    make: (id, r) => ({ ...defaultRecipe(), faces: r.faces ?? null }) });
};
$('#btn-apply-sel').onclick = () => applyChosen([...lib.selected]);

$('#btn-export').onclick = async () => {
  if (!lib.photos.size) return toast('Tiada gambar untuk export.');
  (await import('./export-ui.js')).openExport({ current: $('#editor').dataset.photo || null });
};
$('#btn-settings').onclick = () => openSettings('keys');
$('#catalog-name').onclick = () => openSettings('catalog');
$('#btn-about').onclick = () => openSettings('about');

// Gambar / Album views
async function showView(v) {
  if (!$('#editor').hidden) {
    if (!(await import('./editor.js')).closeEditor()) return;
  }
  for (const k of ['photos', 'pick', 'album']) { $(`#view-${k}`).hidden = k !== v; $(`#nav-${k}`).classList.toggle('on', k === v); }
  $('#view-title').textContent = { photos: 'Gambar', pick: 'Pilih gambar', album: 'Album' }[v];
  $('#nav-editor').classList.remove('on');
  for (const b of ['#btn-add', '#btn-open', '#btn-export']) $(b).hidden = v !== 'photos';
  if (v === 'photos') lib.onSelectionChange();
  if (v === 'album') (await import('./album.js')).showAlbum();
  if (v === 'pick') (await import('./cull.js')).showPick();
}
for (const k of ['photos', 'pick', 'album']) $(`#nav-${k}`).onclick = () => showView(k);

$('#nav-editor').onclick = async () => {
  if (!$('#editor').hidden) return;
  const id = [...lib.selected][0] || lib.libraryOrder()[0];
  if (!id) { toast('Import gambar untuk mula mengedit.'); return $('#file-input').click(); }
  await showView('photos');
  await openEditor(id);
};

const openView = async id => (await import('./viewer.js')).openViewer(id, { edit: openEditor });
$('#grid').onclick = e => {
  const v = e.target.closest('.view-btn');
  if (v) { e.stopPropagation(); return openView(v.closest('.tile').dataset.id); }
  lib.handleTileClick(e);
};
$('#grid').ondblclick = e => { if (e.target.closest('.view-btn')) return; const t = e.target.closest('.tile'); if (t) openEditor(t.dataset.id); };
document.addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || !$('#editor').hidden || $('#view-photos').hidden || e.target.matches('input, textarea, select')) return;
  if (e.key === 'Delete' || e.key === 'Backspace') lib.removeSelected();
  if ((e.ctrlKey || e.metaKey) && e.key === 'a') { e.preventDefault(); lib.visibleIds().forEach(id => lib.selected.add(id)); lib.onSelectionChange(); }
  if (e.key === ' ' && !e.target.closest('button')) { // Space: large view of the selected (or first shown) photo
    e.preventDefault();
    const id = [...lib.selected].find(x => lib.visibleIds().includes(x)) || lib.visibleIds()[0];
    if (id) openView(id);
  }
  if (e.key === '\\' && !e.repeat) lib.setBefore(true);
});
document.addEventListener('keyup', e => { if (e.key === '\\') lib.setBefore(false); });

document.addEventListener('paste', e => {
  if (e.target.closest('input, textarea, [contenteditable=true]') || !$('#editor').hidden) return;
  const files = [...e.clipboardData.files].filter(f => /\.(cube|xmp)$/i.test(f.name));
  const text = e.clipboardData.getData('text/plain').trim();
  if (!files.length && /<(?:x:xmpmeta|rdf:RDF)\b/i.test(text)) files.push(new File([text], 'Preset.xmp'));
  if (!files.length && /^LUT_3D_SIZE\s+/m.test(text)) files.push(new File([text], 'Preset.cube'));
  if (files.length) { e.preventDefault(); importPresetFiles(files); }
});

// drag & drop
let depth = 0;
addEventListener('dragenter', e => { e.preventDefault(); depth++; $('#drop').hidden = false; });
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('#drop').hidden = true; } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => {
  e.preventDefault(); depth = 0; $('#drop').hidden = true;
  const files = await lib.filesFromDrop(e.dataTransfer);
  const presetsIn = files.filter(f => /\.(xmp|cube)$/i.test(f.name));
  if (presetsIn.length) await importPresetFiles(presetsIn);
  const rest = files.filter(f => !presetsIn.includes(f));
  if (rest.length) await lib.importFiles(rest);
});

// tell once when a new version has been downloaded (installed desktop app only)
let updTold = false;
async function watchUpdate() {
  try {
    const r = await fetch('/api/update');
    if (!r.ok) return; // browser mode / portable: nothing to watch
    const st = await r.json();
    if (!st.supported) return;
    $('#btn-about').classList.toggle('has-update', st.status === 'ready');
    if (st.status === 'ready' && !updTold) { updTold = true; toast(`Versi ${st.available} sedia. Klik logo FotoLab di atas kiri untuk update.`); }
  } catch { return; }
  setTimeout(watchUpdate, 60_000);
}
setTimeout(watchUpdate, 15_000);
