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
import { drawSpread, spreadSlots } from './album-render.js';
import { frameAspect, mapFaces } from './core/frame.js';

const view = $('#view-album');
view.innerHTML = `
  <aside class="side album-side">
    <div>
      <h2>Album</h2>
      <p class="dim">Gambar disusun ikut masa diambil. Setiap babak dibuka dengan satu gambar besar.</p>
    </div>
    <div class="field"><span class="label">Gambar</span>
      <div class="seg" id="album-source">
        <button data-v="all" class="on">Semua</button><button data-v="sel">Dipilih</button>
      </div></div>
    <label class="field"><span class="label">Saiz album</span>
      <select id="album-size">${SIZES.map(s => `<option value="${s.id}">${s.label}</option>`).join('')}</select></label>
    <button id="album-build" class="primary big">Susun auto</button>
    <p id="album-info" class="dim"></p>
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
        <span class="grow"></span>
        <span class="dim small">Seret gambar ke gambar lain untuk tukar tempat</span>
      </div>
      <div id="album-wrap" class="album-wrap">
        <div id="album-stage" class="album-stage"><canvas id="album-canvas"></canvas></div>
      </div>
      <div id="album-strip" class="album-strip"></div>
    </div>
  </main>`;

let album = null, cur = 0, source = 'all', sizeId = SIZES[0].id;
const size = () => sizeById(album?.size ?? sizeId);

// ---- photo info and preview images ----
// aspect and faces as the photo looks after its Komposisi (crop / expansion)
const shape = p => ({ aspect: frameAspect(p.aspect || 1.5, p.recipe.frame), faces: mapFaces(p.recipe.faces ?? p.faces ?? [], p.recipe.frame) });
const info = () => new Map([...lib.photos.values()].map(p => [p.id, shape(p)]));
const previews = new Map(); // key -> Promise<canvas>, oldest first
const MAX_PREVIEWS = 150;    // ~0.6 MB each
const recipeKey = (id, r) => `${id}|${r.presetId}|${r.amount}|${JSON.stringify(r.retouch)}|${r.fills?.length ?? 0}|${r.faces?.length ?? -1}`;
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
  $('#album-empty').hidden = !!album;
  $('#album-work').hidden = !album;
  $('#album-export').disabled = !album;
  $('#album-size').value = size().id;
  showInfo();
  if (!album) return;
  cur = Math.max(0, Math.min(cur, album.spreads.length - 1));
  $('#album-pos').textContent = `Spread ${cur + 1} / ${album.spreads.length}`;
  $('#album-prev').disabled = cur === 0;
  $('#album-next').disabled = cur === album.spreads.length - 1;

  const sp = spreadPx(size()), wrap = $('#album-wrap');
  const cssW = Math.max(200, Math.min(wrap.clientWidth, (wrap.clientHeight * sp.W) / sp.H));
  const scale = cssW / sp.W, dpr = devicePixelRatio || 1;
  stage.style.width = `${cssW}px`; stage.style.height = `${Math.round(sp.H * scale)}px`;
  overlays(sp, scale);
  strip(sp);
  const off = new OffscreenCanvas(Math.round(sp.W * scale * dpr), Math.round(sp.H * scale * dpr));
  await drawSpread(off.getContext('2d'), sp, scale * dpr, album.spreads[cur], info(), safePreview);
  if (token !== drawToken) return;
  cv.width = off.width; cv.height = off.height;   // resize only now: resizing clears the canvas
  cv.getContext('2d').drawImage(off, 0, 0);
  cv.dataset.drawn = '1';
}

function overlays(sp, scale) {
  const stage = $('#album-stage');
  stage.querySelectorAll('.page').forEach(e => e.remove());
  const spread = album.spreads[cur], spine = (sp.bleed + sp.trimW / 2) * scale;
  const slots = spreadSlots(sp, spread), aspect = pageAspect(size()), meta = info();
  spread.pages.forEach((page, pi) => {
    const side = pi ? 'R' : 'L', el = document.createElement('div');
    const left = pi ? spine : 0;
    el.className = `page page-${side}`; el.dataset.tpl = page.tpl;
    Object.assign(el.style, { left: `${left}px`, width: `${pi ? sp.W * scale - spine : spine}px` });
    for (const s of slots.filter(s => s.page === pi)) {
      const d = document.createElement('div');
      d.className = 'slot'; d.dataset.page = pi; d.dataset.slot = s.slot;
      d.dataset.name = lib.photos.get(s.id)?.name ?? '';
      d.title = d.dataset.name;
      Object.assign(d.style, { left: `${s.rect.x * scale - left}px`, top: `${s.rect.y * scale}px`, width: `${s.rect.w * scale}px`, height: `${s.rect.h * scale}px` });
      el.append(d);
    }
    const aspects = page.photos.map(id => meta.get(id)?.aspect ?? 1.5);
    if (nextTemplate(page, aspects, aspect) !== page.tpl) {
      const b = document.createElement('button');
      b.className = 'relayout'; b.textContent = 'Tukar layout';
      b.onclick = () => { page.tpl = nextTemplate(page, aspects, aspect); save(); draw(); };
      el.append(b);
    }
    stage.append(el);
  });
}

const thumbs = new Map(); // spread index -> canvas, redrawn when shown
function strip(sp) {
  const box = $('#album-strip');
  while (box.children.length > album.spreads.length) box.lastChild.remove();
  album.spreads.forEach((spread, i) => {
    let b = box.children[i];
    if (!b) {
      b = document.createElement('button');
      b.className = 'spread-thumb';
      b.innerHTML = '<canvas></canvas><span></span>';
      b.onclick = () => { cur = i; draw(); };
      box.append(b);
    }
    b.classList.toggle('on', i === cur);
    b.querySelector('span').textContent = i + 1;
    const cv = b.querySelector('canvas'), s = 150 / sp.W;
    const key = JSON.stringify([album.size, spread.pages.map(pg => [pg.tpl, ...pg.photos.map(id => { const r = lib.photos.get(id)?.recipe; return r ? recipeKey(id, r) : id; })])]);
    if (thumbs.get(i) === key) return;
    thumbs.set(i, key);
    const off = new OffscreenCanvas(150, Math.round(sp.H * s));
    drawSpread(off.getContext('2d'), sp, s, spread, info(), safePreview).then(() => {
      if (thumbs.get(i) !== key) return;
      cv.width = off.width; cv.height = off.height;   // resizing clears, so only once the new picture is ready
      cv.getContext('2d').drawImage(off, 0, 0);
    }, console.error);
  });
  box.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function showInfo() {
  const n = lib.keptIds().length, sel = lib.selected.size;
  const [all, picked] = $('#album-source').children;
  all.textContent = `Semua (${n})`; picked.textContent = `Dipilih (${sel})`;
  picked.disabled = sel === 0;
  if (!sel && source === 'sel') source = 'all';
  all.classList.toggle('on', source === 'all'); picked.classList.toggle('on', source === 'sel');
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
    album = { id: 'current', size: size().id, ...buildAlbum(moments, pageAspect(size())), count: kept.length, dropped: items.length - kept.length };
    cur = 0; thumbs.clear();
    await save();
    await draw();
  } finally { $('#album-build').disabled = false; }
}

// ---- swap by dragging one photo onto another ----
let drag = null;
$('#album-stage').addEventListener('pointerdown', e => {
  const s = e.target.closest('.slot'); if (!s || e.button !== 0) return;
  e.preventDefault();
  drag = { from: s, over: null };
  s.classList.add('dragging');
});
addEventListener('pointermove', e => {
  if (!drag) return;
  const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('#album-stage .slot');
  if (drag.over && drag.over !== t) drag.over.classList.remove('target');
  drag.over = t && t !== drag.from ? t : null;
  drag.over?.classList.add('target');
});
addEventListener('pointerup', () => {
  if (!drag) return;
  const { from, over } = drag; drag = null;
  from.classList.remove('dragging'); over?.classList.remove('target');
  if (!over) return;
  const pages = album.spreads[cur].pages;
  const a = pages[from.dataset.page].photos, ai = +from.dataset.slot;
  const b = pages[over.dataset.page].photos, bi = +over.dataset.slot;
  [a[ai], b[bi]] = [b[bi], a[ai]];
  save(); draw();
});

// ---- export ----
async function exportAlbum() {
  if (!album) return;
  let dir = null;
  if (window.showDirectoryPicker) {
    try { dir = await window.showDirectoryPicker({ mode: 'readwrite', id: 'fotolab-album' }); }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const n = album.spreads.length, meta = Object.fromEntries(info()), errors = [];
  const w = new Worker(new URL('./album-worker.js', import.meta.url), { type: 'module' });
  $('#album-export').disabled = true;
  progress(0, n, 'Export album');
  try {
    for (let i = 0; i < n; i++) {
      const res = await new Promise(r => { w.onmessage = e => r(e.data); w.onerror = e => r({ error: e.message }); w.postMessage({ album, index: i, info: meta }); });
      const name = `album_spread_${String(i + 1).padStart(2, '0')}.jpg`;
      if (res.error) errors.push(`${name}: ${res.error}`);
      else if (dir) {
        const ws = await (await dir.getFileHandle(name, { create: true })).createWritable();
        await ws.write(res.blob); await ws.close();
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(res.blob); a.download = name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
      }
      progress(i + 1, n, 'Export album');
    }
  } finally { w.terminate(); progress(1, 1); $('#album-export').disabled = false; }
  if (errors.length) toast(`${errors.length} spread gagal: ${errors[0]}`, { error: true });
  toast(`${n - errors.length} spread siap export.`);
}

// ---- wiring ----
$('#album-build').onclick = build;
$('#album-export').onclick = exportAlbum;
$('#album-prev').onclick = () => { cur--; draw(); };
$('#album-next').onclick = () => { cur++; draw(); };
$('#album-source').onclick = e => { const b = e.target.closest('button'); if (b && !b.disabled) { source = b.dataset.v; showInfo(); } };
$('#album-size').onchange = e => {
  sizeId = e.target.value;
  if (album) { album.size = sizeId; thumbs.clear(); save(); }
  draw();
};
addEventListener('resize', () => { if (!view.hidden) draw(); });
document.addEventListener('keydown', e => {
  if (view.hidden || !album || e.target.matches('input, textarea, select') || !$('#editor').hidden) return;
  if (e.key === 'ArrowLeft' && cur > 0) { cur--; draw(); }
  if (e.key === 'ArrowRight' && cur < album.spreads.length - 1) { cur++; draw(); }
});

album = (await getAlbum()) ?? null;
if (album) sizeId = album.size;

export function showAlbum() { draw(); }
