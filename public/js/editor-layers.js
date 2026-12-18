// Editor tab "Layer": photos, PNGs and text over (or under) the edited photo, with masks and "Buang latar".
import { resizeCorner, rotation, snapCenter } from './core/transform.js';
import { rembg } from './rembg.js';
import { category } from './core/rembg.js';
import { wireLasso, paintLasso } from './lasso.js';
import { detectedCut, guidedCut } from './matte.js';
import { renderBase } from './render-browser.js';
import { compositeLayers, boxOf, bitmapOf } from './layers-render.js';
import { withBase, BLENDS, newLayer, newText, addLayer, moveLayer, tidy, toLocal, coverScale, copyToPhoto } from './core/layers.js';
import { injectFontPreviews, fontPickerHtml, wireFontCats } from './font-load.js';
import { cloudMask } from './cloud-mask.js';
import { personMask, magicMask } from './segment.js';
import { detectBoxes } from './detect.js';
import { brushAt, hideBrush, flashBrush } from './brush-cursor.js';
import { photos, selected, keptIds, setRecipe } from './library.js';
import { $, toast } from './ui.js';

export const layerPanelHtml = () => `
<section class="ed-panel" id="panel-layer" hidden>
  <div class="two"><button id="ly-cursor" class="outline">➤ Pilih & alih</button><button id="ly-copy" class="outline">Salin layer</button></div>
  <label class="row"><input id="ly-snap" type="checkbox" checked> Lekat ke tengah</label>
  <small class="dim">Tarik bucu untuk ubah saiz. Tarik ↻ untuk putar.</small>
  <ul class="layer-list" id="ly-list"></ul>
  <div id="ly-edits"></div>
  <div class="two"><button id="ly-add-img" class="outline">+ Gambar / PNG</button><button id="ly-add-text" class="outline">+ Teks</button></div>
  <input type="file" id="ly-file" multiple accept="image/png,image/jpeg,image/webp" hidden>
  <div id="ly-props" class="ly-props" hidden>
    <div class="ly-order"><button id="ly-up" class="outline" title="Naik satu">↑ Naik</button><button id="ly-down" class="outline" title="Turun satu">↓ Turun</button><button id="ly-del" class="danger">Buang</button></div>
    <label class="slider"><span>Opacity <output id="ly-opacity-out"></output></span><input id="ly-opacity" type="range" min="0" max="100"></label>
    <label class="slider"><span>Blend</span><select id="ly-blend">${BLENDS.map(b => `<option value="${b.id}">${b.label}</option>`).join('')}</select></label>
    <div id="ly-xform">
      <label class="slider"><span>Saiz <output id="ly-scale-out"></output></span><input id="ly-scale" type="range" min="2" max="600"></label>
      <label class="slider"><span>Putar <output id="ly-rotate-out"></output></span><input id="ly-rotate" type="range" min="-180" max="180"></label>
      <button id="ly-cover" class="outline">Penuhkan kanvas</button>
    </div>
    <div id="ly-text-box" class="step">
      <textarea id="ly-text" rows="2"></textarea>
      ${fontPickerHtml('ly-font-cat', 'ly-font')}
      <div class="ly-colors" id="ly-color"><button data-c="#ffffff">Putih</button><button data-c="#000000">Hitam</button><input type="color" id="ly-color-pick" aria-label="Warna lain"></div>
    </div>
    <div id="ly-mask-box" class="step">
      <span class="st">Mask</span>
      <label class="slider"><span>Model buang latar</span><select id="ly-model"><option value="subject">Subjek auto (orang, objek, kek, produk)</option><option value="fast">rembg Fast</option><option value="pro">rembg Pro</option><option value="local">Orang sahaja</option></select></label>
      <button id="ly-auto" class="primary">Buang latar</button>
      <button id="ly-find" class="outline">Kesan orang, haiwan & objek</button>
      <div id="ly-targets" aria-live="polite"></div>
      <button id="ly-png" class="outline">Simpan PNG lutsinar</button>
      <div class="seg" id="ly-mode"><button data-m="move" class="on">Alih</button><button data-m="pick" title="Klik benda yang nak dikekalkan; klik lagi untuk tambah">Klik subjek</button><button data-m="hide">Berus sorok</button><button data-m="show">Berus tunjuk</button><button data-m="lasso">Lasso</button><button data-m="cut">Lasso −</button></div>
      <label class="row">Berus <input id="ly-brush" type="range" min="5" max="250" value="60"><output id="ly-brush-out">60</output></label>
      <button id="ly-mask-reset" class="outline">Buang mask</button>
    </div>
    <button id="ly-all" class="outline">Guna di semua gambar</button>
  </div>
  <p class="dim small">Klik layer atas gambar untuk pilih, seret untuk alih, scroll untuk besar / kecil. Untuk tukar latar: tambah gambar latar, tekan ↓ sampai di bawah <b>Gambar asal</b>, pilih Gambar asal, kemudian <b>Buang latar</b>.</p>
</section>`;

let E = null; // {st(), draw(), save()}
const st = () => E.st();
const L = () => st().recipe.layers ?? [];
const sel = () => L().find(l => l.id === st().layerSel) ?? null;
const name = l => l.kind === 'base' ? 'Gambar asal' : l.kind === 'text' ? `Teks: ${String(l.text).split('\n')[0] || '…'}` : (l.name || 'Gambar');
const measure = new OffscreenCanvas(1, 1).getContext('2d');
const toBlob = c => c.convertToBlob({ type: 'image/png' });

// Base render (photo without layers) is cached: moving a layer only redraws the layers.
const baseKey = r => JSON.stringify({ ...r, layers: undefined }, (k, v) => (v instanceof Blob ? `b${v.size}` : v));
async function base() {
  const s = st(), key = baseKey(s.recipe);
  if (s.lbKey !== key) { s.lb = await renderBase(s.preview, s.recipe, 0); s.lbKey = key; }
  return s.lb;
}

export async function layerView() {
  const s = st(), b = await base();
  if (!L().length) return b;
  const out = await compositeLayers(b, L(), s.lmask, true);
  const l = sel();
  const box = l && await boxOf(measure, l, b.width, b.height);
  s.transform = { layer: l, box, W: b.width, H: b.height };
  return out;
}

// Keep handles in screen pixels and separate from image data, histogram and export.
export function syncTransform(before) {
  const s = st(), t = s.transform, overlay = $('#ly-transform'), frame = $('#ly-frame');
  overlay.hidden = before || s.tab !== 'layer' || !t?.box || t.layer !== sel() ||
    t.layer.visible === false || (s.lmode && s.lmode !== 'move') ||
    $('#panel-layer').classList.contains('background-only');
  if (overlay.hidden) return;
  const { box: b, W, H } = t;
  Object.assign(frame.style, {
    left: (b.cx-b.w/2)*100/W+'%', top: (b.cy-b.h/2)*100/H+'%',
    width: b.w*100/W+'%', height: b.h*100/H+'%', transform: 'rotate('+b.rad+'rad)'
  });
  const x = b.cx + Math.sin(b.rad)*b.h/2, y = b.cy - Math.cos(b.rad)*b.h/2;
  const margin = 34 * W / overlay.clientWidth;
  frame.classList.toggle('inside', Math.min(x, W-x, y, H-y) < margin);
  for (const handle of frame.children) {
    const corner = handle.dataset.handle;
    if (corner === 'rotate') continue;
    const direction = (corner === 'nw' || corner === 'se' ? 1 : 3) + Math.round(b.rad*4/Math.PI);
    handle.style.cursor = ['ew-resize','nwse-resize','ns-resize','nesw-resize'][(direction+8)%4];
  }
}

// Pixel edits belong to the original. Open their tool or remove a single edit.
function editRows(recipe) {
  const rows = [];
  for (const [key, tab, title] of [['masks','mask','Mask'], ['fills','fill','AI Fill'],
      ['removes','heal','Buang objek'], ['heals','heal','Heal']]) {
    (recipe[key] || []).forEach((item, index) => {
      const row = document.createElement('div');
      const open = document.createElement('button'), remove = document.createElement('button');
      open.textContent = item.name || title + ' ' + (index + 1);
      open.onclick = () => {
        $('#tab-' + tab).click();
        if (key === 'masks') $('#mask-list').children[index]?.click();
      };
      remove.textContent = '×';
      remove.title = 'Buang';
      remove.onclick = () => E.useRecipe({ ...recipe, [key]: recipe[key].filter(x => x !== item) });
      row.append(open, remove);
      rows.push(row);
    });
  }
  $('#ly-edits').replaceChildren(...rows);
}

export function layerUi() {
  const s = st(), list = $('#ly-list'); if (!list) return;
  if (s.tab === 'layer' && !sel()) {
    s.recipe.layers = withBase(L());
    s.layerSel = 'base';
  }
  if (s.tab === 'layer') editRows(s.recipe);
  const results = $('#ly-targets');
  if (results.source && !L().includes(results.source)) {
    results.replaceChildren();
    results.source = null;
  }
  const moving = !s.lmode || s.lmode === 'move';
  $('#ly-cursor').setAttribute('aria-pressed', String(moving));
  $('#ed-canvas').classList.toggle('move-layer', moving);
  $('#ly-copy').disabled = !sel();
  list.replaceChildren(...[...L()].reverse().map(l => {
    const li = document.createElement('li');
    li.className = 'layer-row' + (l.id === s.layerSel ? ' on' : '');
    li.dataset.id = l.id;
    const eye = document.createElement('button');
    eye.className = 'ghost icon eye'; eye.textContent = l.visible === false ? '○' : '●'; eye.title = l.visible === false ? 'Tunjuk' : 'Sorok';
    eye.dataset.eye = l.id;
    const span = document.createElement('span'); span.textContent = name(l);
    const meta = document.createElement('span'); meta.className = 'dim small';
    meta.textContent = [l.mask ? 'mask' : '', (l.opacity ?? 1) < 1 ? `${Math.round(l.opacity * 100)}%` : '', l.blend && l.blend !== 'normal' ? BLENDS.find(b => b.id === l.blend)?.label : ''].filter(Boolean).join(' · ');
    li.append(eye, span, meta);
    if (l.kind === 'image') {
      const thumb = document.createElement('canvas');
      thumb.width = 40; thumb.height = 32;
      li.insertBefore(thumb, meta);
      bitmapOf(l.blob).then(img => {
        const k = Math.min(40 / img.width, 32 / img.height);
        thumb.getContext('2d').drawImage(img, (40-img.width*k)/2, (32-img.height*k)/2, img.width*k, img.height*k);
      });
    }
    return li;
  }));
  if (!L().length) {
    const li = document.createElement('li'); li.className = 'dim small'; li.textContent = 'Belum ada layer. Tambah gambar, PNG atau teks.';
    list.append(li);
  }
  const active = list.querySelector('.on');
  if (active) {
    const row = active.getBoundingClientRect(), bounds = list.getBoundingClientRect();
    if (row.top < bounds.top) list.scrollTop += row.top - bounds.top;
    else if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom;
  }
  const l = sel();
  $('#ly-props').hidden = !l;
  if (!l) return;
  const isBase = l.kind === 'base';
  $('#ly-del').hidden = isBase; $('#ly-all').hidden = isBase;
  $('#ly-xform').hidden = false;
  $('#ly-cover').hidden = l.kind !== 'image';
  $('#ly-text-box').hidden = l.kind !== 'text';
  $('#ly-mask-box').hidden = l.kind === 'text';
  $('#ly-mask-reset').disabled = !l.mask;
  const i = L().indexOf(l);
  $('#ly-up').disabled = i === L().length - 1; $('#ly-down').disabled = i === 0;
  $('#ly-opacity').value = Math.round((l.opacity ?? 1) * 100); $('#ly-opacity-out').textContent = `${$('#ly-opacity').value}%`;
  $('#ly-blend').value = l.blend || 'normal';
  {
    const sc = l.kind === 'text' ? l.size * 500 : (l.scale ?? 1) * 100;
    $('#ly-scale').value = Math.round(sc); $('#ly-scale-out').textContent = `${Math.round(sc)}%`;
    $('#ly-rotate').value = Math.round(l.rotate || 0); $('#ly-rotate-out').textContent = `${Math.round(l.rotate || 0)}°`;
  }
  if (l.kind === 'text') {
    if (document.activeElement !== $('#ly-text')) $('#ly-text').value = l.text;
    for (const b of $('#ly-font').children) b.classList.toggle('on', b.dataset.f === l.font);
    for (const b of $('#ly-color').querySelectorAll('button')) b.classList.toggle('on', b.dataset.c === l.color);
    $('#ly-color-pick').value = l.color;
  }
  for (const b of $('#ly-mode').children) b.classList.toggle('on', b.dataset.m === (s.lmode || 'move'));
}

const redraw = () => { layerUi(); E.draw(); };
const commit = async () => { tidy(st().recipe); redraw(); await E.save(); };
let tm;
const commitSoon = () => {
  const owner = st();
  E.draw(); clearTimeout(tm);
  tm = setTimeout(() => { if (owner === st()) { layerUi(); E.save(); } }, 250);
};

async function addImage(file) {
  if (!file) return;
  try {
    const owner = st(), bmp = await bitmapOf(file);
    if (owner !== st()) return;
    const aspect = bmp.width / bmp.height;
    const l = addLayer(st().recipe, newLayer('image', { blob: file, aspect, name: file.name, scale: 0.6 }));
    st().layerSel = l.id; st().lmode = 'move'; await commit();
  } catch (e) { toast('Gagal buka gambar: ' + e.message, { error: true }); }
}

// ---- masks ----
async function maskCanvas(l) {
  const s = st(), b = await base();
  let w, h;
  if (l.kind === 'base') { w = b.width; h = b.height; } else { const bmp = await bitmapOf(l.blob); w = bmp.width; h = bmp.height; }
  const k = Math.min(1, 1600 / Math.max(w, h)), c = new OffscreenCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
  const g = c.getContext('2d');
  if (l.mask) g.drawImage(await bitmapOf(l.mask), 0, 0, c.width, c.height);
  else { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
  s.lmask = { id: l.id, mask: c };
  return c;
}
function paint(l, box, px, py, radiusCanvasPx) {
  const m = st().lmask.mask, p = toLocal(box, px, py);
  const g = m.getContext('2d');
  g.globalCompositeOperation = st().lmode === 'hide' ? 'destination-out' : 'source-over';
  g.fillStyle = '#fff';
  g.beginPath(); g.arc(p.u * m.width, p.v * m.height, Math.max(1, radiusCanvasPx * (m.width / box.w)), 0, Math.PI * 2); g.fill();
}
async function setMask(l, canvas) {
  const owner = st(), mask = canvas ? await toBlob(canvas) : null;
  if (owner !== st() || !L().includes(l)) return;
  l.mask = mask; l.rev = (l.rev || 0) + 1; owner.lmask = null;
  await commit();
}

export function selectBase() {
  st().recipe.layers = withBase(L());
  st().layerSel = 'base';
  redraw();
  $('#ly-auto').focus();
}

// alpha 0..1 (w x h) -> white canvas with that alpha
function alphaCanvas(a, w, h) {
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d'), img = g.createImageData(w, h);
  for (let i = 0; i < a.length; i++) { img.data.set([255, 255, 255], i * 4); img.data[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, (a[i] - 0.3) / 0.4)) * 255); }
  g.putImageData(img, 0, 0); return c;
}
// the subject of any photo: people, plus every sizeable thing found (cake, flowers in a vase, a car, a product)
async function subjectMask(src) {
  const scale = Math.min(1, 1600 / Math.max(src.width, src.height));
  const w = Math.max(1, Math.round(src.width * scale)), h = Math.max(1, Math.round(src.height * scale));
  const out = new OffscreenCanvas(w, h), g = out.getContext('2d');
  const people = await personMask(src, 1600).catch(() => null);
  if (people) g.drawImage(people, 0, 0, w, h);
  const things = (await detectBoxes(src).catch(() => []))
    .filter(b => b.w * b.h > src.width * src.height * 0.015)
    .sort((a, b) => b.w * b.h - a.w * a.h);
  // Recover clothing and limbs missed by the portrait model. Avoid adding
  // unrelated furniture and decorations behind a group portrait.
  const persons = things.filter(b => b.person);
  for (const box of (persons.length ? persons : things).slice(0, 8)) {
    const cut = await detectedCut(src, box, people);
    g.drawImage(cut, 0, 0, w, h);
  }
  const d = g.getImageData(0, 0, w, h).data; let on = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 128) on++;
  return on > (w * h) * 0.003 ? guidedCut(src, out, w, h, true) : null;
}
// Klik subjek: the thing under the click is kept (added to what is already kept)
async function pickSubject(l, u, v) {
  const src = l.kind === 'base' ? await base() : await bitmapOf(l.blob);
  toast('Sedang cari subjek…');
  const m = await magicMask(src, { keypoint: { x: u, y: v } });
  const s = st(); if (!s || sel() !== l) return;
  const c = alphaCanvas(m.a, m.w, m.h);
  if (l.mask && l.picked) { const prev = await bitmapOf(l.mask), o = new OffscreenCanvas(m.w, m.h), og = o.getContext('2d'); og.drawImage(prev, 0, 0, m.w, m.h); og.drawImage(c, 0, 0); l.picked = true; return setMask(l, o); }
  l.picked = true;
  await setMask(l, c);
}

async function autoMask() {
  const l = sel(); if (!l || l.kind === 'text') return;
  const btn = $('#ly-auto'); btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Sedang bina mask…';
  try {
    const model = $('#ly-model').value;
    const src = l.kind === 'base' ? await base() : await bitmapOf(l.blob);
    const m = model === 'fast' || model === 'pro' ? await rembg(src, model === 'pro')
      : model === 'local' ? await personMask(src) : model === 'subject' ? await subjectMask(src) : await cloudMask(src, model);
    if (!st() || sel() !== l) return;
    if (!m) { toast('Subjek tak dijumpai. Pilih Klik subjek, kemudian klik benda yang nak dikekalkan.'); return; }
    l.picked = false;
    await setMask(l, m);
  } catch (e) { toast('Gagal buang latar: ' + e.message, { error: true }); }
  finally { if ($('#ly-auto')) { btn.disabled = false; btn.textContent = 'Buang latar'; } }
}

async function useOnAll() {
  const l = sel(); if (!l || l.kind === 'base') return;
  const s = st(), ids = (selected.size ? [...selected] : keptIds()).filter(id => id !== s.id && photos.has(id));
  if (!ids.length) return toast('Tiada gambar lain.');
  if (!confirm(`Letak layer "${name(l)}" di ${ids.length} gambar lain${selected.size ? ' yang dipilih' : ''}? Kedudukan, saiz dan opacity sama.`)) return;
  l.group ??= l.id;
  for (const id of ids) {
    const r = photos.get(id).recipe;
    await setRecipe(id, copyToPhoto({ ...r, layers: r.layers?.map(x => ({ ...x })) }, l));
  }
  await E.save();
  toast(`Layer diletak di ${ids.length} gambar.`);
}

// ---- canvas pointer ----
function canvasPoint(cv, e) {
  const r = cv.getBoundingClientRect(), k = cv.width / r.width;
  return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k, k };
}
const pixel = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
async function opaque(blob, u, v) {
  if (!blob) return true;
  const image = await bitmapOf(blob);
  pixel.clearRect(0, 0, 1, 1);
  pixel.drawImage(image, Math.floor(u * image.width), Math.floor(v * image.height), 1, 1, 0, 0, 1, 1);
  return pixel.getImageData(0, 0, 1, 1).data[3] > 16;
}

async function duplicate() {
  const owner = st(), l = sel();
  if (!l) return;
  let copy;
  if (l.kind === 'base') {
    const b = await base();
    const canvas = new OffscreenCanvas(b.width, b.height);
    canvas.getContext('2d').drawImage(b, 0, 0);
    copy = newLayer('image', { blob: await toBlob(canvas), aspect: b.width / b.height,
      scale: (l.scale ?? 1) * b.width / Math.min(b.width, b.height), rotate: l.rotate || 0, mask: l.mask, name: name(l), x: l.x ?? 0.5, y: l.y ?? 0.5 });
  } else {
    const { id, group, ...props } = l;
    copy = newLayer(l.kind, props);
  }
  if (owner !== st() || !L().includes(l)) return;
  copy.visible = true;
  st().layerSel = addLayer(st().recipe, copy).id;
  st().lmode = 'move';
  await commit();
}

// Each subject is an independent PNG snapshot at its original canvas position.
async function extractSubject(owner, source, box, label, layer) {
  const b = await base();
  const mask = await detectedCut(source, box);
  if (owner !== st() || !L().includes(layer)) return;
  const w = source.width, h = source.height;
  const x = Math.max(0, Math.floor(box.x - box.w * .05)), y = Math.max(0, Math.floor(box.y - box.h * .05));
  const cw = Math.min(w - x, Math.ceil(box.w * 1.1)), ch = Math.min(h - y, Math.ceil(box.h * 1.1));
  const k = Math.min(1, 2048 / Math.max(cw, ch));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(cw*k)), Math.max(1, Math.round(ch*k)));
  const g = canvas.getContext('2d');
  g.drawImage(source, x, y, cw, ch, 0, 0, canvas.width, canvas.height);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(mask, x*mask.width/w, y*mask.height/h, cw*mask.width/w, ch*mask.height/h, 0, 0, canvas.width, canvas.height);
  const blob = await toBlob(canvas);
  const rect = await boxOf(measure, layer, b.width, b.height);
  const dx = ((x+cw/2)/w-.5)*rect.w, dy = ((y+ch/2)/h-.5)*rect.h;
  const c = Math.cos(rect.rad), s = Math.sin(rect.rad);
  if (owner !== st() || !L().includes(layer)) return;
  const cut = newLayer('image', { blob, name: label, aspect: cw/ch, rotate: layer.rotate || 0,
    scale: rect.w*cw/w/Math.min(b.width,b.height),
    x: (rect.cx + dx*c - dy*s)/b.width, y: (rect.cy + dx*s + dy*c)/b.height });
  st().layerSel = addLayer(st().recipe, cut).id;
  st().lmode = 'move';
  if ($('#panel-layer').classList.contains('background-only')) $('#tab-layer').click();
  await commit();
}

async function findSubjects() {
  const owner = st(), layer = sel(), button = $('#ly-find'), list = $('#ly-targets');
  button.disabled = true;
  list.replaceChildren();
  try {
    const source = layer.kind === 'base' ? await base() : await bitmapOf(layer.blob);
    const boxes = await detectBoxes(source);
    if (owner !== st() || sel() !== layer) return;
    if (!boxes.length) return toast('Subjek tak dijumpai. Pilih Klik subjek, kemudian klik benda yang nak dikekalkan.');
    list.source = layer;
    for (const [i, box] of boxes.entries()) {
      const chip = document.createElement('button');
      const label = ({ animal: 'Haiwan', person: 'Orang', object: 'Objek' })[category(box)] + ' ' + (i+1);
      chip.className = 'outline';
      const preview = document.createElement('canvas');
      preview.width = preview.height = 36;
      preview.getContext('2d').drawImage(source, box.x, box.y, box.w, box.h, 0, 0, 36, 36);
      const caption = document.createElement('span');
      caption.textContent = label;
      chip.append(preview, '+', caption);
      chip.onclick = async () => {
        chip.disabled = true;
        try { await extractSubject(owner, source, box, label, layer); }
        catch (error) { toast('Gagal: ' + error.message, { error: true }); }
        finally { chip.disabled = false; }
      };
      list.append(chip);
    }
  } catch (error) { toast('Gagal: ' + error.message, { error: true }); }
  finally { button.disabled = false; }
}

async function hit(px, py) {
  const b = await base();
  for (const l of [...L()].reverse()) {
    if (l.visible === false || l.opacity === 0) continue;
    const { inside, u, v } = toLocal(await boxOf(measure, l, b.width, b.height), px, py);
    if (inside && await opaque(l.mask, u, v) && await opaque(l.blob, u, v)) return l;
  }
  return null;
}

export function wireLayers(api) {
  E = api;
  injectFontPreviews();
  wireFontCats($('#ly-font-cat'), $('#ly-font'));
  $('#ly-add-img').onclick = () => $('#ly-file').click();
  $('#ly-file').onchange = async e => {
    const owner = st(), files = [...e.target.files];
    e.target.value = '';
    for (const file of files) {
      if (owner !== st()) break;
      await addImage(file);
    }
  };
  $('#ly-cursor').onclick = () => { st().lmode = 'move'; redraw(); };
  $('#ly-copy').onclick = duplicate;
  $('#ly-find').onclick = findSubjects;
  $('#ly-add-text').onclick = async () => { const l = addLayer(st().recipe, newText()); st().lmode = 'move'; st().layerSel = l.id; await commit(); $('#ly-text').select(); };
  $('#ly-list').onclick = e => {
    const eye = e.target.closest('[data-eye]');
    if (eye) { const l = L().find(x => x.id === eye.dataset.eye); l.visible = l.visible === false; return commit(); }
    const row = e.target.closest('.layer-row'); if (!row) return;
    $('#ly-targets').replaceChildren();
    st().layerSel = row.dataset.id; st().lmode = 'move'; redraw();
  };
  $('#ly-up').onclick = () => { moveLayer(st().recipe, st().layerSel, 1); commit(); };
  $('#ly-down').onclick = () => { moveLayer(st().recipe, st().layerSel, -1); commit(); };
  $('#ly-del').onclick = () => { const r = st().recipe; r.layers = L().filter(l => l.id !== st().layerSel); st().layerSel = null; commit(); };
  $('#ly-opacity').oninput = e => { sel().opacity = +e.target.value / 100; $('#ly-opacity-out').textContent = `${e.target.value}%`; commitSoon(); };
  $('#ly-blend').onchange = e => { sel().blend = e.target.value; commit(); };
  $('#ly-scale').oninput = e => { const l = sel(); if (l.kind === 'text') l.size = +e.target.value / 500; else l.scale = +e.target.value / 100; $('#ly-scale-out').textContent = `${e.target.value}%`; commitSoon(); };
  $('#ly-rotate').oninput = e => { sel().rotate = +e.target.value; $('#ly-rotate-out').textContent = `${e.target.value}°`; commitSoon(); };
  $('#ly-cover').onclick = async () => { const l = sel(), b = await base(); Object.assign(l, { x: 0.5, y: 0.5, rotate: 0, scale: coverScale(b.width, b.height, l.aspect) }); commit(); };
  $('#ly-text').oninput = e => { sel().text = e.target.value; commitSoon(); };
  $('#ly-font').onclick = e => { const b = e.target.closest('button'); if (b) { sel().font = b.dataset.f; commit(); } };
  $('#ly-color').onclick = e => { const b = e.target.closest('button'); if (b) { sel().color = b.dataset.c; commit(); } };
  $('#ly-color-pick').oninput = e => { sel().color = e.target.value; commitSoon(); };
  $('#ly-mode').onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    st().lmode = b.dataset.m;
    if (st().lmode === 'move' && $('#panel-layer').classList.contains('background-only')) $('#tab-layer').click();
    else { layerUi(); syncTransform(st().before); }
  };
  $('#ly-brush').oninput = e => { $('#ly-brush-out').textContent = e.target.value; flashBrush(+e.target.value / 2, st()?.lmode === 'hide'); };
  $('#ly-auto').onclick = autoMask;
  $('#ly-png').onclick = async () => {
    try {
      const s = st(), b = await renderBase(s.full, s.recipe, 0);
      const out = await compositeLayers(b, s.recipe.layers || [], null, true);
      const url = URL.createObjectURL(await toBlob(out));
      const a = document.createElement('a');
      a.href = url; a.download = photos.get(s.id).name.replace(/\.[^.]+$/, '') + '_fotolab.png';
      a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) { toast(e.message, { error: true }); }
  };
  $('#ly-mask-reset').onclick = () => { const l = sel(); if (l) setMask(l, null); };
  $('#ly-all').onclick = useOnAll;

  const cv = $('#ed-canvas');
  st().cancelLayer = wireLasso(cv, () => {
    const s = st();
    if (s?.tab === 'layer' && !s.before && ['lasso', 'cut'].includes(s.lmode)) return s.lmode;
  }, async (points, mode) => {
    const s = st(), l = sel();
    if (!l || l.kind === 'text') return;
    const b = await base(), box = await boxOf(measure, l, b.width, b.height);
    if (st() !== s || sel() !== l) return;
    const mask = await maskCanvas(l);
    if (st() !== s || sel() !== l) return;
    if (!l.mask && mode === 'lasso') mask.getContext('2d').clearRect(0, 0, mask.width, mask.height);
    paintLasso(mask, points.map(([x, y]) => {
      const p = toLocal(box, x * b.width, y * b.height);
      return [p.u, p.v];
    }), mode === 'cut');
    await setMask(l, mask);
  });
  let drag = null;
  const overlay = $('#ly-transform');
  overlay.onpointerdown = e => {
    const handle = e.target.dataset.handle, t = st()?.transform;
    if (!handle || !t || sel() !== t.layer || e.button !== 0 || !e.isPrimary) return;
    e.preventDefault();
    cv.setPointerCapture(e.pointerId);
    const l = t.layer;
    drag = { ...t, move: l, handle, start: canvasPoint(cv, e),
      initial: l.kind === 'text' ? l.size : (l.scale ?? 1) };
  };
  cv.addEventListener('pointerdown', async e => {
    const s = st(); if (!s || s.tab !== 'layer' || s.before || e.button !== 0) return;
    cv.setPointerCapture(e.pointerId);
    const p = canvasPoint(cv, e), b = await base();
    const l = sel();
    if (l && l.kind !== 'text' && s.lmode === 'pick') {
      const box = await boxOf(measure, l, b.width, b.height), q = toLocal(box, p.x, p.y);
      if (q.u >= 0 && q.u <= 1 && q.v >= 0 && q.v <= 1) await pickSubject(l, q.u, q.v).catch(err => toast('Gagal: ' + err.message, { error: true }));
      return;
    }
    if (l && l.kind !== 'text' && (s.lmode === 'hide' || s.lmode === 'show')) {
      if (s.lmask?.id !== l.id) await maskCanvas(l);
      const box = await boxOf(measure, l, b.width, b.height);
      drag = { paint: l, box, k: p.k };
      paint(l, box, p.x, p.y, (+$('#ly-brush').value / 2) * p.k); E.draw();
      return;
    }
    if ($('#panel-layer').classList.contains('background-only')) return;
    const target = await hit(p.x, p.y);
    if (!target || st() !== s || !cv.hasPointerCapture(e.pointerId)) return;
    if (target.id !== s.layerSel) { s.layerSel = target.id; layerUi(); }
    drag = { move: target, start: p, x: target.x ?? .5, y: target.y ?? .5, W: b.width, H: b.height };
    E.draw();
  });
  cv.addEventListener('pointermove', e => {
    const brushing = st()?.tab === 'layer' && ['hide', 'show'].includes(st().lmode) && sel() && sel().kind !== 'text';
    cv.classList.toggle('brushing', !!brushing);
    if (brushing) brushAt(e, +$('#ly-brush').value / 2, st().lmode === 'hide'); else hideBrush();
    if (!drag || st()?.tab !== 'layer') return;
    const p = canvasPoint(cv, e);
    if (drag.paint) { paint(drag.paint, drag.box, p.x, p.y, (+$('#ly-brush').value / 2) * p.k); E.draw(); return; }
    const l = drag.move;
    drag.moved = true;
    const { handle, start, box, W, H } = drag;
    const dx = p.x - start.x, dy = p.y - start.y;
    if (handle === 'rotate') {
      l.rotate = rotation(box, start, p, e.shiftKey);
    } else if (handle) {
      const text = l.kind === 'text';
      const r = resizeCorner(box, handle, dx, dy, drag.initial, text ? .004 : .02, text ? .8 : 6);
      l[text ? 'size' : 'scale'] = r.size;
      l.x = r.cx / W; l.y = r.cy / H;
    } else {
      const enabled = $('#ly-snap').checked && !e.altKey;
      const x = snapCenter(drag.x + dx/W, W/p.k, enabled);
      const y = snapCenter(drag.y + dy/H, H/p.k, enabled);
      l.x = x.value; l.y = y.value;
      overlay.classList.toggle('snap-x', x.snapped);
      overlay.classList.toggle('snap-y', y.snapped);
    }
    E.draw();
  });
  const end = async () => {
    overlay.classList.remove('snap-x', 'snap-y');
    const d = drag; drag = null;
    if (!d || !st()) return;
    if (d.paint) await setMask(d.paint, st().lmask.mask);
    else if (d.moved) await commit();
  };
  cv.addEventListener('pointerleave', () => hideBrush());
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.addEventListener('wheel', e => {
    const s = st(), l = sel(); if (!s || s.tab !== 'layer' || !l || $('#panel-layer').classList.contains('background-only') || (s.lmode && s.lmode !== 'move')) return;
    e.preventDefault();
    const f = e.deltaY < 0 ? 1.05 : 1 / 1.05;
    if (l.kind === 'text') l.size = Math.min(0.8, Math.max(0.004, l.size * f)); else l.scale = Math.min(6, Math.max(0.02, (l.scale ?? 1) * f));
    commitSoon(); layerUi();
  }, { passive: false });
}
