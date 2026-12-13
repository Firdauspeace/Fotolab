import { getPhoto } from './store.js';
import { decode, renderRecipe } from './render-browser.js';
import { maskBounds, cropBox } from './core/fillgeo.js';
import { detectFaces } from './faces.js';
import { setRecipe, photos } from './library.js';
import { $, toast } from './ui.js';
import { presets } from './presets-ui.js';

const PREVIEW = 1600;
let st = null; // editor state

const html = `
<div class="ed-top">
  <button id="ed-back" class="outline"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>Semua gambar</button>
  <span class="title" id="ed-title"></span>
  <div class="seg" role="group" aria-label="Banding">
    <button id="ed-before" title="Atau tahan kekunci \\">Sebelum</button>
    <button id="ed-after" class="on">Selepas</button>
  </div>
  <button id="ed-done" class="primary">Siap</button>
</div>
<div class="ed-body">
  <div class="stage"><div class="wrap">
    <canvas id="ed-canvas"></canvas><canvas id="ed-overlay" class="overlay" hidden></canvas>
    <span class="tag" id="ed-tag">SELEPAS</span>
  </div></div>
  <aside class="ed-side">
    <div class="ed-tabs" role="tablist">
      <button id="tab-color" role="tab" class="on">Warna</button>
      <button id="tab-skin" role="tab">Kulit</button>
      <button id="tab-fill" role="tab">AI Fill</button>
    </div>
    <section class="ed-panel" id="panel-color">
      <p class="dim">Preset untuk gambar ni sahaja.</p>
      <label class="slider"><span>Preset</span><select id="ed-preset"></select></label>
      <label class="slider"><span>Kekuatan <output id="ed-amount-out">100%</output></span><input id="ed-amount" type="range" min="0" max="100" value="100"></label>
    </section>
    <section class="ed-panel" id="panel-skin" hidden>
      <span class="badge-blue" id="ed-faces">Mengesan muka…</span>
      <label class="slider"><span>Licin <output id="ed-smooth-out">0</output></span><input id="ed-smooth" type="range" min="0" max="100" value="0"></label>
      <label class="slider"><span>Tekstur kulit <output id="ed-detail-out">50</output></span><input id="ed-detail" type="range" min="0" max="100" value="50"></label>
      <p class="dim">Mata, kening dan bibir tak disentuh.</p>
    </section>
    <section class="ed-panel" id="panel-fill" hidden>
      <div class="step"><span class="st"><b>1</b>Conteng kawasan atas gambar</span>
        <label class="row">Berus <input id="ed-brush" type="range" min="5" max="200" value="40"><output id="ed-brush-out">40</output></label>
        <div class="two"><button id="ed-erase" class="outline">Pemadam</button><button id="ed-clear" class="outline">Kosongkan</button></div>
      </div>
      <div class="step"><label class="st" for="ed-prompt"><b>2</b>Tulis apa nak tukar</label>
        <textarea id="ed-prompt" placeholder="Contoh: buang lampu tu, ganti dengan langsir putih"></textarea>
      </div>
      <div class="step"><label class="st" for="ed-model"><b>3</b>Pilih AI</label><select id="ed-model"></select></div>
      <div class="two" id="ed-gen-row">
        <button id="ed-generate" class="primary big" style="grid-column: 1 / -1">Generate</button>
        <button id="ed-accept" class="primary" hidden>Terima</button>
        <button id="ed-retry" class="outline" hidden>Cuba lagi</button>
        <button id="ed-cancel" class="outline" hidden style="grid-column: 1 / -1">Batal</button>
      </div>
      <ul class="fills" id="ed-fills"></ul>
    </section>
  </aside>
</div>`;

const clone = r => ({ ...r, retouch: r.retouch && { ...r.retouch }, fills: [...(r.fills || [])] });

export async function openEditor(id) {
  const p = await getPhoto(id);
  if (!p) return;
  const ed = $('#editor');
  ed.innerHTML = html; ed.hidden = false;
  $('#ed-title').textContent = p.name;
  const full = await decode(p.blob);
  const s = Math.min(1, PREVIEW / Math.max(full.width, full.height));
  const preview = await createImageBitmap(full, { resizeWidth: Math.round(full.width * s), resizeHeight: Math.round(full.height * s), resizeQuality: 'high' });
  st = { id, full, preview, recipe: clone(p.recipe), pending: null, erase: false, seq: 0, before: false };
  const cv = $('#ed-canvas'), ov = $('#ed-overlay');
  cv.width = ov.width = preview.width; cv.height = ov.height = preview.height;
  if (st.recipe.retouch) { $('#ed-smooth').value = st.recipe.retouch.smooth; $('#ed-detail').value = st.recipe.retouch.detail; }
  const ps = $('#ed-preset');
  ps.replaceChildren(new Option('Tiada preset', ''), ...presets.map(x => new Option(x.name, x.id)));
  ps.value = presets.some(x => x.id === st.recipe.presetId) ? st.recipe.presetId : '';
  $('#ed-amount').value = Math.round((st.recipe.amount ?? 1) * 100);
  syncOutputs();
  wire();
  loadModels();
  renderFills();
  await draw();
  findFaces();
}

function syncOutputs() {
  for (const k of ['smooth', 'detail', 'brush']) $(`#ed-${k}-out`).textContent = $(`#ed-${k}`).value;
  $('#ed-amount-out').textContent = `${$('#ed-amount').value}%`;
}

async function findFaces() {
  const label = $('#ed-faces');
  try {
    if (!st.recipe.faces) {
      const mine = st;
      const faces = await detectFaces(st.preview);
      if (st !== mine) return;
      st.recipe.faces = faces;
      await save();
    }
    if (!st) return;
    const n = st.recipe.faces.length;
    label.textContent = n ? `${n} muka dikesan` : 'Tiada muka dikesan';
    label.classList.toggle('badge-blue', !!n);
    $('#ed-smooth').disabled = $('#ed-detail').disabled = !n;
  } catch (e) {
    console.error(e);
    if (st) label.textContent = 'Gagal kesan muka: ' + e.message;
  }
}

async function loadModels() {
  const { models } = await (await fetch('/api/config')).json();
  const sel = $('#ed-model');
  sel.replaceChildren(...models.map(m => {
    const o = new Option(m.enabled ? m.label : `${m.label} (tiada API key)`, m.id);
    o.disabled = !m.enabled; return o;
  }));
  const first = models.find(m => m.enabled);
  if (first) sel.value = first.id;
}

async function draw(showBefore = st?.before ?? false) {
  const cv = $('#ed-canvas'); if (!cv || !st) return;
  const my = ++st.seq;
  cv.dataset.busy = '1';
  const recipe = st.pending ? { ...st.recipe, fills: [...st.recipe.fills, st.pending] } : st.recipe;
  const mine = st;
  let out;
  try { out = showBefore ? st.preview : await renderRecipe(st.preview, recipe, 0); }
  catch (e) { if (st === mine) toast('Gagal render: ' + e.message, { error: true }); return; }
  if (st !== mine || my !== st.seq) return;
  cv.getContext('2d').drawImage(out, 0, 0);
  cv.dataset.rendered = '1';
  cv.dataset.busy = '0';
}

async function save() {
  if (!st) return;
  const { id, recipe } = st;
  await setRecipe(id, clone(recipe));
}
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const retouchChanged = debounce(async () => {
  if (!st) return; // editor closed while waiting
  const smooth = +$('#ed-smooth').value, detail = +$('#ed-detail').value;
  st.recipe.retouch = smooth > 0 ? { smooth, detail } : null;
  await draw(); save();
}, 150);

// ---- brush ----
function paintAt(e, last) {
  const ov = $('#ed-overlay'), r = ov.getBoundingClientRect();
  const k = ov.width / r.width, x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k;
  const g = ov.getContext('2d');
  g.globalCompositeOperation = st.erase ? 'destination-out' : 'source-over';
  g.strokeStyle = g.fillStyle = 'rgba(255,60,60,0.55)';
  g.lineWidth = +$('#ed-brush').value * k; g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  if (last) { g.moveTo(last.x, last.y); g.lineTo(x, y); g.stroke(); }
  else { g.arc(x, y, g.lineWidth / 2, 0, Math.PI * 2); g.fill(); }
  return { x, y };
}
function overlayMask() {
  const ov = $('#ed-overlay'), d = ov.getContext('2d').getImageData(0, 0, ov.width, ov.height).data;
  const m = new Uint8Array(ov.width * ov.height);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 10 ? 1 : 0;
  return m;
}
const clearOverlay = () => { const ov = $('#ed-overlay'); ov.getContext('2d').clearRect(0, 0, ov.width, ov.height); };

// ---- generative fill ----
const toBlob = c => c.convertToBlob ? c.convertToBlob({ type: 'image/png' }) : new Promise(r => c.toBlob(r, 'image/png'));
const toDataUrl = b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });

async function generate() {
  const ov = $('#ed-overlay'), m = overlayMask(), b = maskBounds(m, ov.width, ov.height);
  if (!b) return toast('Conteng dulu kawasan yang nak ditukar.');
  const prompt = $('#ed-prompt').value.trim();
  if (!prompt) return toast('Tulis prompt dulu.');
  const modelId = $('#ed-model').value;
  if (!modelId) return toast('Tiada model aktif. Isi API key dalam Tetapan (⚙).', { error: true });

  const F = st.full, k = F.width / ov.width;
  const box = cropBox({ x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k }, F.width, F.height, 0.35, 1024);
  const sw = Math.max(8, Math.round(box.w * box.scale)), sh = Math.max(8, Math.round(box.h * box.scale));
  const img = new OffscreenCanvas(sw, sh);
  img.getContext('2d').drawImage(F, box.x, box.y, box.w, box.h, 0, 0, sw, sh);
  // mask at the same crop/size: white = edit
  const mc = new OffscreenCanvas(sw, sh), mg = mc.getContext('2d');
  mg.fillStyle = '#000'; mg.fillRect(0, 0, sw, sh);
  const solid = new OffscreenCanvas(ov.width, ov.height), sg = solid.getContext('2d');
  const md = sg.createImageData(ov.width, ov.height);
  for (let i = 0; i < m.length; i++) if (m[i]) md.data.set([255, 255, 255, 255], i * 4);
  sg.putImageData(md, 0, 0);
  mg.drawImage(solid, box.x / k, box.y / k, box.w / k, box.h / k, 0, 0, sw, sh);
  const maskPng = await toBlob(mc);

  const btn = $('#ed-generate');
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Sedang jana…';
  try {
    const r = await fetch('/api/fill', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ modelId, prompt, image: await toDataUrl(await toBlob(img)), mask: await toDataUrl(maskPng) }),
    });
    const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
    if (!r.ok || !j.image) throw new Error(j.error || 'Gagal');
    // normalise the result to the crop size we sent
    const res = await createImageBitmap(await (await fetch(j.image)).blob());
    const pc = new OffscreenCanvas(sw, sh);
    pc.getContext('2d').drawImage(res, 0, 0, sw, sh); res.close();
    st.pending = {
      box: { x: box.x / F.width, y: box.y / F.height, w: box.w / F.width, h: box.h / F.height },
      maskPng, patchPng: await toBlob(pc), prompt, modelId,
    };
    ov.style.opacity = '0';
    await draw();
    showChoice(true);
  } catch (e) {
    toast(e.message, { error: true });
  } finally {
    btn.disabled = false; btn.textContent = 'Generate';
  }
}

function showChoice(on) {
  $('#ed-generate').hidden = on;
  for (const b of ['#ed-accept', '#ed-retry', '#ed-cancel']) $(b).hidden = !on;
}
async function accept() {
  st.recipe.fills.push(st.pending); st.pending = null;
  clearOverlay(); $('#ed-overlay').style.opacity = '1';
  showChoice(false); renderFills(); await draw(); await save();
}
async function cancel() {
  st.pending = null; $('#ed-overlay').style.opacity = '1';
  showChoice(false); await draw();
}
function renderFills() {
  const ul = $('#ed-fills');
  ul.replaceChildren(...st.recipe.fills.map((f, i) => {
    const li = document.createElement('li');
    const span = document.createElement('span'); span.textContent = `${i + 1}. ${f.prompt || 'fill'}`;
    const del = document.createElement('button'); del.className = 'ghost icon'; del.textContent = '✕'; del.title = 'Buang fill ni';
    del.onclick = async () => { st.recipe.fills.splice(i, 1); renderFills(); await draw(); await save(); };
    li.append(span, del); return li;
  }));
}

async function close() {
  if (!st) return;
  st.full.close(); st.preview.close(); st = null;
  $('#editor').hidden = true; $('#editor').innerHTML = '';
  document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKeyUp);
}
function onKey(e) {
  if (e.target.matches('textarea, input[type=text]')) return;
  if (e.key === 'Escape') close();
  if (e.key === '\\' && !e.repeat) setBefore(true);
}
function onKeyUp(e) { if (e.key === '\\') setBefore(false); }
function setBefore(on) {
  st.before = on;
  $('#ed-before').classList.toggle('on', on); $('#ed-after').classList.toggle('on', !on);
  $('#ed-tag').textContent = on ? 'SEBELUM' : 'SELEPAS';
  draw(on);
}
function setTab(t) {
  for (const k of ['color', 'skin', 'fill']) {
    $(`#tab-${k}`).classList.toggle('on', k === t);
    $(`#tab-${k}`).setAttribute('aria-selected', String(k === t));
    $(`#panel-${k}`).hidden = k !== t;
  }
  $('#ed-overlay').hidden = t !== 'fill';
}

function wire() {
  $('#ed-back').onclick = $('#ed-done').onclick = close;
  document.addEventListener('keydown', onKey); document.addEventListener('keyup', onKeyUp);
  $('#ed-before').onclick = () => setBefore(true);
  $('#ed-after').onclick = () => setBefore(false);
  for (const k of ['color', 'skin', 'fill']) $(`#tab-${k}`).onclick = () => setTab(k);
  const colorChanged = async () => {
    st.recipe.presetId = $('#ed-preset').value || null;
    st.recipe.amount = +$('#ed-amount').value / 100;
    syncOutputs(); await draw(); save();
  };
  $('#ed-preset').onchange = colorChanged;
  $('#ed-amount').oninput = debounce(colorChanged, 120);
  $('#ed-smooth').oninput = $('#ed-detail').oninput = () => { syncOutputs(); retouchChanged(); };
  $('#ed-brush').oninput = syncOutputs;
  $('#ed-erase').onclick = () => { st.erase = !st.erase; $('#ed-erase').classList.toggle('erase-on', st.erase); };
  $('#ed-clear').onclick = clearOverlay;
  $('#ed-generate').onclick = generate;
  $('#ed-accept').onclick = accept;
  $('#ed-retry').onclick = async () => { await cancel(); generate(); };
  $('#ed-cancel').onclick = cancel;
  const ov = $('#ed-overlay');
  let last = null;
  ov.onpointerdown = e => { if (st.pending) return; ov.setPointerCapture(e.pointerId); last = paintAt(e, null); };
  ov.onpointermove = e => { if (last) last = paintAt(e, last); };
  ov.onpointerup = ov.onpointercancel = () => { last = null; };
}

export const isOpen = () => !!st && photos.has(st.id);
