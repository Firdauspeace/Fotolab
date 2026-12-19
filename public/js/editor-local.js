import { wireLasso, paintLasso, lassoPath } from './lasso.js';
import { t as tr } from './i18n.js';
import { renderRecipe } from './render-browser.js';
import { effects, newEffect } from './core/effect-brush.js';
// Editor tabs "Buang" (spot removal) and "Mask" (selective edits). Both work on the whole photo (before crop), in
// coordinates 0..1 of the (turned) photo. Picture parts of a mask (subject, sky, background, people parts, brush) are
// kept as PNGs with the edit; linear, radial, colour and luminance ranges are worked out when drawing.
import { $, toast } from './ui.js';
import { findSpots } from './core/inpaint.js';
import { brushAt, flashBrush } from './brush-cursor.js';
import { PART_TYPES, SELECTION_TYPES, PEOPLE_PARTS, MASK_ADJUST, maskAlpha, isPicturePart, skyAlpha, refineBox, regionGrow } from './core/mask.js';
import { quickSelection, selectionBox } from './core/selection.js';
import { detectBoxes } from './detect.js';
import { personMask, peopleParts, magicMask } from './segment.js';

const ADJ_LABEL = { exposure: 'Exposure', contrast: 'Contrast', highlights: 'Highlights', shadows: 'Shadows', whites: 'Whites', blacks: 'Blacks', temp: 'Temp', tint: 'Tint', saturation: 'Saturation', clarity: 'Clarity' };
const MODE_LABEL = { add: 'Tambah', subtract: 'Tolak', intersect: 'Silang' };

export const healPanelHtml = `
<section class="ed-panel" id="panel-heal" hidden>
  <p class="small">Sapu atas benda yang nak dibuang: habuk, tompok, wayar, tisu, objek kecil. App bina semula kawasan tu dari tekstur sekeliling.</p>
  <button class="outline" id="heal-lasso" aria-pressed="false">Lasso</button>
  <label class="slider"><span>Saiz berus <output id="heal-size-out">4%</output></span><input id="heal-size" type="range" min="1" max="20" value="4"></label>
  <p class="dim small">Kekunci <kbd>[</kbd> <kbd>]</kbd> untuk kecil / besar.</p>
  <div class="step"><span class="st">Auto</span>
    <label class="slider"><span>Kepekaan <output id="heal-sens-out">50</output></span><input id="heal-sens" type="range" min="10" max="100" value="50"></label>
    <button id="heal-auto" class="primary">Cari habuk &amp; tompok auto</button>
    <p class="dim small">Untuk dinding, langit, latar dan baju. Muka tak disentuh: guna tab Kulit untuk jerawat.</p>
  </div>
  <p class="small" id="heal-count"></p>
  <div class="two"><button id="heal-undo" class="outline">Buang yang terakhir</button><button id="heal-clear" class="danger">Padam semua</button></div>
  <button id="heal-clear-auto" class="outline" hidden>Buang hasil auto sahaja</button>
</section>`;

export const maskPanelHtml = `
<section class="ed-panel" id="panel-mask" hidden>
  <div class="mask-brush" id="fx-tools">
    <span class="st">Berus kesan</span>
    <div class="two"><button id="fx-halation" class="outline">+ Halation</button><button id="fx-motion" class="outline">+ Motion Blur</button></div>
    <label class="check"><input type="checkbox" id="fx-reuse"> Guna mask dipilih</label>
    <div id="fx-controls" hidden>
      <label class="slider"><span>Preset</span><select id="fx-preset"></select></label>
      <label class="slider"><span>Kekuatan <output></output></span><input id="fx-strength" type="range" min="0" max="100"></label>
      <label class="slider"><span>Jarak kesan <output></output></span><input id="fx-reach" type="range" min="1" max="100"></label>
      <label class="row">Warna <input type="color" id="fx-color"></label>
      <div id="fx-direction">
        <label class="slider"><span>Kekuatan warna <output></output></span><input id="fx-tint" type="range" min="0" max="100"></label>
        <label class="slider"><span>Arah jejak <output></output></span><input id="fx-angle" type="range" min="-180" max="180"></label>
        <label class="check"><input type="checkbox" id="fx-follow"> Ikut arah sapuan terakhir</label>
      </div>
      <small class="dim" id="fx-hint"></small>
    </div>
  </div>
  <div class="mask-selection">
    <div class="seg" role="group" aria-label="Alat pemilihan">
      <button id="select-object" aria-pressed="false">Pilih Objek</button>
      <button id="quick-selection" aria-pressed="false">Pilihan Pantas</button>
    </div>
    <button class="outline" id="mask-lasso" aria-pressed="false">Lasso</button>
    <div id="selection-options" hidden>
      <div class="seg" role="group" aria-label="Mod pemilihan">
        <button id="selection-new" aria-pressed="false" title="Buat mask baharu daripada pilihan">Pilihan Baharu</button>
        <button id="selection-add" aria-pressed="true" title="Tambah pada mask aktif">+ Tambah</button>
        <button id="selection-subtract" aria-pressed="false" title="Tolak daripada mask aktif">− Tolak</button>
      </div>
      <label id="selection-size-row" class="slider" hidden><span>Saiz berus <output id="selection-size-out">6%</output></span><input id="selection-size" type="range" min="1" max="30" value="6"></label>
      <p id="selection-help" class="dim small"></p>
      <p id="selection-status" class="small" role="status"></p>
    </div>
  </div>
  <div class="mask-new"><select id="mask-type" aria-label="Jenis mask">${Object.entries(PART_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><button id="mask-add" class="primary">+ Mask baru</button></div>
  <ul id="mask-list" class="mask-list"></ul>
  <div id="mask-edit" hidden>
    <div class="mask-brush"><span class="st">Kemaskan dengan berus</span>
      <div class="seg"><button id="mb-add" title="Sapu untuk tambah kawasan">+ Tambah</button><button id="mb-sub" title="Sapu untuk buang kawasan">− Tolak</button><button id="mb-off" class="on" title="Berhenti guna berus">Tiada</button></div>
      <label class="slider"><span>Saiz berus <output>6</output></span><input id="mb-size" type="range" min="1" max="30" value="6"></label>
      <label class="slider"><span>Kelembutan tepi <output>40</output></span><input id="mb-soft" type="range" min="0" max="100" value="40"></label>
    </div>
    <h3>Bahagian mask</h3>
    <ul id="mask-parts" class="mask-parts"></ul>
    <div class="mask-ops"><select id="part-type" aria-label="Jenis bahagian">${Object.entries(PART_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <button data-mode="add" class="outline" title="Tambah kawasan">+ Tambah</button><button data-mode="subtract" class="outline" title="Buang kawasan">− Tolak</button><button data-mode="intersect" class="outline" title="Hanya kawasan yang bertindih">∩ Silang</button></div>
    <div id="part-props" class="part-props"></div>
    <div class="mask-flags"><label class="check"><input id="mask-invert" type="checkbox"> Terbalikkan</label><label class="check"><input id="mask-show" type="checkbox" checked> Tunjuk kawasan (merah)</label></div>
    <h3>Laras dalam mask</h3>
    ${MASK_ADJUST.map(k => `<label class="slider"><span>${ADJ_LABEL[k]} <output id="madj-${k}-out">0</output></span><input id="madj-${k}" data-k="${k}" type="range" min="${k === 'exposure' ? -4 : -100}" max="${k === 'exposure' ? 4 : 100}" step="${k === 'exposure' ? 0.05 : 1}" value="0"></label>`).join('')}
  </div>
  <p class="dim small">Contoh: Langit + Exposure −0.5 untuk langit lebih dramatik; Radial atas muka + Exposure +0.3 untuk cerahkan muka pengantin; Julat warna pada baju merah + Saturation.</p>
</section>`;

let S = null, ctx = null; // editor state; {draw, save}
const masks = () => (S.recipe.masks ??= []);
const curMask = () => (S.recipe.masks || []).find(m => m.id === S.maskSel) ?? null;
const curPart = () => curMask()?.parts[S.partSel] ?? null;
const uid = () => Math.random().toString(36).slice(2, 9);

// ---- overlay canvas over the photo, for both tabs ----
function overlay() {
  const cv = $('#ed-canvas'); if (!cv) return null;
  let ov = $('#ed-local');
  if (!ov) {
    ov = document.createElement('canvas'); ov.id = 'ed-local'; ov.className = 'overlay';
    cv.parentElement.append(ov);
    S.cancelLocal = wireLasso(ov, () => {
      if (S.before) return null;
      if (S.tab === 'heal' && S.healLasso) return 'heal';
      if (S.tab === 'mask' && S.selectionTool === 'lasso') return S.selectionMode || 'add';
    }, async (pts, mode) => {
      if (mode === 'heal') {
        (S.recipe.removes ??= []).push({ lasso: true, pts, r: 0 });
        return changed();
      }
      if (mode === 'subtract' && !curMask()?.parts.length) return selectionStatus('Pilih mask yang ada kawasan dahulu.');
      await finishSelection({ tool: 'lasso', mode, mask: curMask(), points: pts });
    });
    ov.onpointerdown = down; ov.onpointermove = move; ov.onpointerup = ov.onpointercancel = up;
    ov.onlostpointercapture = e => { if (S?.selectionDrag?.pointer === e.pointerId) cancelSelection(); };
    ov.onpointerleave = () => { S.lastPointer = null; cursor(null); };
  }
  ov.hidden = !['heal', 'mask'].includes(S?.tab);
  if (ov.width !== cv.width || ov.height !== cv.height) { ov.width = cv.width; ov.height = cv.height; }
  return ov;
}
const pt = (e, ov) => { const r = ov.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
const photoPixels = () => { const cv = $('#ed-canvas'); return cv.getContext('2d').getImageData(0, 0, cv.width, cv.height); };

// mask pictures decoded at the overlay size, cached per PNG
const picCache = new WeakMap();
async function pic(blob, w, h) {
  const key = `${w}x${h}`, m = picCache.get(blob) ?? new Map(); picCache.set(blob, m);
  if (!m.has(key)) {
    const b = await createImageBitmap(blob), c = new OffscreenCanvas(w, h), g = c.getContext('2d'); g.drawImage(b, 0, 0, w, h); b.close();
    const d = g.getImageData(0, 0, w, h).data, a = new Float32Array(w * h);
    for (let i = 0; i < a.length; i++) a[i] = (d[i * 4 + 3] / 255) * (d[i * 4] / 255);
    m.set(key, a);
  }
  return m.get(key);
}
const toPng = async (alpha, w, h) => {
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d'), img = g.createImageData(w, h);
  img.data.fill(255);
  for (let i = 0; i < alpha.length; i++) img.data[i * 4 + 3] = alpha[i] * 255;
  g.putImageData(img, 0, 0); return c.convertToBlob({ type: 'image/png' });
};

// ---- objects and people found in the photo (0..1 boxes), once per picture ----
const NAMES = { person: 'Orang', chair: 'Kerusi', 'dining table': 'Meja', cup: 'Cawan', bottle: 'Botol', cake: 'Kek', 'potted plant': 'Pokok', vase: 'Pasu', car: 'Kereta', couch: 'Sofa', tv: 'TV', clock: 'Jam', handbag: 'Beg tangan', umbrella: 'Payung', tie: 'Tali leher', 'wine glass': 'Gelas', bench: 'Bangku', book: 'Buku', bowl: 'Mangkuk', bed: 'Katil', backpack: 'Beg', 'cell phone': 'Telefon', laptop: 'Laptop', motorcycle: 'Motosikal', bicycle: 'Basikal', dog: 'Anjing', cat: 'Kucing', bird: 'Burung', horse: 'Kuda', teddy: 'Teddy', 'teddy bear': 'Teddy bear', fork: 'Garfu', knife: 'Pisau', spoon: 'Sudu' };
async function detectObjects() {
  const src = S.preview;
  if (S.objBoxes && S.objBoxesFor === src) return S.objBoxes;
  const found = await detectBoxes(src), n = {};
  const list = found.map(b => ({ person: b.person, label: b.label, x: b.x / src.width, y: b.y / src.height, w: b.w / src.width, h: b.h / src.height }))
    .sort((a, b) => (a.person === b.person ? a.x - b.x : a.person ? -1 : 1));
  for (const b of list) { const nm = NAMES[b.label] || b.label; n[nm] = (n[nm] || 0) + 1; b.name = `${nm} ${n[nm]}`; }
  S.objBoxes = list; S.objBoxesFor = src;
  return list;
}
const grow = (b, m = 0.08) => ({ x: b.x - b.w * m, y: b.y - b.h * m, w: b.w * (1 + 2 * m), h: b.h * (1 + 2 * m) });
const inside = (b, p) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
const overlap = (a, b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0; };
// person cut-out (segmentation) kept inside a box, at the overlay size
async function personIn(box, W, H) {
  const m = await personMask(S.preview, 1600), c = new OffscreenCanvas(W, H), g = c.getContext('2d');
  if (box) { g.beginPath(); g.rect(box.x * W, box.y * H, box.w * W, box.h * H); g.clip(); }
  g.drawImage(m, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data, a = new Float32Array(W * H);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255;
  return a;
}
// any thing (not only people), from a click or a brush stroke, at the overlay size
async function magicAlpha(roi, W, H, clip, source = S.preview) {
  const m = await magicMask(source, roi, 1024), c = new OffscreenCanvas(m.w, m.h), g = c.getContext('2d'), img = g.createImageData(m.w, m.h);
  for (let i = 0; i < m.a.length; i++) { img.data.set([255, 255, 255], i * 4); img.data[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, (m.a[i] - 0.3) / 0.4)) * 255); }
  g.putImageData(img, 0, 0);
  const o = new OffscreenCanvas(W, H), og = o.getContext('2d');
  if (clip) { og.beginPath(); og.rect(clip.x * W, clip.y * H, clip.w * W, clip.h * H); og.clip(); }
  og.imageSmoothingQuality = 'high'; og.drawImage(c, 0, 0, W, H);
  const d = og.getImageData(0, 0, W, H).data, a = new Float32Array(W * H);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255;
  return a;
}
const some = a => { let n = 0; for (let i = 0; i < a.length; i += 7) if (a[i] > 0.5) n++; return n > a.length / 7 * 0.0008; };
// soft, smooth edge (no jagged steps): blur the cut-out a little
async function softPng(alpha, W, H) {
  const raw = await toPng(alpha, W, H), b = await createImageBitmap(raw), c = new OffscreenCanvas(W, H), g = c.getContext('2d');
  g.filter = `blur(${Math.max(1, Math.round(W / 700))}px)`; g.drawImage(b, 0, 0); b.close();
  return c.convertToBlob({ type: 'image/png' });
}
// the alpha of one thing: a person is cut out, other objects are found inside their box by colour
async function thingAlpha(box, W, H) {
  if (box.person) return personIn(grow(box, 0.06), W, H);
  return refineBox(photoPixels(), box);
}
async function pickAt(part, p) {
  const status = $('#part-status'); if (status) status.textContent = 'Sedang cari objek…';
  try {
    const W = $('#ed-canvas').width, H = $('#ed-canvas').height, list = await detectObjects();
    const hit = list.filter(b => inside(b, p)).sort((a, b) => a.w * a.h - b.w * b.h)[0];
    let a = null;
    if (hit?.person) { a = await thingAlpha(hit, W, H); part.label = hit.name; }
    else {
      a = await magicAlpha({ keypoint: { x: p.x, y: p.y } }, W, H).catch(e => { console.warn('magic', e); return null; });
      if (a && some(a)) part.label = hit ? hit.name : 'Objek';
      else if (hit) { a = await thingAlpha(hit, W, H); part.label = hit.name; }
      else { a = regionGrow(photoPixels(), p.x, p.y, part.tol ?? 30); part.label = 'Kawasan'; }
    }
    part.box = hit ? { x: hit.x, y: hit.y, w: hit.w, h: hit.h, person: hit.person } : null; part.at = [p.x, p.y];
    part.png = await softPng(a, W, H);
  } catch (e) { toast('Gagal cari objek: ' + e.message, { error: true }); }
  if (status) status.textContent = '';
  props(); await changed();
}
// a box dragged by hand: a person inside it is cut out, anything else is found by colour
async function boxPicked(part) {
  const W = $('#ed-canvas').width, H = $('#ed-canvas').height, box = part.box;
  if (!box || box.w < 0.01 || box.h < 0.01) return;
  const status = $('#part-status'); if (status) status.textContent = 'Sedang cari bentuk objek…';
  try {
    const person = (await detectObjects()).find(b => b.person && overlap(b, box) > 0.6);
    let a = person ? await personIn(box, W, H) : null;
    if (!a) {
      const lasso = [{ x: box.x, y: box.y }, { x: box.x + box.w, y: box.y }, { x: box.x + box.w, y: box.y + box.h }, { x: box.x, y: box.y + box.h }];
      a = await magicAlpha({ lasso }, W, H, box).catch(() => null);
      if (!a || !some(a)) a = refineBox(photoPixels(), box);
    }
    part.png = await softPng(a, W, H);
    part.label = person ? person.name : 'Objek dalam kotak';
  } catch (e) { toast('Gagal: ' + e.message, { error: true }); }
  if (status) status.textContent = '';
  props();
}

// brushed roughly over a thing: the model finds its whole shape
async function scribbled(part) {
  const pts = (S.scribble || []).filter((p, i, a) => !i || Math.hypot(p.x - a[i - 1].x, p.y - a[i - 1].y) > 0.004); S.scribble = null;
  if (!part || !pts.length) return;
  const W = $('#ed-canvas').width, H = $('#ed-canvas').height, status = $('#part-status');
  if (status) status.textContent = 'Sedang cari bentuk objek…';
  try {
    let a = await magicAlpha(pts.length > 1 ? { scribble: pts.slice(0, 200) } : { keypoint: pts[0] }, W, H);
    if (!some(a)) a = regionGrow(photoPixels(), pts[0].x, pts[0].y, 30);
    part.png = await softPng(a, W, H); part.label = 'Objek disapu';
  } catch (e) { toast('Gagal cari objek: ' + e.message, { error: true }); }
  if (status) status.textContent = '';
}

// ---- Object Selection and Quick Selection ----
function press(id, active) {
  const b = $(id);
  b.classList.toggle('on', active);
  b.setAttribute('aria-pressed', String(active));
}
function selectionUi() {
  const tool = S.selectionTool;
  press('#mask-lasso', tool === 'lasso');
  press('#select-object', tool === 'selectObject');
  press('#quick-selection', tool === 'quickSelection');
  for (const mode of ['new', 'add', 'subtract']) press('#selection-' + mode, mode === (S.selectionMode ?? 'add'));
  $('#selection-options').hidden = !tool;
  $('#selection-size-row').hidden = tool !== 'quickSelection';
  $('#selection-help').textContent = tool === 'lasso' ? 'Lukis keliling kawasan dan lepaskan untuk tutup bentuk.' : tool === 'selectObject'
    ? 'Klik objek atau seret kotak mengelilinginya.'
    : 'Sapu bahagian yang mahu dipilih. Berus mengikut tepi. Guna [ dan ] untuk ubah saiz.';
}
function selectionStatus(message) {
  $('#selection-status').textContent = message;
}
function setSelectionTool(tool) {
  if (tool === (S.selectionTool ?? null)) return;
  cancelSelection();
  S.selectionTool = tool;
  if (tool) setMaskBrush(null);
  selectionUi();
  cursor(null);
  redrawLocal();
}
function setSelectionSize(size) {
  S.selectionSize = Math.max(1, Math.min(30, size));
  $('#selection-size').value = S.selectionSize;
  $('#selection-size-out').textContent = S.selectionSize + '%';
}
export function cancelSelection() {
  if (!S?.selectionDrag && !S?.selectionJob) return false;
  S.selectionDrag = S.selectionJob = null;
  selectionGuide();
  selectionStatus('');
  return true;
}
function selectionGuide() {
  const ov = $('#ed-local'), d = S.selectionDrag;
  let guide = $('#ed-selection-guide');
  if (!d) { if (guide) guide.hidden = true; return; }
  if (!guide) {
    guide = document.createElement('canvas');
    guide.id = 'ed-selection-guide';
    guide.className = 'overlay';
    guide.setAttribute('aria-hidden', 'true');
    ov.after(guide);
  }
  const w = ov.width, h = ov.height;
  if (guide.width !== w || guide.height !== h) { guide.width = w; guide.height = h; }
  guide.hidden = false;
  const g = guide.getContext('2d');
  g.clearRect(0, 0, w, h);
  if (d.tool === 'selectObject') {
    const box = selectionBox(d.start, d.end);
    g.setLineDash([6, 4]);
    g.lineWidth = 2;
    g.strokeStyle = '#fff';
    g.strokeRect(box.x * w, box.y * h, box.w * w, box.h * h);
    return;
  }
  g.setLineDash([]);
  g.strokeStyle = g.fillStyle = d.mode === 'subtract' ? '#fbbf2488' : '#60a5faaa';
  g.lineWidth = d.size / 100 * w;
  g.lineJoin = g.lineCap = 'round';
  g.beginPath();
  if (d.points.length === 1) {
    g.arc(d.start.x * w, d.start.y * h, g.lineWidth / 2, 0, Math.PI * 2);
    g.fill();
  } else {
    for (const p of d.points) g.lineTo(p.x * w, p.y * h);
    g.stroke();
  }
}
async function finishSelection(d, end) {
  const state = S, source = S.preview, recipe = S.recipe;
  const job = S.selectionJob = {};
  const active = () => S === state && !state.closed && state.tab === 'mask' && !state.before
    && job === state.selectionJob && recipe === state.recipe && source === state.preview && d.mask === curMask();
  selectionStatus('Sedang membina pilihan…');
  // Let the status paint before the local CPU work begins.
  await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve)));
  try {
    if (!active()) return;
    const object = d.tool === 'selectObject';
    const scale = Math.min(1, (d.tool === 'quickSelection' ? 768 : 1600) / Math.max(source.width, source.height));
    const w = Math.max(1, Math.round(source.width * scale)), h = Math.max(1, Math.round(source.height * scale));
    const pixels = () => {
      const g = new OffscreenCanvas(w, h).getContext('2d');
      g.drawImage(source, 0, 0, w, h);
      return g.getImageData(0, 0, w, h);
    };
    let alpha, fallback = false;
    let png;
    if (d.tool === 'lasso') {
      const canvas = new OffscreenCanvas(w, h);
      paintLasso(canvas, d.points);
      png = await canvas.convertToBlob();
    } else if (object) {
      const point = { x: Math.max(0, Math.min(1, d.start.x)), y: Math.max(0, Math.min(1, d.start.y)) };
      const box = selectionBox(point, end);
      const useBox = box.w * $('#ed-local').clientWidth >= 6 && box.h * $('#ed-local').clientHeight >= 6;
      const { x, y, w: bw, h: bh } = box;
      const roi = useBox ? { lasso: [{ x, y }, { x: x + bw, y }, { x: x + bw, y: y + bh }, { x, y: y + bh }] } : { keypoint: point };
      alpha = await magicAlpha(roi, w, h, useBox ? box : null, source).catch(() => null);
      if (!active()) return;
      if (!alpha?.some(v => v >= 0.5)) {
        fallback = true;
        alpha = useBox ? refineBox(pixels(), box) : regionGrow(pixels(), point.x, point.y);
      }
    } else {
      alpha = quickSelection(pixels(), [...d.points, end], d.size * w / 200);
    }
    if (!png && !alpha.some(v => v >= 0.5)) {
      selectionStatus('Tiada kawasan dipilih. Cuba klik, kotak atau sapuan lain.');
      return;
    }
    png ??= await (object && !fallback ? toPng(alpha, w, h) : softPng(alpha, w, h));
    if (!active()) return;
    let mask = d.mode === 'new' ? null : d.mask;
    if (!mask) {
      mask = { id: uid(), name: `${SELECTION_TYPES[d.tool]} ${masks().length + 1}`, parts: [], adjust: {} };
      masks().push(mask);
    }
    mask.parts.push({ ...newPart(d.tool, d.mode === 'subtract' ? 'subtract' : 'add'), png });
    S.maskSel = mask.id;
    S.partSel = mask.parts.length - 1;
    S.maskShow = !mask.effect;
    S.brush = null;
    if (d.mode === 'new') S.selectionMode = 'add';
    if (fallback) selectionStatus('Pilihan anggaran berdasarkan warna. Gunakan berus untuk kemaskan.');
    else selectionStatus('Pilihan dikemas kini.');
    selectionUi();
    ui();
    await Promise.all([ctx.save(), ctx.draw()]);
  } catch {
    if (active()) selectionStatus('Pilihan gagal. Cuba sekali lagi.');
  } finally {
    if (state.selectionJob === job) state.selectionJob = null;
  }
}

let overlayDraw = 0;
export async function redrawLocal() {
  const ticket = ++overlayDraw;
  if (!S) return;
  const ov = overlay(); if (!ov || ov.hidden) return;
  const g = ov.getContext('2d'), W = ov.width, H = ov.height;
  g.clearRect(0, 0, W, H);
  if (S.tab === 'heal') {
    g.lineWidth = 1.5; g.setLineDash([4, 3]);
    for (const r of [...(S.recipe.removes || []), ...(S.stroke ? [S.stroke] : [])]) {
      if (r.lasso) {
        lassoPath(g, r.pts);
        g.strokeStyle = '#fff';
        g.lineWidth = 1.5;
        g.stroke();
        continue;
      }
      const live = r === S.stroke, rad = Math.max(2, r.r * W);
      g.strokeStyle = live ? '#ff5a5a' : r.auto ? '#93c5fdaa' : '#ffffffaa'; g.fillStyle = '#ff3c3c66';
      g.lineWidth = live ? rad * 2 : 1.5; g.lineCap = g.lineJoin = 'round';
      if (live) { g.setLineDash([]); g.strokeStyle = '#ff3c3c88'; g.beginPath(); r.pts.forEach(([x, y], i) => (i ? g.lineTo(x * W, y * H) : g.moveTo(x * W, y * H))); if (r.pts.length === 1) g.lineTo(r.pts[0][0] * W + 0.1, r.pts[0][1] * H); g.stroke(); g.setLineDash([4, 3]); g.lineWidth = 1.5; continue; }
      const xs = r.pts.map(p => p[0] * W), ys = r.pts.map(p => p[1] * H);
      g.beginPath(); g.ellipse((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, (Math.max(...xs) - Math.min(...xs)) / 2 + rad, (Math.max(...ys) - Math.min(...ys)) / 2 + rad, 0, 0, Math.PI * 2); g.stroke();
    }
    g.setLineDash([]);
    for (const s of S.recipe.heals || []) {
      g.lineWidth = 2; g.strokeStyle = '#fff'; g.beginPath(); g.arc(s.x * W, s.y * H, s.r * W, 0, Math.PI * 2); g.stroke();
      g.setLineDash([4, 3]); g.strokeStyle = '#93c5fd'; g.beginPath(); g.arc(s.sx * W, s.sy * H, s.r * W, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(s.x * W, s.y * H); g.lineTo(s.sx * W, s.sy * H); g.stroke(); g.setLineDash([]);
    }
    return;
  }
  const m = curMask(); if (!m) return;
  if (S.maskShow !== false && m.parts.length) {
    const img = photoPixels(), pics = await Promise.all(m.parts.map(p => (isPicturePart(p.type) && p.png ? pic(p.png, W, H) : null)));
    if (ticket !== overlayDraw || S.closed || S.tab !== 'mask' || m !== curMask()) return;
    if (S.brush?.part === curPart() && S.brush.canvas) { const i = m.parts.indexOf(S.brush.part); pics[i] = brushAlpha(W, H); }
    const a = maskAlpha({ ...m, amount: 1 }, img, pics), out = g.createImageData(W, H);
    for (let i = 0; i < a.length; i++) { out.data[i * 4] = 255; out.data[i * 4 + 1] = 40; out.data[i * 4 + 2] = 40; out.data[i * 4 + 3] = Math.round(a[i] * 130); }
    g.putImageData(out, 0, 0);
  }
  if (S.selectionTool) return;
  const p = curPart(); if (!p) return;
  if (p.type === 'object' && S.objBoxes) { // what can be clicked
    g.font = '600 12px sans-serif'; g.setLineDash([5, 4]); g.lineWidth = 1.5;
    for (const b of S.objBoxes) {
      const on = p.box && Math.abs(p.box.x - b.x) < 1e-6 && Math.abs(p.box.y - b.y) < 1e-6;
      g.strokeStyle = on ? '#60a5fa' : '#ffffffaa'; g.strokeRect(b.x * W, b.y * H, b.w * W, b.h * H);
      const t = tr(b.name), tw = g.measureText(t).width; g.fillStyle = on ? '#2563eb' : '#000a'; g.fillRect(b.x * W, b.y * H, tw + 10, 18); g.fillStyle = '#fff'; g.fillText(t, b.x * W + 5, b.y * H + 13);
    }
    g.setLineDash([]);
  }
  if (S.scribble?.length) { g.strokeStyle = '#60a5fa'; g.lineWidth = 4; g.lineCap = g.lineJoin = 'round'; g.beginPath(); S.scribble.forEach((q, i) => (i ? g.lineTo(q.x * W, q.y * H) : g.moveTo(q.x * W, q.y * H))); g.stroke(); }
  if (p.type === 'objbox' && p.box) { g.setLineDash([6, 4]); g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(p.box.x * W, p.box.y * H, p.box.w * W, p.box.h * H); g.setLineDash([]); }
  g.strokeStyle = '#fff'; g.lineWidth = 2; g.fillStyle = '#2563eb';
  if (p.type === 'linear') {
    g.beginPath(); g.moveTo(p.x0 * W, p.y0 * H); g.lineTo(p.x1 * W, p.y1 * H); g.stroke();
    for (const [x, y] of [[p.x0, p.y0], [p.x1, p.y1]]) { g.beginPath(); g.arc(x * W, y * H, 6, 0, Math.PI * 2); g.fill(); g.stroke(); }
  }
  if (p.type === 'radial') { g.beginPath(); g.ellipse(p.cx * W, p.cy * H, p.rx * W, p.ry * H, 0, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(p.cx * W, p.cy * H, 6, 0, Math.PI * 2); g.fill(); }
}

// ---- pointer ----
let drag = null;
function down(e) {
  const ov = $('#ed-local'), p = pt(e, ov);
  if (S.tab === 'mask' && S.selectionTool) {
    if (!e.isPrimary || e.button !== 0 || S.before || S.selectionJob) return;
    const mode = S.selectionMode ?? 'add', mask = curMask();
    if (mode === 'subtract' && !mask?.parts.length) {
      selectionStatus('Pilih mask yang ada kawasan dahulu.');
      return;
    }
    ov.setPointerCapture(e.pointerId);
    S.selectionDrag = { pointer: e.pointerId, tool: S.selectionTool, mode, mask, start: p, end: p, points: [p], size: S.selectionSize ?? 6 };
    selectionStatus('');
    selectionGuide();
    return;
  }
  if (S.tab === 'heal') { ov.setPointerCapture(e.pointerId); S.stroke = { pts: [[p.x, p.y]], r: (S.healSize ?? 4) / 200 }; drag = { type: 'remove' }; redrawLocal(); return; }
  if (S.maskBrush && curMask()) quickBrushPart();
  const part = curPart(); if (!part) return toast('Tambah mask dulu (+ Mask baru).');
  ov.setPointerCapture(e.pointerId);
  if (part.type === 'linear') { drag = { type: 'linear', start: p }; Object.assign(part, { x0: p.x, y0: p.y, x1: p.x, y1: p.y + 0.001 }); }
  else if (part.type === 'radial') { drag = { type: 'radial', start: p }; Object.assign(part, { cx: p.x, cy: p.y, rx: 0.01, ry: 0.01 }); }
  else if (part.type === 'color') { const img = photoPixels(), q = (Math.round(p.y * (img.height - 1)) * img.width + Math.round(p.x * (img.width - 1))) * 4; Object.assign(part, { r: img.data[q], g: img.data[q + 1], b: img.data[q + 2] }); props(); changed(); }
  else if (part.type === 'brush') { drag = { type: 'brush', start: p, last: p }; paint(p, null); }
  else if (part.type === 'object') { pickAt(part, p); return; }
  else if (part.type === 'objbox') { drag = { type: 'objbox', start: p }; part.box = { x: p.x, y: p.y, w: 0, h: 0 }; }
  else if (part.type === 'objscribble') { drag = { type: 'scribble' }; S.scribble = [p]; }
  redrawLocal();
}
function move(e) {
  S.lastPointer = e; cursor(e);
  const smart = S.selectionDrag;
  if (smart?.pointer === e.pointerId) {
    smart.end = pt(e, $('#ed-local'));
    if (smart.tool === 'quickSelection') smart.points.push(smart.end);
    selectionGuide();
    return;
  }
  if (!drag) return;
  const p = pt(e, $('#ed-local'));
  if (drag.type === 'remove') { const l = S.stroke.pts.at(-1); if (Math.hypot(p.x - l[0], p.y - l[1]) > S.stroke.r / 3) { S.stroke.pts.push([p.x, p.y]); redrawLocal(); } return; }
  const part = curPart(); if (!part) return;
  if (drag.type === 'linear') Object.assign(part, { x1: p.x, y1: p.y });
  if (drag.type === 'radial') Object.assign(part, { rx: Math.max(0.01, Math.abs(p.x - part.cx)), ry: Math.max(0.01, Math.abs(p.y - part.cy)) });
  if (drag.type === 'brush') {
    const m = curMask();
    if (m.effect?.follow && part.mode !== 'subtract') {
      const canvas = $('#ed-local');
      const dx = (p.x-drag.start.x)*canvas.width, dy = (p.y-drag.start.y)*canvas.height;
      if (Math.hypot(dx, dy) > 3) {
        m.effect = { ...m.effect, angle: Math.round(Math.atan2(dy, dx)*180/Math.PI) };
        showFxValue('angle', m.effect.angle);
      }
    }
    paint(p, drag.last); drag.last = p;
  }
  if (drag.type === 'scribble') { S.scribble.push(p); }
  if (drag.type === 'objbox') { const s = drag.start, c = v => Math.max(0, Math.min(1, v)); part.box = { x: c(Math.min(s.x, p.x)), y: c(Math.min(s.y, p.y)), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) }; }
  if (drag.type !== 'brush' || !curMask()?.effect || S.maskShow) redrawLocal();
}
async function up(e) {
  const smart = S.selectionDrag;
  if (smart?.pointer === e.pointerId) {
    S.selectionDrag = null;
    selectionGuide();
    if (e.type === 'pointerup') await finishSelection(smart, pt(e, $('#ed-local')));
    return;
  }
  if (!drag) return;
  const d = drag; drag = null;
  if (d.type === 'remove') { const r = { ...S.stroke, pts: S.stroke.pts.map(q => q.map(v => Math.round(v * 1e5) / 1e5)) }; S.stroke = null; (S.recipe.removes ??= []).push(r); return changed(); }
  if (d.type === 'brush') await saveBrush();
  if (d.type === 'objbox') await boxPicked(curPart());
  if (d.type === 'scribble') await scribbled(curPart());
  changed();
}

// Render at most one small, current preview at a time. Only the final PNG is
// persisted, so an entire stroke remains a single undo step.
function previewEffect(stroke) {
  stroke.dirty = true;
  if (stroke.busy) return;
  stroke.busy = true;
  const owner = S, mask = curMask(), brush = S.brush;
  const current = () => S === owner && !owner.closed && S.tab === 'mask' && !S.before &&
    drag === stroke && curMask() === mask && S.brush === brush && !S.maskShow;
  requestAnimationFrame(async () => {
    if (!current()) return;
    stroke.dirty = false;
    try {
      const parts = mask.parts.map(p => p === brush.part ? { ...p, png: brush.canvas } : p);
      const masks = S.recipe.masks.map(m => m === mask ? { ...m, parts } : m);
      const preview = await renderRecipe(S.preview, { ...S.recipe, masks, frame: null, expand: null, rotate: 0, layers: null }, 640);
      if (!current()) return;
      const ov = $('#ed-local');
      ov.getContext('2d').drawImage(preview, 0, 0, ov.width, ov.height);
    } catch (error) {
      console.warn(error);
    } finally {
      stroke.busy = false;
      if (current() && stroke.dirty) previewEffect(stroke);
    }
  });
}

function showFxValue(key, value) {
  const slider = $('#fx-' + key);
  slider.value = value;
  slider.previousElementSibling.querySelector('output').textContent = value + (key === 'angle' ? '°' : '%');
}

function effectUi(mask) {
  const fx = mask?.effect, reuse = $('#fx-reuse');
  reuse.disabled = !mask?.parts.length;
  if (reuse.disabled) reuse.checked = false;
  $('#fx-controls').hidden = !fx;
  if (!fx) return;
  const preset = $('#fx-preset');
  if (preset.dataset.kind !== fx.kind) {
    preset.dataset.kind = fx.kind;
    preset.replaceChildren(...effects[fx.kind].map((p, i) => new Option((i+1) + ' · ' + p.name, i)));
  }
  preset.value = fx.preset;
  $('#fx-color').value = fx.color;
  $('#fx-direction').hidden = fx.kind !== 'motion';
  $('#fx-follow').checked = !!fx.follow;
  for (const key of ['strength','reach','angle','tint']) showFxValue(key, fx[key]);
  $('#fx-hint').textContent = fx.kind === 'motion'
    ? 'Sapu pada subjek untuk bina jejak. Laras arah dengan peluncur.'
    : 'Sapu pada kawasan cerah untuk tambah cahaya di tepi.';
}

function wireEffects() {
  let previewTimer;
  for (const kind of Object.keys(effects)) $('#fx-' + kind).onclick = () => {
    const reuse = $('#fx-reuse').checked && curMask();
    const m = reuse || { id: uid(), parts: [], adjust: {} };
    if (!reuse) masks().push(m);
    $('#fx-reuse').checked = false;
    m.effect = newEffect(kind);
    m.hidden = false;
    m.name = (kind === 'motion' ? 'Motion Blur ' : 'Halation ') + (masks().indexOf(m)+1);
    S.maskSel = m.id; S.partSel = m.parts.length-1; S.brush = null;
    S.maskShow = false;
    setMaskBrush('add');
    changed();
  };
  $('#fx-preset').onchange = e => {
    const m = curMask();
    const next = newEffect(m.effect.kind, +e.target.value);
    m.effect = { ...next, strength: m.effect.strength };
    changed();
  };
  for (const key of ['strength','reach','angle','tint','color','follow']) {
    const el = $('#fx-' + key);
    el.oninput = () => {
      const m = curMask();
      if (!m?.effect) return;
      const value = key === 'color' ? el.value : key === 'follow' ? el.checked : +el.value;
      m.effect = { ...m.effect, [key]: value };
      if (key === 'angle') { m.effect.follow = false; $('#fx-follow').checked = false; }
      if (typeof value === 'number') showFxValue(key, value);
      clearTimeout(previewTimer);
      previewTimer = setTimeout(() => { if (S && !S.closed && curMask() === m) ctx.draw(); }, 85);
    };
    el.onchange = () => {
      clearTimeout(previewTimer);
      ctx.save();
      ctx.draw();
    };
  }
}

// ---- brush: painted at the preview size, kept as a PNG ----
function brushCanvas(part) {
  const cv = $('#ed-canvas');
  if (S.brush?.part === part) return S.brush.canvas;
  const c = new OffscreenCanvas(cv.width, cv.height);
  S.brush = { part, canvas: c };
  if (part.png) createImageBitmap(part.png).then(b => { c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close(); redrawLocal(); });
  return c;
}
function brushAlpha(W, H) {
  const c = S.brush.canvas, g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data, a = new Float32Array(W * H);
  if (c.width === W && c.height === H) for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255;
  return a;
}
function paint(p, last) {
  const part = curPart(), c = brushCanvas(part), g = c.getContext('2d'), size = (S.brushSize ?? 6) / 100 * c.width;
  g.globalCompositeOperation = S.brushErase ? 'destination-out' : 'source-over';
  g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = size; g.lineCap = g.lineJoin = 'round';
  g.filter = `blur(${Math.round(size * ((S.brushSoft ?? 40) / 100) * 0.3)}px)`;
  if (last) { g.beginPath(); g.moveTo(last.x * c.width, last.y * c.height); g.lineTo(p.x * c.width, p.y * c.height); g.stroke(); }
  else { g.beginPath(); g.arc(p.x * c.width, p.y * c.height, size / 2, 0, Math.PI * 2); g.fill(); }
  g.filter = 'none';
  if (curMask()?.effect && !S.maskShow) previewEffect(drag);
}
async function saveBrush() { const part = S.brush?.part; if (part) part.png = await S.brush.canvas.convertToBlob({ type: 'image/png' }); }

// Berus + / −: one brush part per direction on this mask, painted into
function quickBrushPart() {
  const m = curMask(), mode = m.parts.length ? S.maskBrush : 'add';
  let i = m.parts.findLastIndex(p => p.type === 'brush' && p.quick && (p.mode || 'add') === mode);
  // A fresh part after undo or a mode change avoids asynchronous PNG restore
  // overwriting the new stroke, and keeps add/subtract operations in order.
  if (m.effect && (i !== m.parts.length-1 || S.brush?.part !== m.parts[i])) i = -1;
  if (i < 0) { m.parts.push({ id: uid(), type: 'brush', mode, quick: true }); i = m.parts.length - 1; S.brush = null; }
  if (S.partSel !== i) { S.partSel = i; S.brush = null; }
  S.brushErase = false;
}
function setMaskBrush(mode) {
  if (mode && S.selectionTool) setSelectionTool(null);
  S.maskBrush = mode;
  for (const [id, v] of [['mb-add', 'add'], ['mb-sub', 'subtract'], ['mb-off', null]]) $('#' + id)?.classList.toggle('on', v === mode);
}

// ---- AI / automatic picture parts ----
async function makePicture(part) {
  const src = S.preview, W = $('#ed-canvas').width, H = $('#ed-canvas').height;
  const status = $('#part-status'); if (status) status.textContent = 'Sedang mengesan…';
  try {
    if (part.type === 'subject' || part.type === 'background') {
      const m = await personMask(src, 1600), c = new OffscreenCanvas(W, H), g = c.getContext('2d');
      g.drawImage(m, 0, 0, W, H);
      const d = g.getImageData(0, 0, W, H).data;
      let a = new Float32Array(W * H);
      for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255;
      if (!some(a)) { // no people: the main thing in the photo (biggest object found, else the middle)
        const things = (await detectObjects().catch(() => [])).filter(b => !b.person).sort((x, y) => y.w * y.h - x.w * x.h);
        const t = things[0];
        if (t) a = await magicAlpha({ lasso: [{ x: t.x, y: t.y }, { x: t.x + t.w, y: t.y }, { x: t.x + t.w, y: t.y + t.h }, { x: t.x, y: t.y + t.h }] }, W, H, grow(t, 0.05)).catch(() => a);
        if (!some(a)) toast('Subjek tak dijumpai. Guna Objek (klik), Sapu objek, Kotak objek atau Berus.');
        else part.label = t.name || 'Objek';
      }
      part.png = await softPng(part.type === 'background' ? a.map(v => 1 - v) : a, W, H);
    } else if (part.type === 'sky') {
      const a = skyAlpha(photoPixels());
      if (!a.some(v => v > 0)) toast('Tiada langit dijumpai di bahagian atas gambar.');
      part.png = await toPng(a, W, H);
    } else if (part.type === 'people') {
      const which = part.part || 'all', who = part.who != null ? (await detectObjects()).filter(b => b.person)[part.who] : null, only = who && grow(who, 0.08);
      if (['eyes', 'brows', 'lips'].includes(which)) {
        const faces = S.recipe.faces || [], c = new OffscreenCanvas(W, H), g = c.getContext('2d'), idx = { eyes: [0, 1], brows: [2, 3], lips: [4] }[which];
        g.fillStyle = '#fff'; g.filter = 'blur(1px)';
        for (const f of faces) for (const k of idx) {
          if (only && f.box && !inside(only, { x: f.box.x + f.box.w / 2, y: f.box.y + f.box.h / 2 })) continue; const poly = f.exclude[k]; if (!poly) continue; g.beginPath(); poly.forEach(([x, y], i) => (i ? g.lineTo(x * W, y * H) : g.moveTo(x * W, y * H))); g.closePath(); g.fill(); }
        if (!faces.length) toast('Tiada muka dikesan.');
        part.png = await c.convertToBlob({ type: 'image/png' });
      } else {
        const r = await peopleParts(src, 1024), a = r[which] ?? r.all, c = new OffscreenCanvas(r.w, r.h), g = c.getContext('2d'), img = g.createImageData(r.w, r.h);
        for (let i = 0; i < a.length; i++) { img.data.set([255, 255, 255], i * 4); img.data[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, (a[i] - 0.3) / 0.4)) * 255); }
        g.putImageData(img, 0, 0);
        const out = new OffscreenCanvas(W, H), og = out.getContext('2d');
        if (only) { og.beginPath(); og.rect(only.x * W, only.y * H, only.w * W, only.h * H); og.clip(); } // just this person
        og.drawImage(c, 0, 0, W, H);
        part.png = await out.convertToBlob({ type: 'image/png' });
      }
    }
  } catch (e) { toast('Gagal mengesan: ' + e.message, { error: true }); }
  if (status) status.textContent = '';
}
function newPart(type, mode) {
  const p = { id: uid(), type, mode };
  if (type === 'linear') Object.assign(p, { x0: 0.5, y0: 1, x1: 0.5, y1: 0.6 });
  if (type === 'radial') Object.assign(p, { cx: 0.5, cy: 0.4, rx: 0.15, ry: 0.2, feather: 0.5 });
  if (type === 'color') Object.assign(p, { r: 200, g: 40, b: 40, range: 50 });
  if (type === 'luminance') Object.assign(p, { min: 60, max: 100, soft: 10 });
  if (type === 'people') p.part = 'all';
  return p;
}
async function addPart(type, mode) {
  const m = curMask(); if (!m) return;
  setSelectionTool(null);
  setMaskBrush(null);
  const p = newPart(type, m.parts.length ? mode : 'add');
  m.parts.push(p); S.partSel = m.parts.length - 1; S.brush = null;
  ui();
  if (type === 'object') detectObjects().then(() => { props(); redrawLocal(); }).catch(e => toast('Gagal kesan objek: ' + e.message, { error: true }));
  else if (isPicturePart(type) && !['brush', 'objbox'].includes(type)) await makePicture(p);
  changed();
}

// ---- brush circle that follows the pointer (Buang, and mask brushes) ----
function brushRadiusPx() {
  const ov = $('#ed-local'); if (!ov) return 0;
  const w = ov.getBoundingClientRect().width;
  if (S.tab === 'heal') return ((S.healSize ?? 4) / 200) * w;
  if (S.tab === 'mask' && S.selectionTool) return S.selectionTool === 'quickSelection' ? ((S.selectionSize ?? 6) / 200) * w : 0;
  const p = curPart();
  if (S.tab === 'mask' && (p?.type === 'brush' || S.maskBrush)) return ((S.brushSize ?? 6) / 200) * w;
  return 0;
}
function cursor(e) {
  const ov = $('#ed-local'); if (!ov) return;
  const r = e ? brushRadiusPx() : 0;
  ov.classList.toggle('brushing', !!r);
  const subtract = S.selectionTool ? S.selectionMode === 'subtract' : S.maskBrush === 'subtract' || (!S.maskBrush && S.brushErase);
  brushAt(e, r, S.tab === 'mask' && subtract);
}
function brushSize(dir) {
  if (!S) return;
  if (S.tab === 'heal') { S.healSize = Math.max(1, Math.min(20, (S.healSize ?? 4) + dir)); $('#heal-size').value = S.healSize; $('#heal-size-out').textContent = S.healSize + '%'; }
  else if (S.tab === 'mask' && S.selectionTool === 'quickSelection') setSelectionSize((S.selectionSize ?? 6) + dir);
  else if (S.tab === 'mask') { S.brushSize = Math.max(1, Math.min(30, (S.brushSize ?? 6) + dir)); const r = $('#mb-size'); if (r) { r.value = S.brushSize; r.previousElementSibling.querySelector('output').textContent = S.brushSize; } props(); }
  if (S.lastPointer) cursor(S.lastPointer); else flashBrush(brushRadiusPx());
}

// ---- spots ----

// ---- panel ----
function props() {
  const box = $('#part-props'), p = curPart(); if (!box) return;
  if (!p) { box.innerHTML = ''; return; }
  const sl = (k, label, min, max, v) => `<label class="slider"><span>${label} <output>${v}</output></span><input data-p="${k}" type="range" min="${min}" max="${max}" value="${v}"></label>`;
  let h = `<p class="dim small" id="part-status"></p>`;
  if (p.type === 'brush') h += `${sl('_size', 'Saiz berus', 1, 30, S.brushSize ?? 6)}${sl('_soft', 'Kelembutan tepi', 0, 100, S.brushSoft ?? 40)}<label class="check"><input id="brush-erase" type="checkbox" ${S.brushErase ? 'checked' : ''}> Pemadam</label><p class="dim small">Sapu atas gambar.</p>`;
  if (p.type === 'linear') h += '<p class="dim small">Seret atas gambar: dari tempat kesan penuh ke tempat kesan hilang.</p>';
  if (p.type === 'radial') h += `${sl('feather', 'Kelembutan tepi', 0, 100, Math.round((p.feather ?? 0.5) * 100))}<p class="dim small">Seret dari tengah kawasan ke tepinya (contoh muka pengantin).</p>`;
  if (p.type === 'color') h += `<p class="small">Warna: <span class="swatch" style="background:rgb(${p.r},${p.g},${p.b})"></span> Klik pada gambar untuk pilih warna.</p>${sl('range', 'Julat', 0, 100, p.range ?? 50)}`;
  if (p.type === 'luminance') h += `${sl('min', 'Paling gelap', 0, 100, p.min ?? 60)}${sl('max', 'Paling cerah', 0, 100, p.max ?? 100)}${sl('soft', 'Kelembutan', 0, 50, p.soft ?? 10)}`;
  if (p.type === 'people') h += `<label class="field"><span class="label">Bahagian</span><select id="people-part">${Object.entries(PEOPLE_PARTS).map(([k, v]) => `<option value="${k}" ${p.part === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`;
  if (p.type === 'people') {
    const ppl = (S.objBoxes || []).filter(b => b.person);
    h += `<label class="field"><span class="label">Siapa</span><select id="people-who"><option value="">Semua orang</option>${ppl.map((b, i) => `<option value="${i}" ${p.who === i ? 'selected' : ''}>${b.name}</option>`).join('')}</select></label>`;
    if (!S.objBoxes) detectObjects().then(() => { if (curPart() === p) props(); }).catch(() => {});
  }
  if (p.type === 'object') {
    const list = S.objBoxes;
    h += `<p class="small">${p.label ? `Dipilih: <b>${p.label}</b>` : 'Belum pilih.'}</p><p class="dim small">Klik objek atau orang dalam gambar (kotak putus-putus). Klik di luar kotak pilih kawasan warna yang sama. Untuk tambah objek lain, tekan + Tambah dengan jenis Objek.</p>`;
    h += list ? (list.length ? `<div class="obj-list">${list.map((b, i) => `<button data-obj="${i}" class="outline${p.label === b.name ? ' on' : ''}">${b.name}</button>`).join('')}</div>` : '<p class="dim small">Tiada objek dikesan. Klik terus pada gambar atau guna Kotak objek.</p>') : '<p class="dim small">Sedang kesan objek…</p>';
    h += sl('tol', 'Julat kawasan (klik di luar kotak)', 5, 80, p.tol ?? 30);
  }
  if (p.type === 'objbox') h += `<p class="dim small">Seret kotak keliling objek atau orang. App cari bentuknya dalam kotak tu. Kemaskan dengan bahagian Berus (+ Tambah / − Tolak).</p>`;
  if (['subject', 'sky', 'background'].includes(p.type)) h += `<button id="part-redo" class="outline">Kesan semula</button>`;
  box.innerHTML = h;
  box.querySelectorAll('input[data-p]').forEach(inp => {
    inp.oninput = () => {
      const k = inp.dataset.p, v = +inp.value; inp.previousElementSibling.querySelector('output').textContent = v;
      if (k === '_size') { S.brushSize = v; const ov = $('#ed-local'); if (ov) flashBrush((v / 200) * ov.getBoundingClientRect().width, S.brushErase); } else if (k === '_soft') S.brushSoft = v; else if (k === 'feather') p.feather = v / 100; else p[k] = v;
      if (!k.startsWith('_')) changedSoon();
    };
  });
  const er = box.querySelector('#brush-erase'); if (er) er.onchange = () => { S.brushErase = er.checked; };
  const pp = box.querySelector('#people-part'); if (pp) pp.onchange = async () => { p.part = pp.value; await makePicture(p); changed(); };
  const pw = box.querySelector('#people-who'); if (pw) pw.onchange = async () => { p.who = pw.value === '' ? undefined : +pw.value; await makePicture(p); changed(); };
  box.querySelectorAll('[data-obj]').forEach(b => (b.onclick = () => { const o = S.objBoxes[+b.dataset.obj]; pickAt(p, { x: o.x + o.w / 2, y: o.y + o.h / 2 }); }));
  const rd = box.querySelector('#part-redo'); if (rd) rd.onclick = async () => { await makePicture(p); changed(); };
}
function ui() {
  if (!S || !$('#panel-mask')) return;
  const rm = S.recipe.removes || [], auto = rm.filter(r => r.auto).length, old = S.recipe.heals?.length || 0;
  $('#heal-count').textContent = `${rm.length} kawasan dibuang${auto ? ` (${auto} auto)` : ''}${old ? ` · ${old} tompok cara lama` : ''}.`;
  $('#heal-clear-auto').hidden = !auto;
  const list = $('#mask-list'), m = curMask();
  effectUi(m);
  list.replaceChildren(...(S.recipe.masks || []).map((x, i) => {
    const li = document.createElement('li'); li.className = (x.id === S.maskSel ? 'on ' : '') + (x.hidden ? 'off' : '');
    li.innerHTML = `<button class="eye" title="Tunjuk / sorok">${x.hidden ? '○' : '●'}</button><span class="nm"></span><button class="del" title="Padam mask">✕</button>`;
    li.querySelector('.nm').textContent = x.name || `Mask ${i + 1}`;
    li.onclick = e => {
      if (e.target.closest('.eye')) { x.hidden = !x.hidden || undefined; changed(); return; }
      if (e.target.closest('.del')) { cancelSelection(); S.recipe.masks = masks().filter(y => y !== x); if (S.maskSel === x.id) S.maskSel = null; changed(); ui(); return; }
      cancelSelection();
      S.maskSel = x.id; S.partSel = x.parts.length - 1; S.brush = null;
      S.maskShow = !x.effect;
      setMaskBrush(x.effect ? 'add' : null);
      ui(); redrawLocal();
    };
    return li;
  }));
  $('#mask-edit').hidden = !m;
  if (!m) return;
  $('#mask-parts').replaceChildren(...m.parts.map((p, i) => {
    const li = document.createElement('li'); li.className = i === S.partSel ? 'on' : '';
    li.innerHTML = `<span class="mode ${p.mode || 'add'}">${i ? MODE_LABEL[p.mode || 'add'] : 'Mula'}</span><span class="nm"></span><button class="del" title="Buang bahagian">✕</button>`;
    li.querySelector('.nm').textContent = (SELECTION_TYPES[p.type] ?? PART_TYPES[p.type]) + (p.type === 'people' ? ` · ${PEOPLE_PARTS[p.part || 'all']}${p.who != null ? ` · ${(S.objBoxes || []).filter(b => b.person)[p.who]?.name || 'Orang ' + (p.who + 1)}` : ''}` : '') + (p.label && ['object', 'objbox', 'objscribble', 'subject'].includes(p.type) ? ` · ${p.label}` : '');
    li.onclick = e => {
      if (e.target.closest('.del')) { cancelSelection(); m.parts.splice(i, 1); S.partSel = Math.min(S.partSel, m.parts.length - 1); S.brush = null; changed(); ui(); return; }
      setSelectionTool(null);
      S.partSel = i; S.brush = null; setMaskBrush(null); ui(); redrawLocal();
    };
    return li;
  }));
  $('#mask-invert').checked = !!m.invert;
  $('#mask-show').checked = S.maskShow !== false;
  for (const k of MASK_ADJUST) { const v = m.adjust?.[k] || 0; $(`#madj-${k}`).value = v; $(`#madj-${k}-out`).textContent = v; }
  props();
}

let soon = null;
const changedSoon = () => { clearTimeout(soon); soon = setTimeout(changed, 120); };
async function changed() { if (!S) return; ui(); await ctx.draw(); await ctx.save(); }

const onBrushSize = e => brushSize(e.detail);
export function syncLocal(state) { S = state ?? S; if (S) ui(); }
export function wireLocal(state, { draw, save }) {
  S = state; ctx = { draw, save };
  wireEffects();
  $('#heal-lasso').onclick = () => {
    S.healLasso = !S.healLasso;
    press('#heal-lasso', S.healLasso);
    cursor(null);
  };
  $('#mask-lasso').onclick = () => setSelectionTool(S.selectionTool === 'lasso' ? null : 'lasso');
  $('#select-object').onclick = () => setSelectionTool(S.selectionTool === 'selectObject' ? null : 'selectObject');
  $('#quick-selection').onclick = () => setSelectionTool(S.selectionTool === 'quickSelection' ? null : 'quickSelection');
  for (const mode of ['new', 'add', 'subtract']) $('#selection-' + mode).onclick = () => {
    cancelSelection();
    S.selectionMode = mode;
    selectionUi();
  };
  $('#selection-size').oninput = e => { setSelectionSize(+e.target.value); flashBrush(brushRadiusPx(), S.selectionMode === 'subtract'); };
  $('#heal-size').oninput = e => { S.healSize = +e.target.value; $('#heal-size-out').textContent = `${e.target.value}%`; flashBrush(brushRadiusPx()); };
  $('#heal-sens').oninput = e => { $('#heal-sens-out').textContent = e.target.value; };
  $('#heal-undo').onclick = () => { if (S.recipe.removes?.length) S.recipe.removes.pop(); else S.recipe.heals?.pop(); changed(); };
  $('#heal-clear').onclick = () => { if ((S.recipe.removes?.length || S.recipe.heals?.length) && confirm('Padam semua yang dibuang? (boleh Undo)')) { S.recipe.removes = []; S.recipe.heals = []; changed(); } };
  $('#heal-clear-auto').onclick = () => { S.recipe.removes = (S.recipe.removes || []).filter(r => !r.auto); changed(); };
  $('#heal-auto').onclick = async () => {
    const btn = $('#heal-auto'); btn.disabled = true; btn.textContent = 'Sedang cari…';
    try {
      await new Promise(r => setTimeout(r, 30));
      const skip = (S.recipe.faces || []).filter(f => f.box).map(f => ({ x: f.box.x - f.box.w * 0.3, y: f.box.y - f.box.h * 0.4, w: f.box.w * 1.6, h: f.box.h * 1.8 }));
      const old = (S.recipe.removes || []).filter(r => r.auto);
      const found = findSpots(photoPixels(), { sensitivity: +$('#heal-sens').value, skip })
        .filter(p => !old.some(r => Math.hypot(r.pts[0][0] - p.x, r.pts[0][1] - p.y) < r.r * 2));
      if (!found.length) toast('Tiada habuk atau tompok kecil dijumpai. Naikkan Kepekaan, atau sapu sendiri.');
      else { (S.recipe.removes ??= []).push(...found.map(p => ({ pts: [[p.x, p.y]], r: p.r, auto: true }))); toast(`${found.length} tompok dibuang (biru putus-putus). Boleh Undo.`); await changed(); }
    } finally { btn.disabled = false; btn.textContent = 'Cari habuk & tompok auto'; }
  };
  document.removeEventListener('brush-size', onBrushSize); document.addEventListener('brush-size', onBrushSize);
  $('#mask-add').onclick = async () => {
    const type = $('#mask-type').value, m = { id: uid(), name: `${PART_TYPES[type]} ${masks().length + 1}`, parts: [], adjust: {} };
    masks().push(m); S.maskSel = m.id; S.maskShow = true; await addPart(type, 'add');
  };
  $('#panel-mask .mask-ops').onclick = e => { const b = e.target.closest('[data-mode]'); if (b) addPart($('#part-type').value, b.dataset.mode); };
  $('#mb-add').onclick = () => setMaskBrush('add');
  $('#mb-sub').onclick = () => setMaskBrush('subtract');
  $('#mb-off').onclick = () => setMaskBrush(null);
  $('#mb-size').oninput = e => { S.brushSize = +e.target.value; e.target.previousElementSibling.querySelector('output').textContent = e.target.value; const ov = $('#ed-local'); if (ov) flashBrush((S.brushSize / 200) * ov.getBoundingClientRect().width, S.maskBrush === 'subtract'); };
  $('#mb-soft').oninput = e => { S.brushSoft = +e.target.value; e.target.previousElementSibling.querySelector('output').textContent = e.target.value; };
  $('#mask-invert').onchange = e => { const m = curMask(); if (m) { m.invert = e.target.checked || undefined; changed(); } };
  $('#mask-show').onchange = e => { S.maskShow = e.target.checked; redrawLocal(); };
  for (const k of MASK_ADJUST) $(`#madj-${k}`).oninput = e => {
    const m = curMask(); if (!m) return;
    m.adjust = { ...(m.adjust || {}), [k]: +e.target.value }; $(`#madj-${k}-out`).textContent = e.target.value; changedSoon();
  };
  ui();
}
