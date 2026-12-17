// Editor tab "Layer": photos, PNGs and text over (or under) the edited photo, with masks and "Buang latar".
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
  <ul class="layer-list" id="ly-list"></ul>
  <div class="two"><button id="ly-add-img" class="outline">+ Gambar / PNG</button><button id="ly-add-text" class="outline">+ Teks</button></div>
  <input type="file" id="ly-file" accept="image/png,image/jpeg,image/webp" hidden>
  <div id="ly-props" class="ly-props" hidden>
    <div class="ly-order"><button id="ly-up" class="outline" title="Naik satu">↑ Naik</button><button id="ly-down" class="outline" title="Turun satu">↓ Turun</button><button id="ly-del" class="danger">Buang</button></div>
    <label class="slider"><span>Opacity <output id="ly-opacity-out"></output></span><input id="ly-opacity" type="range" min="0" max="100"></label>
    <label class="slider"><span>Blend</span><select id="ly-blend">${BLENDS.map(b => `<option value="${b.id}">${b.label}</option>`).join('')}</select></label>
    <div id="ly-xform">
      <label class="slider"><span>Saiz <output id="ly-scale-out"></output></span><input id="ly-scale" type="range" min="2" max="400"></label>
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
      <label class="slider"><span>Model buang latar</span><select id="ly-model"><option value="subject">Subjek auto (orang, objek, kek, produk)</option><option value="local">Orang sahaja</option></select></label>
      <button id="ly-auto" class="primary">Buang latar</button>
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
  if (l && l.kind !== 'base' && !s.hideOutline) {
    const bx = await boxOf(measure, l, b.width, b.height), g = out.getContext('2d');
    g.save(); g.translate(bx.cx, bx.cy); g.rotate(bx.rad);
    g.strokeStyle = '#2563EB'; g.lineWidth = Math.max(2, b.width / 500); g.setLineDash([g.lineWidth * 4, g.lineWidth * 3]);
    g.strokeRect(-bx.w / 2, -bx.h / 2, bx.w, bx.h); g.restore();
  }
  return out;
}

export function layerUi() {
  const s = st(), list = $('#ly-list'); if (!list) return;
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
    return li;
  }));
  if (!L().length) {
    const li = document.createElement('li'); li.className = 'dim small'; li.textContent = 'Belum ada layer. Tambah gambar, PNG atau teks.';
    list.append(li);
  }
  if ($('#panel-layer').classList.contains('background-only') && !sel()) {
    s.recipe.layers = withBase(L()); s.layerSel = 'base';
  }
  const l = sel();
  $('#ly-props').hidden = !l;
  if (!l) return;
  const isBase = l.kind === 'base';
  $('#ly-del').hidden = isBase; $('#ly-all').hidden = isBase;
  $('#ly-xform').hidden = isBase;
  $('#ly-cover').hidden = l.kind !== 'image';
  $('#ly-text-box').hidden = l.kind !== 'text';
  $('#ly-mask-box').hidden = l.kind === 'text';
  $('#ly-mask-reset').disabled = !l.mask;
  const i = L().indexOf(l);
  $('#ly-up').disabled = i === L().length - 1; $('#ly-down').disabled = i === 0;
  $('#ly-opacity').value = Math.round((l.opacity ?? 1) * 100); $('#ly-opacity-out').textContent = `${$('#ly-opacity').value}%`;
  $('#ly-blend').value = l.blend || 'normal';
  if (!isBase) {
    const sc = l.kind === 'text' ? l.size * 500 : l.scale * 100;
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
    const bmp = await createImageBitmap(file);
    const aspect = bmp.width / bmp.height;
    const l = addLayer(st().recipe, newLayer('image', { blob: file, aspect, name: file.name, scale: 0.6 }));
    st().layerSel = l.id; await commit();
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
  l.mask = canvas ? await toBlob(canvas) : null; l.rev = (l.rev || 0) + 1; st().lmask = null;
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
    const m = model === 'local' ? await personMask(src) : model === 'subject' ? await subjectMask(src) : await cloudMask(src, model);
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
async function hit(px, py) {
  const b = await base();
  for (const l of [...L()].reverse()) {
    if (l.kind === 'base' || l.visible === false) continue;
    if (toLocal(await boxOf(measure, l, b.width, b.height), px, py).inside) return l;
  }
  return L().find(l => l.kind === 'base') ?? null;
}

export function wireLayers(api) {
  E = api;
  injectFontPreviews();
  wireFontCats($('#ly-font-cat'), $('#ly-font'));
  $('#ly-add-img').onclick = () => $('#ly-file').click();
  $('#ly-file').onchange = e => { addImage(e.target.files[0]); e.target.value = ''; };
  $('#ly-add-text').onclick = async () => { const l = addLayer(st().recipe, newText()); st().layerSel = l.id; await commit(); $('#ly-text').select(); };
  $('#ly-list').onclick = e => {
    const eye = e.target.closest('[data-eye]');
    if (eye) { const l = L().find(x => x.id === eye.dataset.eye); l.visible = l.visible === false; return commit(); }
    const row = e.target.closest('.layer-row'); if (!row) return;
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
  $('#ly-mode').onclick = e => { const b = e.target.closest('button'); if (b) { st().lmode = b.dataset.m; layerUi(); } };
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
  cv.addEventListener('pointerdown', async e => {
    const s = st(); if (!s || s.tab !== 'layer') return;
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
    if (!target) return;
    if (target.id !== s.layerSel) { s.layerSel = target.id; layerUi(); }
    drag = target.kind === 'base' ? null : { move: target, x: p.x, y: p.y, W: b.width, H: b.height };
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
    l.x += (p.x - drag.x) / drag.W; l.y += (p.y - drag.y) / drag.H; drag.x = p.x; drag.y = p.y;
    E.draw();
  });
  const end = async () => {
    const d = drag; drag = null;
    if (!d || !st()) return;
    if (d.paint) await setMask(d.paint, st().lmask.mask);
    else await commit();
  };
  cv.addEventListener('pointerleave', () => hideBrush());
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.addEventListener('wheel', e => {
    const s = st(), l = sel(); if (!s || s.tab !== 'layer' || !l || l.kind === 'base') return;
    e.preventDefault();
    const f = e.deltaY < 0 ? 1.05 : 1 / 1.05;
    if (l.kind === 'text') l.size = Math.min(0.8, Math.max(0.004, l.size * f)); else l.scale = Math.min(6, Math.max(0.02, l.scale * f));
    commitSoon(); layerUi();
  }, { passive: false });
}
