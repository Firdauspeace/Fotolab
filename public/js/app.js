import { $, toast, progress } from './ui.js';
import { refreshPresets, importPresetFiles, selectedPresetId } from './presets-ui.js';
import * as lib from './library.js';
import { exportPhotos } from './export.js';

const openEditor = async id => (await import('./editor.js')).openEditor(id);
const openSettings = async () => (await import('./settings-ui.js')).openSettings();

await refreshPresets();
await lib.loadLibrary();

$('#btn-add').onclick = () => $('#file-input').click();
$('#file-input').onchange = async e => { await lib.importFiles([...e.target.files]); e.target.value = ''; };
$('#btn-open').onclick = async () => {
  if (!window.showDirectoryPicker) return $('#file-input').click();
  try { await lib.importFiles(await lib.filesFromDirectory(await window.showDirectoryPicker({ id: 'fotolab-open' }))); }
  catch (e) { if (e.name !== 'AbortError') toast(e.message, { error: true }); }
};

$('#btn-import-preset').onclick = () => $('#preset-input').click();
$('#preset-input').onchange = async e => { await importPresetFiles([...e.target.files]); e.target.value = ''; };
$('#amount').oninput = () => { $('#amount-out').textContent = `${$('#amount').value}%`; };

const amount = () => Number($('#amount').value) / 100;
$('#btn-apply-all').onclick = () => lib.applyPreset([...lib.photos.keys()], selectedPresetId(), amount());
$('#btn-apply-sel').onclick = () => lib.applyPreset([...lib.selected], selectedPresetId(), amount());

$('#btn-export').onclick = async () => {
  const ids = lib.selected.size ? [...lib.selected] : lib.keptIds(); // Dibuang photos only when picked by hand
  if (!ids.length) return toast('Tiada gambar untuk export.');
  progress(0, ids.length, 'Export');
  const r = await exportPhotos(ids, { onProgress: (d, t) => progress(d, t, 'Export') });
  progress(1, 1);
  if (r.cancelled) return;
  if (r.errors.length) toast(`${r.errors.length} gagal: ${r.errors[0]}`, { error: true });
  toast(`${r.done - r.errors.length} gambar siap export.`);
};
$('#btn-settings').onclick = openSettings;

// Gambar / Album views
async function showView(v) {
  for (const k of ['photos', 'pick', 'album']) { $(`#view-${k}`).hidden = k !== v; $(`#nav-${k}`).classList.toggle('on', k === v); }
  $('#view-title').textContent = { photos: 'Gambar', pick: 'Pilih gambar', album: 'Album' }[v];
  for (const b of ['#btn-add', '#btn-open', '#btn-export']) $(b).hidden = v !== 'photos';
  if (v === 'photos') lib.onSelectionChange();
  if (v === 'album') (await import('./album.js')).showAlbum();
  if (v === 'pick') (await import('./cull.js')).showPick();
}
for (const k of ['photos', 'pick', 'album']) $(`#nav-${k}`).onclick = () => showView(k);

$('#grid').onclick = lib.handleTileClick;
$('#grid').ondblclick = e => { const t = e.target.closest('.tile'); if (t) openEditor(t.dataset.id); };
document.addEventListener('keydown', e => {
  if (!$('#editor').hidden || $('#view-photos').hidden || e.target.matches('input, textarea, select')) return;
  if (e.key === 'Delete' || e.key === 'Backspace') lib.removeSelected();
  if ((e.ctrlKey || e.metaKey) && e.key === 'a') { e.preventDefault(); lib.photos.forEach((_, id) => lib.selected.add(id)); lib.onSelectionChange(); }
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
