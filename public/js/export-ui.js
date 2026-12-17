// Export screen: which photos, what for (preset), size / DPI / quality, names, metadata, watermark, folder.
// Then "Semakan": dark, burnt, face cut by the crop, not edited, too small; export all or skip the flagged ones.
import { $, toast, progress, startJob, endJob } from './ui.js';
import { icon } from './icons.js';
import { photos, selected, keptIds, ensureSize, visibleIds, inFolder, folderKey, currentFolder } from './library.js';
import { getKv, setKv } from './store.js';
import { EXPORT_PRESETS, DEFAULT_EXPORT, FORMATS, outSize, outNames } from './core/export-opts.js';
import { ask } from './ui.js';
import { toneStats, faceCut, checkFlags, FLAG_TEXT } from './core/precheck.js';
import { isEdited } from './core/edited.js';
import { framedSize } from './core/frame.js';
import { renderRecipe } from './render-browser.js';
import { defaultRecipe } from './core/render.js';
import { exportPhotos } from './export.js';

const KEY = 'fotolab.export';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const load = () => { try { return { ...DEFAULT_EXPORT, ...JSON.parse(localStorage.getItem(KEY) || '{}'), watermark: null }; } catch { return { ...DEFAULT_EXPORT }; } };
const CORNERS = [['br', 'Kanan bawah'], ['bl', 'Kiri bawah'], ['tr', 'Kanan atas'], ['tl', 'Kiri atas'], ['c', 'Tengah']];

// Export presets of your own (Lightroom "User Presets"): every setting but the folder and watermark picture
const MINE = 'fotolab.exportPresets';
const mine = () => { try { return JSON.parse(localStorage.getItem(MINE)) || []; } catch { return []; } };
const PRESET_KEYS = ['size', 'long', 'short', 'mp', 'inches', 'dpi', 'quality', 'format', 'colour', 'enlarge', 'sharpen', 'sharpenAmount', 'metadata', 'artist', 'copyright', 'naming', 'suffix', 'prefix', 'wmOn', 'wmCorner', 'wmSize', 'wmOpacity'];

let dlg = null;
const dialog = () => { if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'export'; document.body.append(dlg); } return dlg; };

async function pickFolder(o) {
  try {
    const h = await window.showDirectoryPicker({ mode: 'readwrite', id: 'fotolab-export' });
    await setKv('export:dir', h); o.dir = h; return true;
  } catch (e) { if (e.name !== 'AbortError') toast(e.message, { error: true }); return false; }
}
async function folderReady(o) {
  if (!o.dir) return false;
  try {
    if ((await o.dir.queryPermission?.({ mode: 'readwrite' })) === 'granted') return true;
    return (await o.dir.requestPermission?.({ mode: 'readwrite' })) === 'granted';
  } catch { return false; }
}

// current: id of the photo open in the editor (or null)
export async function openExport({ current = null } = {}) {
  const o = load();
  o.dir = window.showDirectoryPicker ? (await getKv('export:dir').catch(() => null)) || null : null;
  const wm = await getKv('export:watermark').catch(() => null); // {blob, name}
  const kept = keptIds(), edited = kept.filter(id => isEdited(photos.get(id).recipe)), sel = [...selected].filter(id => photos.has(id));
  const folder = currentFolder() || (folderKey() ? 'Tanpa folder' : null), shown = visibleIds().filter(id => photos.get(id).pick !== 'reject');
  const sets = { current: current ? [current] : [], sel, edited, kept, shown, folder: folder ? [...photos.values()].filter(p => inFolder(p) && p.pick !== 'reject').map(p => p.id) : [] };
  const which0 = current ? 'current' : sel.length ? 'sel' : folder ? 'folder' : 'kept';
  const d = dialog();
  d.innerHTML = `
  <div class="bulk-head"><h2>Export</h2><button class="x" id="ex-x" aria-label="Tutup">✕</button></div>
  <div id="ex-form" class="ex-cols">
    <section>
      <h3>Gambar</h3>
      <div class="ex-radios">
        ${current ? `<label><input type="radio" name="ex-w" value="current"> Gambar ini</label>` : ''}
        <label><input type="radio" name="ex-w" value="sel" ${sel.length ? '' : 'disabled'}> Dipilih (${sel.length})</label>
        ${folder ? `<label><input type="radio" name="ex-w" value="folder"> Folder ${esc(folder)} (${sets.folder.length})</label>` : ''}
        <label><input type="radio" name="ex-w" value="edited" ${edited.length ? '' : 'disabled'}> Dah edit (${edited.length})</label>
        <label><input type="radio" name="ex-w" value="kept" ${kept.length ? '' : 'disabled'}> Semua, kecuali Dibuang (${kept.length})</label>
      </div>
      <h3>Guna untuk</h3>
      <div class="ex-chips">${EXPORT_PRESETS.map(p => `<button data-p="${p.id}">${p.label}</button>`).join('')}</div>
      <div class="ex-chips ex-mine" id="ex-mine"></div>
      <button id="ex-preset-add" class="outline small-btn">+ Simpan sebagai preset export</button>
    </section>
    <section>
      <h3>Fail</h3>
      <div class="ex-grid"><span>Format</span><select id="ex-format">${FORMATS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
        <span>Ruang warna</span><select id="ex-colour"><option value="srgb">sRGB (web, telefon, kebanyakan kedai cetak)</option><option value="adobe">Adobe RGB (1998) (lab profesional)</option></select></div>
      <label class="slider" id="ex-q-row"><span>Kualiti JPEG <output id="ex-q-out"></output></span><input id="ex-q" type="range" min="50" max="100"></label>
      <h3>Saiz gambar</h3>
      <select id="ex-size"><option value="full">Resolusi penuh</option><option value="long">Sisi panjang (px)</option><option value="short">Sisi pendek (px)</option><option value="mp">Megapiksel</option><option value="print">Ikut saiz cetak (inci)</option></select>
      <div class="ex-row" id="ex-long-row"><label>Sisi panjang <input id="ex-long" type="number" min="200" max="20000" step="1"> px</label></div>
      <div class="ex-row" id="ex-short-row"><label>Sisi pendek <input id="ex-short" type="number" min="100" max="20000" step="1"> px</label></div>
      <div class="ex-row" id="ex-mp-row"><label>Saiz <input id="ex-mp" type="number" min="0.5" max="200" step="0.5"> megapiksel</label></div>
      <div class="ex-row" id="ex-print-row"><label>Sisi panjang <input id="ex-inches" type="number" min="1" max="100" step="0.5"> inci</label></div>
      <div class="ex-row"><label>Resolusi <input id="ex-dpi" type="number" min="72" max="1200" step="1"> piksel per inci (DPI)</label></div>
      <label class="check"><input type="checkbox" id="ex-noenlarge"> Jangan besarkan gambar yang lebih kecil</label>
      <p class="dim small" id="ex-size-note"></p>
      <h3>Tajamkan untuk output</h3>
      <div class="ex-grid"><span>Untuk</span><select id="ex-sharpen"><option value="none">Tiada</option><option value="screen">Skrin (telefon, web)</option><option value="matte">Kertas matte</option><option value="glossy">Kertas glossy</option></select>
        <span>Kekuatan</span><select id="ex-sharpen-amt"><option value="low">Rendah</option><option value="standard">Standard</option><option value="high">Tinggi</option></select></div>
    </section>
    <section>
      <h3>Nama fail</h3>
      <div class="ex-radios">
        <label><input type="radio" name="ex-n" value="keep"> Nama asal + <input id="ex-suffix" class="inline" type="text" maxlength="40"></label>
        <label><input type="radio" name="ex-n" value="seq"> Turutan: <input id="ex-prefix" class="inline" type="text" maxlength="60" placeholder="Aisyah_Hakim"> mula <input id="ex-start" class="inline num" type="number" min="0" max="99999"></label>
      </div>
      <p class="dim small">Contoh: <code id="ex-name-eg"></code></p>
      <h3>Metadata</h3>
      <div class="ex-grid"><span>Sertakan</span><select id="ex-meta"><option value="all">Semua (kamera, lensa, tarikh + hak cipta)</option><option value="copyright">Hak cipta sahaja</option><option value="none">Tiada</option></select>
        <span>Jurugambar</span><input id="ex-artist" type="text" maxlength="80" placeholder="Nama awak / studio">
        <span>Hak cipta</span><input id="ex-copy" type="text" maxlength="120" placeholder="© 2026 Nama Studio"></div>
      <p class="dim small">Lokasi (GPS) dan maklumat peribadi tak pernah disalin.</p>
      <h3>Lain-lain</h3>
      <label class="check"><input type="checkbox" id="ex-wm"> Watermark / logo</label>
      <div id="ex-wm-box" class="ex-wm">
        <button id="ex-wm-pick" class="outline">${wm ? 'Tukar logo' : 'Pilih logo PNG'}</button><span class="dim small" id="ex-wm-name">${esc(wm?.name || 'Tiada logo')}</span>
        <input id="ex-wm-file" type="file" accept="image/png,image/webp" hidden>
        <select id="ex-wm-corner">${CORNERS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
        <label class="slider"><span>Saiz <output id="ex-wm-size-out"></output></span><input id="ex-wm-size" type="range" min="5" max="50"></label>
        <label class="slider"><span>Kelegapan <output id="ex-wm-op-out"></output></span><input id="ex-wm-op" type="range" min="10" max="100"></label>
      </div>
      <h3>Simpan ke</h3>
      <div class="ex-folder">${icon('folder')}<span id="ex-folder-name"></span><button id="ex-folder" class="outline">Pilih folder…</button></div>
      <label class="check"><input type="checkbox" id="ex-skip"> Langkau fail yang dah ada dalam folder (sambung export yang terhenti)</label>
    </section>
  </div>
  <div id="ex-check" hidden></div>
  <div class="btns"><span class="dim small grow" id="ex-summary"></span><button id="ex-cancel" class="outline">Batal</button><button id="ex-go" class="primary">Semak & export</button></div>`;

  const q = s => d.querySelector(s);
  const ids = () => sets[q('input[name="ex-w"]:checked')?.value] ?? [];
  let wmBlob = wm?.blob ?? null;
  q(`input[name="ex-w"][value="${which0}"]`)?.setAttribute('checked', '');
  const fill = () => {
    q('#ex-size').value = o.size; q('#ex-long').value = o.long; q('#ex-inches').value = o.inches; q('#ex-dpi').value = o.dpi; q('#ex-q').value = o.quality;
    q('#ex-short').value = o.short; q('#ex-mp').value = o.mp; q('#ex-format').value = o.format; q('#ex-colour').value = o.colour; q('#ex-noenlarge').checked = !o.enlarge;
    q('#ex-sharpen').value = o.sharpen; q('#ex-sharpen-amt').value = o.sharpenAmount; q('#ex-meta').value = o.metadata || (o.exif === false ? 'none' : 'all');
    q('#ex-artist').value = o.artist || ''; q('#ex-copy').value = o.copyright || '';
    q(`input[name="ex-n"][value="${o.naming}"]`).checked = true; q('#ex-suffix').value = o.suffix; q('#ex-prefix').value = o.prefix; q('#ex-start').value = o.start;
    q('#ex-skip').checked = o.skipExisting; q('#ex-wm').checked = !!o.wmOn && !!wmBlob;
    q('#ex-wm-corner').value = o.wmCorner || 'br'; q('#ex-wm-size').value = Math.round((o.wmSize || 0.15) * 100); q('#ex-wm-op').value = Math.round((o.wmOpacity || 0.8) * 100);
    sync();
  };
  const read = () => {
    Object.assign(o, { size: q('#ex-size').value, long: +q('#ex-long').value || 2048, inches: +q('#ex-inches').value || 10, dpi: +q('#ex-dpi').value || 300,
      quality: +q('#ex-q').value, naming: q('input[name="ex-n"]:checked').value, suffix: q('#ex-suffix').value, prefix: q('#ex-prefix').value,
      start: Math.max(0, +q('#ex-start').value || 1), skipExisting: q('#ex-skip').checked,
      short: +q('#ex-short').value || 1080, mp: +q('#ex-mp').value || 12, format: q('#ex-format').value, colour: q('#ex-colour').value, enlarge: !q('#ex-noenlarge').checked,
      sharpen: q('#ex-sharpen').value, sharpenAmount: q('#ex-sharpen-amt').value, metadata: q('#ex-meta').value, exif: q('#ex-meta').value !== 'none',
      artist: q('#ex-artist').value.trim(), copyright: q('#ex-copy').value.trim(),
      wmOn: q('#ex-wm').checked, wmCorner: q('#ex-wm-corner').value, wmSize: +q('#ex-wm-size').value / 100, wmOpacity: +q('#ex-wm-op').value / 100 });
  };
  const sync = () => {
    read();
    for (const b of d.querySelectorAll('.ex-chips [data-p]')) b.classList.toggle('on', b.dataset.p === o.preset);
    q('#ex-long-row').hidden = o.size !== 'long'; q('#ex-print-row').hidden = o.size !== 'print';
    q('#ex-short-row').hidden = o.size !== 'short'; q('#ex-mp-row').hidden = o.size !== 'mp';
    q('#ex-q-row').hidden = o.format !== 'jpeg'; q('#ex-sharpen-amt').disabled = o.sharpen === 'none';
    q('#ex-colour').disabled = o.format === 'png'; if (o.format === 'png') q('#ex-colour').value = 'srgb';
    for (const b of d.querySelectorAll('#ex-mine [data-mine]')) b.classList.toggle('on', b.dataset.mine === o.preset);
    q('#ex-q-out').textContent = o.quality; q('#ex-wm-size-out').textContent = `${Math.round(o.wmSize * 100)}%`; q('#ex-wm-op-out').textContent = `${Math.round(o.wmOpacity * 100)}%`;
    q('#ex-wm-box').hidden = !o.wmOn;
    const list = ids(), first = list[0] && photos.get(list[0]);
    q('#ex-name-eg').textContent = first ? outNames(list.slice(0, 1).map(id => photos.get(id).name), o)[0] : '–';
    const eg = first?.w ? outSize(first.w, first.h, o) : null;
    q('#ex-size-note').textContent = o.size === 'full' ? `Saiz penuh, ${o.dpi} DPI dalam fail.`
      : eg ? `Contoh: ${first.w}×${first.h} → ${eg.w}×${eg.h} px${eg.upscale ? ' (gambar ni lebih kecil, tak dibesarkan)' : eg.enlarged ? ' (dibesarkan)' : ''}.` : '';
    if (o.size === 'print') q('#ex-size-note').textContent += ` Perlu ${Math.round(o.inches * o.dpi)} px pada sisi panjang untuk ${o.inches} inci @ ${o.dpi} DPI.`;
    q('#ex-folder-name').textContent = !window.showDirectoryPicker ? 'Folder Downloads' : o.dir ? o.dir.name : 'Belum pilih (akan ditanya)';
    q('#ex-folder').hidden = !window.showDirectoryPicker;
    q('#ex-skip').closest('label').hidden = !window.showDirectoryPicker;
    q('#ex-summary').textContent = `${list.length} gambar`;
    q('#ex-go').disabled = !list.length;
  };
  d.querySelector('.ex-chips').onclick = e => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    o.preset = b.dataset.p;
    const p = EXPORT_PRESETS.find(x => x.id === o.preset);
    if (p.size) Object.assign(o, { size: p.size, quality: p.quality, dpi: p.dpi }, p.long ? { long: p.long } : {});
    fill();
  };
  for (const el of d.querySelectorAll('#ex-form input, #ex-form select')) el.addEventListener('input', () => {
    if (['ex-size', 'ex-long', 'ex-short', 'ex-mp', 'ex-inches', 'ex-dpi', 'ex-q', 'ex-format', 'ex-colour', 'ex-sharpen', 'ex-sharpen-amt', 'ex-noenlarge'].includes(el.id)) o.preset = 'custom';
    sync();
  });
  // own export presets: chips with ✕, and save the current settings as one
  const renderMine = () => {
    q('#ex-mine').innerHTML = mine().map((p, i) => `<span class="mine-chip"><button data-mine="${esc(p.id)}">${esc(p.name)}</button><button class="del" data-del="${i}" title="Buang preset export">✕</button></span>`).join('');
    sync();
  };
  q('#ex-mine').onclick = e => {
    const del = e.target.closest('[data-del]');
    if (del) { const list = mine(); if (confirm(`Buang preset export "${list[+del.dataset.del].name}"?`)) { list.splice(+del.dataset.del, 1); localStorage.setItem(MINE, JSON.stringify(list)); renderMine(); } return; }
    const b = e.target.closest('[data-mine]'); if (!b) return;
    const p = mine().find(x => x.id === b.dataset.mine); if (!p) return;
    Object.assign(o, p.settings, { preset: p.id }); fill();
  };
  q('#ex-preset-add').onclick = async () => {
    read(); const name = (await ask('Nama preset export:', 'Preset export saya'))?.trim(); if (!name) return;
    const list = mine(), id = 'u' + Date.now().toString(36);
    list.push({ id, name, settings: Object.fromEntries(PRESET_KEYS.map(k => [k, o[k]])) }); localStorage.setItem(MINE, JSON.stringify(list));
    o.preset = id; renderMine(); toast(`Preset export "${name}" disimpan.`);
  };
  q('#ex-wm').addEventListener('change', () => { if (q('#ex-wm').checked && !wmBlob) q('#ex-wm-file').click(); });
  q('#ex-wm-pick').onclick = () => q('#ex-wm-file').click();
  q('#ex-wm-file').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    wmBlob = f; await setKv('export:watermark', { blob: f, name: f.name });
    q('#ex-wm-name').textContent = f.name; q('#ex-wm-pick').textContent = 'Tukar logo'; q('#ex-wm').checked = true; sync();
  };
  q('#ex-folder').onclick = async () => { if (await pickFolder(o)) sync(); };
  const close = () => d.close();
  q('#ex-x').onclick = q('#ex-cancel').onclick = close;
  fill(); renderMine();

  q('#ex-go').onclick = async () => {
    read();
    if (o.wmOn && !wmBlob) return toast('Pilih logo PNG untuk watermark, atau buang tanda Watermark.', { error: true });
    const { dir, ...save } = o; localStorage.setItem(KEY, JSON.stringify(save));
    if (window.showDirectoryPicker && !(await folderReady(o)) && !(await pickFolder(o))) return;
    const list = ids();
    q('#ex-go').disabled = true;
    const flagged = await check(list, o, q);
    q('#ex-go').disabled = false;
    if (flagged.length) {
      const go = await review(d, q, flagged, list.length);
      if (go === 'back') return;
      if (go === 'skip') { const bad = new Set(flagged.map(f => f.id)); return run(list.filter(id => !bad.has(id)), o, wmBlob, close); }
    }
    run(list, o, wmBlob, close);
  };
  d.showModal();
}

// Semakan sebelum export -> [{id, flags}]
async function check(list, o, q) {
  const out = [];
  q('#ex-summary').textContent = 'Menyemak…';
  let n = 0;
  for (const id of list) {
    const p = photos.get(id);
    try {
      const s0 = await ensureSize(id), sz = (p.recipe.orient || 0) % 180 ? { w: s0.h, h: s0.w } : s0, fs = framedSize(sz.w, sz.h, p.recipe.frame);
      const bmp = await createImageBitmap(p.thumb);
      const c = await renderRecipe(bmp, { ...p.recipe, layers: null }, 320), c0 = await renderRecipe(bmp, defaultRecipe(), 320); bmp.close();
      const st = cv => toneStats(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height));
      const flags = checkFlags({ stats: st(c), base: st(c0), edited: isEdited(p.recipe),
        faceCut: faceCut(p.recipe.faces, p.recipe.frame), upscale: outSize(fs.w, fs.h, o).upscale });
      if (flags.length) out.push({ id, flags });
    } catch (e) { console.warn('check', id, e); }
    if (++n % 10 === 0) q('#ex-summary').textContent = `Menyemak ${n}/${list.length}…`;
  }
  return out;
}

// Show flagged photos; resolves 'all' | 'skip' | 'back'
function review(d, q, flagged, total) {
  q('#ex-form').hidden = true;
  const box = q('#ex-check'); box.hidden = false;
  box.innerHTML = `<div class="ex-warn">${icon('triangle-alert')}<div><b>${flagged.length} daripada ${total} gambar perlu disemak</b><p class="dim small">Awak tentukan: export semua, atau langkau yang bertanda. Klik gambar untuk buka dalam editor.</p></div></div>
    <ul class="ex-list">${flagged.map(f => `<li data-id="${f.id}"><img alt=""><div><b>${esc(photos.get(f.id).name)}</b><span>${f.flags.map(x => `<i class="flag">${FLAG_TEXT[x]}</i>`).join('')}</span></div></li>`).join('')}</ul>`;
  const urls = [];
  box.querySelectorAll('li').forEach(li => { const u = URL.createObjectURL(photos.get(li.dataset.id).thumb); urls.push(u); li.querySelector('img').src = u; });
  const btns = d.querySelector('.btns');
  const old = btns.innerHTML;
  btns.innerHTML = `<button id="ex-back" class="outline">Kembali</button><span class="grow"></span><button id="ex-skip-flag" class="outline">Langkau yang bertanda (${total - flagged.length})</button><button id="ex-all" class="primary">Export semua (${total})</button>`;
  return new Promise(resolve => {
    const end = v => { urls.forEach(u => URL.revokeObjectURL(u)); if (v === 'back') { btns.innerHTML = old; box.hidden = true; q('#ex-form').hidden = false; d.close(); } resolve(v); };
    q('#ex-back').onclick = () => end('back');
    q('#ex-skip-flag').onclick = () => end('skip');
    q('#ex-skip-flag').disabled = total === flagged.length;
    q('#ex-all').onclick = () => end('all');
    box.querySelector('.ex-list').onclick = async e => {
      const li = e.target.closest('li'); if (!li) return;
      end('back');
      (await import('./editor.js')).openEditor(li.dataset.id);
    };
  });
}

async function run(list, o, wmBlob, close) {
  close();
  if (!list.length) return toast('Tiada gambar untuk export.');
  const names = outNames(list.map(id => photos.get(id).name), o);
  const opts = { size: o.size, long: o.long, short: o.short, mp: o.mp, inches: o.inches, dpi: o.dpi, quality: o.quality, exif: o.exif, skipExisting: o.skipExisting,
    format: o.format, colour: o.colour, enlarge: o.enlarge, sharpen: o.sharpen, sharpenAmount: o.sharpenAmount, metadata: o.metadata, artist: o.artist, copyright: o.copyright,
    watermark: o.wmOn && wmBlob ? { blob: wmBlob, corner: o.wmCorner, size: o.wmSize, opacity: o.wmOpacity } : null };
  progress(0, list.length, 'Export');
  const job = startJob('Export');
  const heavy = list.some(id => photos.get(id)?.raw && photos.get(id)?.source?.path);
  const r = await exportPhotos(list, { names, dir: o.dir || null, opts, job, heavy, onProgress: (n, t) => progress(n, t, 'Export') });
  progress(1, 1); endJob();
  const saved = r.done - r.errors.length - r.skipped;
  const where = o.dir ? ` ke folder ${o.dir.name}` : '';
  if (r.errors.length) toast(`${r.errors.length} gagal: ${r.errors[0]}`, { error: true });
  if (r.stopped) return toast(`Export dihentikan. ${saved} gambar sempat disimpan${where}. Export semula dengan "Langkau fail yang dah ada" untuk sambung.`, { ms: 10000 });
  toast(`${saved} gambar siap export${where}.${r.skipped ? ` ${r.skipped} dilangkau (dah ada).` : ''}`);
}
