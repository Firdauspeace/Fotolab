import { startI18n } from './i18n.js';
import { wireFileMenu } from './file-menu.js';
import { icon } from './icons.js';
import { $, toast, progress, startJob, endJob, ask } from './ui.js';
import { refreshPresets, importPresetFiles, selectedPresetId, presets, addFolder } from './presets-ui.js';
import { openBulk, ensureFaces } from './bulk.js';
import { applySettings } from './core/sync.js';
import { defaultRecipe } from './core/render.js';
import { activeCatalog } from './core/catalog.js';
import * as lib from './library.js';
startI18n(); // English or Malay, from Tetapan

const openEditor = async (id, options) => (await import('./editor.js')).openEditor(id, options);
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
// a whole folder from the computer: its photos go into a FotoLab folder of the same name (unless one is open)
async function importFolder(files, name) {
  if (!files.length) return;
  if (!$('#editor').hidden) await showView('photos');
  if (!$('#editor').hidden) return;
  const into = lib.currentFolder() || (name ? await lib.addPhotoFolder(name) : null);
  await lib.importFiles(files, { folder: into });
  if (into) await lib.openFolder(into);
}
$('#folder-input').onchange = async e => {
  const files = [...e.target.files]; e.target.value = '';
  await importFolder(files, files[0]?.webkitRelativePath?.split('/')[0] || null);
};
$('#btn-open').onclick = async () => {
  // desktop app: a folder input gives File objects whose disk paths are known (RAW is re-read from there)
  if (window.fotolabDesktop) return $('#folder-input').click();
  if (!window.showDirectoryPicker) return $('#folder-input').click();
  try {
    const dir = await window.showDirectoryPicker({ id: 'fotolab-open' });
    await importFolder(await lib.filesFromDirectory(dir), dir.name);
  }
  catch (e) { if (e.name !== 'AbortError') toast(e.message, { error: true }); }
};

$('#lib-batch').onclick = () => $('#lib-presets').showModal();
$('#lib-presets-close').onclick = () => $('#lib-presets').close();
$('#btn-import-preset').onclick = () => $('#preset-input').click();
$('#btn-preset-folder').onclick = async () => { const n = await ask('Nama folder baru (contoh: Wedding Hangat):'); if (n?.trim()) addFolder(n); };
$('#preset-input').onchange = async e => { await importPresetFiles([...e.target.files]); e.target.value = ''; };
$('#amount').oninput = () => { $('#amount-out').textContent = `${$('#amount').value}%`; };

const amount = () => Number($('#amount').value) / 100;
// Apply the chosen preset with a preview first (and Undo after)
function applyChosen(ids) {
  $('#lib-presets').close();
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
$('#btn-settings').onclick = () => openSettings($('#btn-settings').classList.contains('has-update') ? 'about' : 'keys');
wireFileMenu(); // the catalog chip is the File menu (Ctrl+S, Ctrl+O…)
// with a new version waiting, the gear opens Tentang (where the update button is)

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
// from the album: edit one photo in the full editor, then come back
document.addEventListener('open-editor', async e => { await showView('photos'); await (await import('./editor.js')).openEditor(e.detail.id, { tab: e.detail.tab, back: e.detail.back }); });
document.addEventListener('editor-back', e => showView(e.detail));

$('#nav-editor').onclick = async () => {
  if (!$('#editor').hidden) return;
  const picking = !$('#view-pick').hidden;
  const id = picking ? (await import('./cull.js')).pickedPhoto() : [...lib.selected][0] || lib.visibleIds()[0];
  if (!id) { toast('Import gambar untuk mula mengedit.'); return $('#file-input').click(); }
  await showView('photos');
  await openEditor(id, picking ? { back: 'pick' } : {});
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
addEventListener('dragenter', e => { e.preventDefault(); if (!e.dataTransfer?.types.includes('Files')) return; depth++; $('#drop').hidden = false; }); // photos dragged inside the app (to a folder) are not an import
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('#drop').hidden = true; } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => {
  e.preventDefault(); depth = 0; $('#drop').hidden = true;
  if (!e.dataTransfer?.types.includes('Files')) return;
  const dirName = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).find(x => x?.isDirectory)?.name || null;
  const files = await lib.filesFromDrop(e.dataTransfer);
  const presetsIn = files.filter(f => /\.(xmp|cube)$/i.test(f.name));
  if (presetsIn.length) await importPresetFiles(presetsIn);
  const rest = files.filter(f => !presetsIn.includes(f));
  if (rest.length) { if (dirName) await importFolder(rest, dirName); else await lib.importFiles(rest); }
});

// New version (installed desktop app only): a notice card that stays until it is answered, and a dot on the gear.
const UPD_LATER = 'fotolab.updateLater';
function updateCard(st) {
  let card = $('#update-card');
  const later = sessionStorage.getItem(UPD_LATER) === st.available;
  if (!['downloading', 'ready'].includes(st.status) || later) { card?.remove(); return; }
  if (!card) {
    card = document.createElement('div'); card.id = 'update-card'; card.className = 'update-card'; card.setAttribute('role', 'status');
    card.innerHTML = `<div class="uc-icon" aria-hidden="true">↑</div><div class="uc-body"><b class="uc-title"></b><p class="uc-text"></p><div class="uc-bar"><i></i></div><div class="uc-btns"><button class="primary uc-go">Update sekarang</button><button class="outline uc-later">Nanti</button></div></div><button class="uc-x" aria-label="Tutup">✕</button>`;
    document.body.append(card);
    const later = () => { sessionStorage.setItem(UPD_LATER, card.dataset.v); card.remove(); };
    card.querySelector('.uc-later').onclick = later; card.querySelector('.uc-x').onclick = later;
    card.querySelector('.uc-go').onclick = async () => {
      card.querySelector('.uc-go').disabled = true; card.querySelector('.uc-text').textContent = 'App akan tutup dan buka semula dengan versi baru…';
      await fetch('/api/update', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ install: true }) }).catch(() => {});
    };
  }
  const ready = st.status === 'ready';
  card.dataset.v = st.available;
  card.classList.toggle('ready', ready);
  card.querySelector('.uc-title').textContent = ready ? `Update kecil sedia: versi ${st.available}` : `Update baru: versi ${st.available}`;
  card.querySelector('.uc-text').textContent = ready ? `Anda guna versi ${st.version}. Gambar, edit dan album kekal. Ambil masa beberapa saat.` : `Sedang dimuat turun di belakang (${st.percent || 0}%). Anda boleh terus bekerja.`;
  card.querySelector('.uc-bar').hidden = ready; card.querySelector('.uc-bar i').style.width = (st.percent || 0) + '%';
  card.querySelector('.uc-btns').hidden = !ready;
}
async function watchUpdate() {
  let st;
  try {
    const r = await fetch('/api/update');
    if (!r.ok) return; // browser mode / portable: nothing to watch
    st = await r.json();
  } catch { return; }
  if (!st.supported) return;
  $('#btn-settings').classList.toggle('has-update', st.status === 'ready');
  updateCard(st);
  setTimeout(watchUpdate, st.status === 'downloading' ? 3_000 : 60_000);
}
setTimeout(watchUpdate, 10_000);
