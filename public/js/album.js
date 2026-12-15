// Album tab: pick photos, arrange them into print spreads automatically, tweak, export.
import { $, toast, progress } from './ui.js';
import * as lib from './library.js';
import { getPhoto, putPhoto, putAlbum, getAlbum } from './store.js';
import { renderRecipe } from './render-browser.js';
import { detectFaces } from './faces.js';
import { photoTime } from './core/exif.js';
import { faceBoxes } from './core/album/crop.js';
import { sharpness, signature, collapseBursts, groupMoments } from './core/album/select.js';
import { buildAlbum, nextTemplate } from './core/album/layout.js';
import { SIZES, sizeById, spreadPx, pageAspect } from './core/album/geometry.js';
import { drawSheet, sheetOf, sheetSlots, cropFor, textRect, ensureFonts, newText } from './album-render.js';
import { layersKey } from './core/layers.js';
import { injectFontPreviews, fontPickerHtml, wireFontCats } from './font-load.js';
import { frameAspect, mapFaces } from './core/frame.js';
import { createDesign, collageSpreads, templateSpreads, loadTemplates } from './album-design.js';
import { recipeKey as designKey, History } from './core/history.js';
import { STYLES, THEMES } from './core/album/themes.js';
import { applyTheme, fillRoles, photoItem } from './core/album/design.js';
import { duplicateSpread, removeSpread, moveSpread, addBlankSpread, usedPhotos, pickBest, perSpread, mergeLocked, respace, lookTheme, FRAMES, SPACING } from './core/album/spreads.js';
import { TEMPLATE_LIBRARY } from './core/album/templates.js';
import { pickTemplate } from './core/album/layout.js';

const view = $('#view-album');
view.innerHTML = `
  <aside class="side album-side">
    <div>
      <h2>Album</h2>
      <p class="dim">Gambar disusun ikut masa diambil, babak demi babak.</p>
    </div>
    <div class="field"><span class="label">Gambar</span>
      <div class="seg" id="album-source">
        <button data-v="all" class="on">Semua</button><button data-v="sel">Dipilih</button>
      </div></div>
    <label class="field"><span class="label">Saiz album</span>
      <select id="album-size">${SIZES.map(s => `<option value="${s.id}">${s.label}</option>`).join('')}</select></label>
    <div class="field"><span class="label">Gaya</span>
      <div class="seg" id="album-style">
        <button data-v="kemas" class="on">Kemas</button><button data-v="collage">Collage</button><button data-v="template">Template</button>
      </div>
      <p class="dim small" id="album-style-hint"></p></div>
    <details class="field album-more" id="album-details" open>
      <summary class="label">Butiran & tema album</summary>
      <label class="field"><span class="label">Nama pasangan</span><input id="album-names" type="text" placeholder="Aisyah & Hakim" maxlength="60"></label>
      <div class="two-in"><label class="field"><span class="label">Tarikh majlis</span><input id="album-date" type="text" placeholder="12 . 12 . 2026" maxlength="40"></label>
      <label class="field"><span class="label">Tajuk</span><input id="album-title" type="text" placeholder="Raikan Cinta" maxlength="40"></label></div>
      <label class="field"><span class="label">Tema</span><select id="album-theme"><option value="">Tiada (warna template)</option>${STYLES.map(s => THEMES[s.id].colours.map((c, i) => `<option value="${s.id}:${i}">${s.label} · ${c.name}</option>`).join('')).join('')}</select></label>
      <div class="two-in">
        <label class="field"><span class="label">Bingkai</span><select id="album-frame"><option value="">Ikut tema</option><option value="none">Tiada</option><option value="thin">Putih nipis</option><option value="thick">Putih tebal</option><option value="gold">Emas</option><option value="black">Hitam</option></select></label>
        <label class="field"><span class="label">Jarak</span><select id="album-spacing"><option value="sederhana">Sederhana</option><option value="rapat">Rapat</option><option value="lapang">Lapang</option></select></label>
      </div>
      <div class="two-in">
        <label class="field"><span class="label">Corak latar</span><select id="album-pattern"><option value="">Ikut tema</option><option value="none">Tiada</option><option value="songket">Songket</option><option value="floral">Bunga</option><option value="marble">Marmar</option><option value="dots">Titik</option></select></label>
        <label class="field"><span class="label">Warna latar</span><input id="album-bg" type="color" value="#ffffff"></label>
      </div>
      <button id="album-theme-all" class="outline">Guna pada semua spread</button>
      <div class="two-in">
        <label class="field"><span class="label">Bilangan gambar</span><input id="album-count" type="number" min="0" step="1" placeholder="Semua"></label>
        <label class="field"><span class="label">Bilangan spread</span><input id="album-spreads" type="number" min="0" step="1" placeholder="Auto"></label>
      </div>
      <p class="dim small">Bilangan gambar: yang terbaik (bintang, tajam, muka jelas) dipilih. Gambar 5 bintang dan yang dilindungi sentiasa masuk.</p>
    </details>
    <button id="album-build" class="primary big">Susun auto</button>
    <p id="album-info" class="dim"></p>
    <div id="album-text-panel" class="field tool-panel" hidden>
      <span class="label">Teks</span>
      <textarea id="album-text-input" rows="2"></textarea>
      ${fontPickerHtml('album-font-cat', 'album-font')}
      <div class="seg" id="album-color"><button data-c="#ffffff">Putih</button><button data-c="#000000">Hitam</button></div>
      <label class="slider"><span>Saiz <output id="album-text-size-out"></output></span><input id="album-text-size" type="range" min="2" max="16" value="7"></label>
      <button id="album-text-del" class="danger">Buang teks</button>
    </div>
    <div id="album-crop-panel" class="field tool-panel" hidden>
      <div class="panel-row"><span class="label">Crop gambar</span><button id="album-replace">Tukar gambar</button></div>
      <p class="dim small">Seret gambar untuk alih kedudukan.</p><label class="slider"><span>Saiz gambar <output id="album-zoom-out"></output></span><input id="album-zoom" type="range" min="20" max="400" value="100"></label>
      <div class="two-btn"><button id="album-crop-auto" class="outline">Crop auto</button><button id="album-crop-done" class="primary">Siap</button></div>
    </div>
    <div id="album-tools" class="step" hidden>
      <button id="album-relayout">Tukar layout</button>
      <button id="album-add-text">+ Tambah teks</button>
    </div>
    <div class="side-actions">
      <button id="album-export" class="outline big" disabled>Export album</button>
      <p class="dim small">Satu JPEG 300 DPI setiap spread, dengan bleed 3 mm.</p>
    </div>
  </aside>
  <main class="album-main">
    <div id="album-empty" class="empty"><p>Belum ada album.<br>Pilih gambar, kemudian tekan <b>Susun auto</b>.</p></div>
    <div id="album-work" class="album-work" hidden>
      <div class="album-head">
        <button id="album-prev" class="outline icon" aria-label="Spread sebelum">‹</button>
        <span id="album-pos"></span>
        <button id="album-next" class="outline icon" aria-label="Spread seterusnya">›</button>
        <button id="album-undo" class="outline icon" title="Undo (Ctrl+Z)">↶</button>
        <button id="album-redo" class="outline icon" title="Redo (Ctrl+Y)">↷</button>
        <span class="sp-tools" id="sp-tools">
          <button id="sp-left" class="outline icon" title="Alih spread ke kiri">◀</button><button id="sp-right" class="outline icon" title="Alih spread ke kanan">▶</button>
          <button id="sp-dup" class="outline" title="Salin spread ni">Salin</button><button id="sp-add" class="outline" title="Tambah spread kosong selepas ni">+ Spread</button>
          <button id="sp-lock" class="outline icon" title="Kunci spread: tak berubah bila Susun semula">🔒</button>
          <button id="sp-reset" class="outline" title="Susun semula spread ni sahaja">Set semula</button>
          <button id="sp-del" class="danger icon" title="Buang spread">✕</button>
        </span>
        <span class="grow"></span>
        <span class="dim small" id="album-hint">Seret gambar ke gambar lain untuk tukar tempat</span>
      </div>
      <div id="album-wrap" class="album-wrap">
        <div id="album-stage" class="album-stage"><canvas id="album-canvas"></canvas></div>
      </div>
      <div id="album-strip" class="album-strip"></div>
      <div class="album-tray-wrap"><span class="dim small" id="album-tray-label">Gambar belum guna: seret ke spread. Seret gambar dari spread ke sini untuk buang.</span><div id="album-tray" class="album-tray"></div></div>
      <div id="album-picker" class="album-picker" hidden><div class="picker-head"><b id="album-picker-title">Pilih gambar cover</b><button id="album-picker-close" class="outline">Tutup</button></div><div class="picker-grid"></div></div>
    </div>
  </main>`;

let album = null, cur = 0, source = 'all', sizeId = SIZES[0].id, style = 'kemas';
const size = () => sizeById(album?.size ?? sizeId);

// ---- photo info and preview images ----
// aspect and faces as the photo looks after its Komposisi (crop / expansion)
const shape = p => ({ aspect: frameAspect(p.aspect || 1.5, p.recipe.frame), faces: mapFaces(p.recipe.faces ?? p.faces ?? [], p.recipe.frame) });
const info = () => new Map([...lib.photos.values()].map(p => [p.id, shape(p)]));
const previews = new Map(); // key -> Promise<canvas>, oldest first
const MAX_PREVIEWS = 150;    // ~0.6 MB each
const recipeKey = (id, r) => `${id}|${r.presetId}|${JSON.stringify(r.adjustments)}|${r.amount}|${JSON.stringify(r.retouch)}|${r.fills?.length ?? 0}|${r.faces?.length ?? -1}|${JSON.stringify(r.frame)}|${r.rotate ?? 0}|${r.expand?.patchPng?.size ?? 0}|${layersKey(r.layers)}`;
function preview(id) {
  const p = lib.photos.get(id);
  if (!p) return null;
  const key = recipeKey(id, p.recipe);
  if (previews.has(key)) { const v = previews.get(key); previews.delete(key); previews.set(key, v); } // most recent last
  else {
    if (previews.size >= MAX_PREVIEWS) previews.delete(previews.keys().next().value);
    previews.set(key, (async () => {
      const bmp = await createImageBitmap(p.thumb);
      try { return await renderRecipe(bmp, p.recipe, 480); } finally { bmp.close(); }
    })().catch(e => { previews.delete(key); throw e; }));
  }
  return previews.get(key);
}
const safePreview = async id => { try { return await preview(id); } catch (e) { console.error(id, e); return null; } };

// ---- drawing ----
let drawToken = 0;
async function draw() {
  const token = ++drawToken, cv = $('#album-canvas'), stage = $('#album-stage');
  cv.dataset.drawn = '0';
  $('#album-picker').hidden = true;
  $('#album-empty').hidden = !!album;
  $('#album-work').hidden = $('#album-tools').hidden = !album;
  $('#album-export').disabled = !album;
  $('#album-size').value = size().id;
  showInfo();
  if (!album) return;
  cur = Math.max(-1, Math.min(cur, album.spreads.length - 1));
  $('#album-pos').textContent = cur < 0 ? 'Cover' : `Spread ${cur + 1} / ${album.spreads.length}`;
  $('#album-prev').disabled = cur === -1;
  $('#album-next').disabled = cur === album.spreads.length - 1;
  toolPanels();
  D.refresh();
  $('#album-hint').textContent = D.active() ? 'Klik layer untuk pilih · seret untuk alih · scroll untuk saiz' : cur < 0 ? '' : 'Seret gambar ke gambar lain untuk tukar tempat';

  const sheet = sheetOf(album, cur), sp = sheet.sp, wrap = $('#album-wrap');
  const cssW = Math.max(200, Math.min(wrap.clientWidth, (wrap.clientHeight * sp.W) / sp.H));
  const scale = cssW / sp.W, dpr = devicePixelRatio || 1;
  stage.style.width = `${cssW}px`; stage.style.height = `${Math.round(sp.H * scale)}px`;
  await ensureFonts(sheet);
  if (token !== drawToken) return;
  const isDesign = !!sheet.design;
  if (isDesign) D.overlays(sheet, scale); else overlays(sheet, scale);
  const pages = [...stage.querySelectorAll('.page')];
  const chosen = pages[adjust?.page ?? selText?.page ?? 0];
  const layout = adjust ? chosen?.querySelector('.relayout') : stage.querySelector('.relayout');
  $('#album-relayout').hidden = isDesign || !layout;
  $('#album-relayout').onclick = () => layout?.click();
  $('#album-add-text').hidden = isDesign;
  $('#album-add-text').onclick = () => chosen?.querySelector('.add-text')?.click();
  strip();
  const off = new OffscreenCanvas(Math.round(sp.W * scale * dpr), Math.round(sp.H * scale * dpr));
  await drawSheet(off.getContext('2d'), sheet, scale * dpr, info(), safePreview);
  if (token !== drawToken) return;
  cv.width = off.width; cv.height = off.height;   // resize only now: resizing clears the canvas
  cv.getContext('2d').drawImage(off, 0, 0);
  cv.dataset.drawn = '1';
}

const measure = new OffscreenCanvas(1, 1).getContext('2d');
function overlays(sheet, scale) {
  const stage = $('#album-stage'), { sp } = sheet;
  stage.querySelectorAll('.page, .ditems').forEach(e => e.remove());
  stage.classList.remove('filling');
  stage.classList.toggle('cover', !!sp.cover);
  const slots = sheetSlots(sheet), aspect = pageAspect(size()), meta = info();
  const spine = (sp.bleed + sp.trimW / 2) * scale;
  sheet.pages.forEach(({ side, page }, pi) => {
    const el = document.createElement('div');
    const left = side === 'R' ? spine : 0, width = side === 'C' ? sp.W * scale : side === 'R' ? sp.W * scale - spine : spine;
    el.className = `page page-${side}`; el.dataset.tpl = page.tpl;
    Object.assign(el.style, { left: `${left}px`, width: `${width}px` });
    for (const s of slots.filter(s => s.page === pi)) {
      const d = document.createElement('div');
      d.className = 'slot'; d.dataset.page = pi; d.dataset.slot = s.slot; d.dataset.id = s.id;
      d.dataset.name = lib.photos.get(s.id)?.name ?? '';
      d.title = d.dataset.name + ' · Klik untuk crop atau ubah saiz';
      d.classList.toggle('adjusting', adjust?.page === pi && adjust?.id === s.id);
      Object.assign(d.style, { left: `${s.rect.x * scale - left}px`, top: `${s.rect.y * scale}px`, width: `${s.rect.w * scale}px`, height: `${s.rect.h * scale}px` });
      el.append(d);
    }
    (page.texts ?? []).forEach((t, ti) => {
      const r = textRect(measure, sheet, pi, t), d = document.createElement('div');
      d.className = 'text-box'; d.dataset.page = pi; d.dataset.ti = ti;
      d.classList.toggle('on', selText?.page === pi && selText?.ti === ti);
      Object.assign(d.style, { left: `${r.x * scale - left}px`, top: `${r.y * scale}px`, width: `${r.w * scale}px`, height: `${r.h * scale}px` });
      el.append(d);
    });
    const tools = document.createElement('div');
    tools.className = 'page-tools';
    const btn = (cls, text, fn) => { const b = document.createElement('button'); b.className = cls; b.textContent = text; b.onclick = fn; tools.append(b); };
    if (side === 'C') btn('cover-pick', 'Tukar gambar', () => openPicker());
    else {
      const aspects = page.photos.map(id => meta.get(id)?.aspect ?? 1.5);
      if (nextTemplate(page, aspects, aspect) !== page.tpl) btn('relayout', 'Tukar layout', () => { page.tpl = nextTemplate(page, aspects, aspect); save(); draw(); });
    }
    btn('add-text', '+ Teks', () => {
      const target = side === 'C' ? album.cover : page;
      (target.texts ??= []).push(newText(side === 'C'));
      selText = { page: pi, ti: target.texts.length - 1 }; adjust = null;
      save(); draw();
    });
    el.append(tools);
    stage.append(el);
  });
}

// ---- text and slot-crop tools ----
let selText = null, adjust = null; // {page, ti} on the current sheet; {page, id}
const pageAt = pi => sheetOf(album, cur).pages[pi]?.page;
const textOf = sel => { if (!sel) return null; return cur < 0 ? album.cover.texts?.[sel.ti] : pageAt(sel.page)?.texts?.[sel.ti]; };
function toolPanels() {
  const t = textOf(selText);
  if (!t) selText = null;
  $('#album-text-panel').hidden = !t;
  $('#album-crop-panel').hidden = !adjust;
  if (adjust) {
    const pct = Math.round((adjustPage()?.crops?.[adjust.id]?.z ?? 1) * 100);
    $('#album-zoom').value = pct;
    $('#album-zoom-out').textContent = pct + '%';
  }
  if (!t) return;
  if (document.activeElement !== $('#album-text-input')) $('#album-text-input').value = t.text;
  for (const b of $('#album-font').children) b.classList.toggle('on', b.dataset.f === t.font);
  for (const b of $('#album-color').children) b.classList.toggle('on', b.dataset.c === t.color);
  $('#album-text-size').value = Math.round(t.size * 100);
  $('#album-text-size-out').textContent = Math.round(t.size * 100);
}
const textChanged = (() => { let tm; return () => { clearTimeout(tm); tm = setTimeout(() => { save(); draw(); }, 120); }; })();
$('#album-text-input').oninput = e => { const t = textOf(selText); if (t) { t.text = e.target.value; textChanged(); } };
injectFontPreviews();
wireFontCats($('#album-font-cat'), $('#album-font'));
$('#album-font').onclick = e => { const b = e.target.closest('button'), t = textOf(selText); if (b && t) { t.font = b.dataset.f; save(); draw(); } };
$('#album-color').onclick = e => { const b = e.target.closest('button'), t = textOf(selText); if (b && t) { t.color = b.dataset.c; save(); draw(); } };
$('#album-text-size').oninput = e => { const t = textOf(selText); if (t) { t.size = +e.target.value / 100; textChanged(); toolPanels(); } };
$('#album-text-del').onclick = () => {
  if (!selText) return;
  const list = cur < 0 ? album.cover.texts : pageAt(selText.page).texts;
  list.splice(selText.ti, 1); selText = null; save(); draw();
};
const adjustPage = () => (cur < 0 ? album.cover : pageAt(adjust.page));
$('#album-zoom').oninput = e => {
  const slot = $('#album-stage .slot.adjusting');
  if (!slot || !adjust) return;
  const z = adjustPage().crops?.[adjust.id]?.z ?? 1;
  panCrop(slot, 0, 0, Number(e.target.value) / (100 * z));
  $('#album-zoom-out').textContent = e.target.value + '%';
  redrawSoon();
};
$('#album-zoom').onchange = () => save();
$('#album-crop-auto').onclick = () => { if (adjust) { delete adjustPage().crops?.[adjust.id]; save(); draw(); } };
$('#album-crop-done').onclick = () => { adjust = null; draw(); };

// ---- cover photo picker ----
$('#album-replace').onclick = () => cur < 0 ? openPicker() : openPicker(lib.keptIds(), 'Tukar gambar', id => {
  if (!adjust) return;
  const page = adjustPage(), at = page.photos.indexOf(adjust.id);
  if (at < 0) return;
  const other = page.photos.indexOf(id);
  if (other >= 0) page.photos[other] = adjust.id;
  page.photos[at] = id;
  delete page.crops?.[id];
  adjust = null; save(); draw();
});
function openPicker(ids = lib.keptIds().filter(id => lib.photos.has(id)), title = 'Pilih gambar cover', onPick = id => { album.cover.photo = id; delete album.cover.crops; save(); draw(); }) {
  $('#album-picker-title').textContent = title;
  const grid = $('#album-picker .picker-grid');
  grid.replaceChildren(...ids.map(id => {
    const b = document.createElement('button'), img = new Image();
    b.dataset.name = lib.photos.get(id).name; b.title = b.dataset.name;
    img.src = URL.createObjectURL(lib.photos.get(id).thumb); img.onload = () => URL.revokeObjectURL(img.src);
    b.append(img);
    b.onclick = () => { $('#album-picker').hidden = true; onPick(id); };
    return b;
  }));
  $('#album-picker').hidden = false;
}
$('#album-picker-close').onclick = () => { $('#album-picker').hidden = true; };

const thumbs = new Map(); // spread index -> canvas, redrawn when shown
function strip() {
  const box = $('#album-strip'), n = album.spreads.length + 1; // cover + spreads
  while (box.children.length > n) box.lastChild.remove();
  for (let k = 0; k < n; k++) {
    const i = k - 1;
    let b = box.children[k];
    if (!b) {
      b = document.createElement('button');
      b.className = i < 0 ? 'cover-thumb' : 'spread-thumb';
      b.innerHTML = '<canvas></canvas><span></span>';
      b.onclick = () => goTo(i);
      box.append(b);
    }
    b.classList.toggle('on', i === cur);
    b.querySelector('span').textContent = i < 0 ? 'Cover' : i + 1;
    const sheet = sheetOf(album, i), cv = b.querySelector('canvas'), s = (i < 0 ? 75 : 150) / sheet.sp.W;
    const key = sheet.design ? JSON.stringify([album.size, designKey(sheet.design), ...designPhotoKeys(sheet.design)]) : JSON.stringify([album.size, sheet.pages.map(({ page: pg }) => [pg.tpl, pg.texts, pg.crops, ...pg.photos.map(id => { const r = lib.photos.get(id)?.recipe; return r ? recipeKey(id, r) : id; })])]);
    if (thumbs.get(i) === key) continue;
    thumbs.set(i, key);
    const off = new OffscreenCanvas(Math.round(sheet.sp.W * s), Math.round(sheet.sp.H * s));
    drawSheet(off.getContext('2d'), sheet, s, info(), safePreview).then(() => {
      if (thumbs.get(i) !== key) return;
      cv.width = off.width; cv.height = off.height;   // resizing clears, so only once the new picture is ready
      cv.getContext('2d').drawImage(off, 0, 0);
    }, console.error);
  }
  box.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

const designPhotoKeys = d => d.items.filter(i => i.kind === 'photo' && i.photo).map(i => { const r = lib.photos.get(i.photo)?.recipe; return r ? recipeKey(i.photo, r) : i.photo; });
function goTo(i) { cur = i; selText = null; adjust = null; D.reset(); draw(); }

function showInfo() {
  const n = lib.keptIds().length, sel = lib.selected.size;
  const [all, picked] = $('#album-source').children;
  all.textContent = `Semua (${n})`; picked.textContent = `Dipilih (${sel})`;
  picked.disabled = sel === 0;
  if (!sel && source === 'sel') source = 'all';
  all.classList.toggle('on', source === 'all'); picked.classList.toggle('on', source === 'sel');
  for (const b of $('#album-style').children) b.classList.toggle('on', b.dataset.v === style);
  $('#album-style-hint').textContent = { kemas: 'Kotak tersusun, satu gambar besar setiap babak.', collage: 'Saiz dan kedudukan bebas, condong sedikit, macam gambar atas meja.', template: 'Guna template awak (dari sketch atau contoh) dan template sedia ada.' }[style];
  $('#album-build').textContent = album ? 'Susun semula' : 'Susun auto';
  $('#album-info').textContent = album
    ? `${album.count} gambar dalam ${album.spreads.length} spread` + (album.dropped ? ` · ${album.dropped} gambar burst diketepikan` : '')
    : '';
}

const save = () => putAlbum(album);

// ---- build ----
let faceDetectionBroken = false;
async function analyse(id) {
  const p = await lib.ensureMeta(id);
  const bmp = await createImageBitmap(p.thumb);
  try {
    if (!p.recipe.faces && !p.faces && !faceDetectionBroken) {
      try {
        p.faces = await detectFaces(bmp);
        const full = await getPhoto(id); full.faces = p.faces; await putPhoto(full);
      } catch (e) { faceDetectionBroken = true; console.warn('face detection off:', e); }
    }
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    const img = g.getImageData(0, 0, c.width, c.height);
    const { aspect, faces: framed } = shape(p), faces = faceBoxes(framed);
    // Only photos with a camera time can be a burst: file dates of copied files are seconds apart for unrelated shots.
    return { id, time: photoTime(p), aspect, sharp: sharpness(img), sig: p.time != null ? signature(img) : null,
      faceArea: faces.reduce((a, f) => a + f.w * f.h, 0), faces: faces.length };
  } finally { bmp.close(); }
}

async function build() {
  const ids = source === 'sel' ? [...lib.selected] : lib.keptIds();
  if (!ids.length) return toast(lib.photos.size ? 'Tiada gambar: semua ditanda Dibuang di tab Pilih.' : 'Tiada gambar. Import gambar dulu di tab Gambar.');
  if (album && !confirm('Susunan sekarang (termasuk perubahan tangan) akan diganti. Teruskan?')) return;
  $('#album-build').disabled = true;
  try {
    const items = [];
    progress(0, ids.length, 'Analisa gambar');
    for (const id of ids) {
      try { items.push(await analyse(id)); } catch (e) { console.error(id, e); }
      progress(items.length, ids.length, 'Analisa gambar');
    }
    progress(1, 1);
    const top = Math.max(1e-9, ...items.map(i => i.sharp));
    for (const it of items) {
      it.score = it.sharp / top + (it.faces ? 0.5 + Math.min(1, it.faceArea * 8) : 0) + (it.aspect >= 1 ? 0.5 : 0);
    }
    const kept = collapseBursts(items);
    const moments = groupMoments(kept).map(m => m.map(({ id, aspect, score }) => ({ id, aspect, score })));
    const best = [...kept].sort((a, b) => (b.faces > 0) - (a.faces > 0) || b.score - a.score)[0];
    const meta = info(), A = size().w / size().h;
    const rich = moments.map(m => m.map(x => ({ ...x, faces: faceBoxes(meta.get(x.id)?.faces) })));
    const spreads = style === 'collage' ? collageSpreads(rich, A) : style === 'template' ? templateSpreads(rich, A) : buildAlbum(moments, pageAspect(size())).spreads;
    album = { id: 'current', size: size().id, spreads, cover: { photo: best?.id ?? null, texts: [] }, count: kept.length, dropped: items.length - kept.length,
      scores: Object.fromEntries(kept.map(k => [k.id, k.score])) };
    selText = null; adjust = null; D.reset();
    cur = 0; thumbs.clear();
    await save();
    await draw();
  } finally { $('#album-build').disabled = false; }
}

// ---- pointer: move text, pan an adjusted crop, or swap photos by dragging one onto another ----
let drag = null;
$('#album-stage').addEventListener('pointerdown', e => {
  if (D.active()) { D.pointerdown(e); return; }
  if (e.button !== 0 || e.target.closest('button')) return;
  const tb = e.target.closest('.text-box'), s = e.target.closest('.slot');
  if (tb) {
    e.preventDefault();
    const pi = +tb.dataset.page, ti = +tb.dataset.ti;
    if (selText?.page !== pi || selText?.ti !== ti) { selText = { page: pi, ti }; adjust = null; draw(); }
    drag = { kind: 'text', x: e.clientX, y: e.clientY, page: pi, ti };
    return;
  }
  if (!s) { if (selText || adjust) { selText = null; adjust = null; draw(); } return; }
  e.preventDefault();
  if (selText) { selText = null; toolPanels(); $('#album-stage .text-box.on')?.classList.remove('on'); }
  if (s.classList.contains('adjusting')) { drag = { kind: 'pan', x: e.clientX, y: e.clientY, slot: s }; return; }
  drag = { kind: 'swap', from: s, over: null };
  s.classList.add('dragging');
});
// current crop of an adjusted slot, and how to move it
function panCrop(slotEl, dxPx, dyPx, zoom = 1) {
  const page = adjustPage(), id = adjust.id, meta = info().get(id);
  if (!page || !meta) return;
  const el = $('#album-stage .slot.adjusting') ?? slotEl;   // overlays are rebuilt on every redraw: measure the live one
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const c = cropFor(meta, page, id, r.width / r.height);
  const old = page.crops?.[id] ?? { cx: c.x + c.w / 2, cy: c.y + c.h / 2, z: 1 };
  const z = Math.max(0.2, Math.min(4, old.z * zoom));
  const cx = old.cx - (dxPx / r.width) * c.w, cy = old.cy - (dyPx / r.height) * c.h;
  page.crops = { ...page.crops, [id]: { cx, cy, z } };
  const n = cropFor(meta, page, id, r.width / r.height);           // keep the stored centre inside the photo
  page.crops[id] = { cx: n.x + n.w / 2, cy: n.y + n.h / 2, z };
}
let panDraw = null;
const redrawSoon = () => { if (!panDraw) panDraw = requestAnimationFrame(() => { panDraw = null; draw(); }); };
addEventListener('pointermove', e => {
  if (D.pointermove(e)) return;
  if (!drag) return;
  if (drag.kind === 'text') {
    const t = textOf(drag);
    const sheet = sheetOf(album, cur), side = sheet.pages[drag.page].side, sp = sheet.sp;
    const stageW = $('#album-stage').getBoundingClientRect().width, k = stageW / sp.W;   // css px per print px
    const pw = (side === 'C' ? sp.trimW : sp.trimW / 2) * k, ph = sp.trimH * k;
    t.x = Math.max(0, Math.min(1, t.x + (e.clientX - drag.x) / pw));
    t.y = Math.max(0, Math.min(1, t.y + (e.clientY - drag.y) / ph));
    drag.x = e.clientX; drag.y = e.clientY;
    redrawSoon();
  } else if (drag.kind === 'pan') {
    panCrop(drag.slot, e.clientX - drag.x, e.clientY - drag.y);
    drag.x = e.clientX; drag.y = e.clientY;
    redrawSoon();
  } else {
    const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('#album-stage .slot');
    if (drag.over && drag.over !== t) drag.over.classList.remove('target');
    drag.over = t && t !== drag.from ? t : null;
    drag.over?.classList.add('target');
  }
});
addEventListener('pointerup', () => {
  if (D.pointerup()) return;
  if (!drag) return;
  const d = drag; drag = null;
  if (d.kind !== 'swap') { save(); draw(); return; }
  const { from, over } = d;
  from.classList.remove('dragging'); over?.classList.remove('target');
  if (!over) {
    adjust = { page: +from.dataset.page, id: from.dataset.id };
    selText = null; draw(); return;
  }
  if (cur < 0) return;
  adjust = null;
  const pages = album.spreads[cur].pages;
  const a = pages[from.dataset.page].photos, ai = +from.dataset.slot;
  const b = pages[over.dataset.page].photos, bi = +over.dataset.slot;
  [a[ai], b[bi]] = [b[bi], a[ai]];
  save(); draw();
});
$('#album-stage').addEventListener('dblclick', e => {
  if (D.active()) { D.dblclick(e); return; }
  const s = e.target.closest('.slot'); if (!s) return;
  adjust = { page: +s.dataset.page, id: s.dataset.id }; selText = null; draw();
});
$('#album-stage').addEventListener('wheel', e => {
  if (D.active()) { D.wheel(e); return; }
  const s = e.target.closest('.slot.adjusting'); if (!s || !adjust) return;
  e.preventDefault();
  panCrop(s, 0, 0, Math.pow(1.1, -e.deltaY / 100));
  save(); redrawSoon();
}, { passive: false });

// ---- export ----
async function exportAlbum() {
  if (!album) return;
  let dir = null;
  if (window.showDirectoryPicker) {
    try { dir = await window.showDirectoryPicker({ mode: 'readwrite', id: 'fotolab-album' }); }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const n = album.spreads.length, meta = Object.fromEntries(info()), errors = [];
  const withCover = !!(album.cover?.photo || album.cover?.texts?.length);
  const w = new Worker(new URL('./album-worker.js', import.meta.url), { type: 'module' });
  $('#album-export').disabled = true;
  progress(0, n, 'Export album');
  try {
    for (let i = withCover ? -1 : 0; i < n; i++) {
      const res = await new Promise(r => { w.onmessage = e => r(e.data); w.onerror = e => r({ error: e.message }); w.postMessage({ album, index: i, info: meta }); });
      const name = i < 0 ? 'album_cover.jpg' : `album_spread_${String(i + 1).padStart(2, '0')}.jpg`;
      if (res.error) errors.push(`${name}: ${res.error}`);
      else if (dir) {
        const ws = await (await dir.getFileHandle(name, { create: true })).createWritable();
        await ws.write(res.blob); await ws.close();
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(res.blob); a.download = name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
      }
      progress(Math.max(0, i + 1), n, 'Export album');
    }
  } finally { w.terminate(); progress(1, 1); $('#album-export').disabled = false; }
  if (errors.length) toast(`${errors.length} spread gagal: ${errors[0]}`, { error: true });
  toast(`${n - errors.length} spread${withCover ? ' + cover' : ''} siap export.`);
}

// ---- wiring ----
$('#album-build').onclick = build;
$('#album-export').onclick = exportAlbum;
$('#album-prev').onclick = () => goTo(cur - 1);
$('#album-next').onclick = () => goTo(cur + 1);
$('#album-style').onclick = e => { const b = e.target.closest('button'); if (b) { style = b.dataset.v; showInfo(); } };
$('#album-source').onclick = e => { const b = e.target.closest('button'); if (b && !b.disabled) { source = b.dataset.v; showInfo(); } };
$('#album-size').onchange = e => {
  sizeId = e.target.value;
  if (album) { album.size = sizeId; thumbs.clear(); save(); }
  draw();
};
addEventListener('resize', () => { if (!view.hidden) draw(); });
document.addEventListener('keydown', e => {
  if ($('#settings').open || view.hidden || !album || e.target.matches('input, textarea, select') || !$('#editor').hidden) return;
  if (D.keydown(e)) return;
  if (e.key === 'Escape' && (adjust || selText)) { adjust = null; selText = null; draw(); return; }
  if (e.key === 'ArrowLeft' && cur > -1) goTo(cur - 1);
  if (e.key === 'ArrowRight' && cur < album.spreads.length - 1) goTo(cur + 1);
});

const D = createDesign({ album: () => album, cur: () => cur, save: () => save(), draw: () => draw(), info, measure, openPicker });
await loadTemplates();
album = (await getAlbum()) ?? null;
if (album) {
  sizeId = album.size;
  album.cover ??= { photo: album.spreads[0]?.pages[0]?.photos[0] ?? null, texts: [] }; // albums made before covers existed
}

export function showAlbum() { draw(); }
