import { t } from './i18n.js';
import { autoStraighten } from './core/straighten.js';
import { brushAt, hideBrush, flashBrush } from './brush-cursor.js';
import { rail, top, info, film, workspace, syncColor } from './workspace.js';
import { leftPanelHtml, wireLeft, refreshLeft, refreshHistory, drawNavigator, quickCopy, pasteSettings } from './editor-left.js';
import { drawHistogram, exifLine } from './histogram.js';
import { defaultRecipe } from './core/render.js';
import { wireLasso, paintLasso } from './lasso.js';
import { detectionPanel, assistantPanel, wireDetection, loadAssistants } from './detect.js';
import { icon } from './icons.js';
import { sendFill } from './ai-client.js';
import { getPhoto } from './store.js';
import { decode, renderRecipe, orientImage } from './render-browser.js';
import { loadSource } from './raw-source.js';
import { maskBounds, cropBox } from './core/fillgeo.js';
import { detectFaces } from './faces.js';
import { setRecipe, photos, libraryOrder, navOrder, setPick, setRating } from './library.js';
import { $, toast } from './ui.js';
import { presets } from './presets-ui.js';
import { History } from './core/history.js';
import { syncTransform, selectBase, layerPanelHtml, layerView, layerUi, wireLayers } from './editor-layers.js';
import { developPanelHtml, syncDevelop, wireDevelop, loadDevelopSource, redevelop } from './editor-develop.js';
import { applySettings, pickSettings } from './core/sync.js';
import { skinPanelHtml, syncSkin, wireSkin, marks } from './editor-skin.js';
import { healPanelHtml, maskPanelHtml, wireLocal, syncLocal, redrawLocal, cancelSelection } from './editor-local.js';
import { RATIOS, cropFrame, expandFrame, moveFrame, isExpand, frameAspect, framedSize, rotateFill } from './core/frame.js';

const PREVIEW = 1600;
let st = null; // editor state

const html = `
<div class="ed-body lr">
  ${leftPanelHtml}
  <div class="desk">${top}
  <div class="stage"><div class="pair">
    <div class="wrap before-wrap" hidden><canvas id="ed-before-cv"></canvas><span class="side-tag">SEBELUM</span></div>
    <div class="wrap main-wrap">
    <canvas id="ed-canvas"></canvas><canvas id="ed-overlay" class="overlay" hidden></canvas>
    <div id="ly-transform" hidden>
      <div id="ly-frame">
        <i data-handle="nw"></i><i data-handle="ne"></i><i data-handle="sw"></i><i data-handle="se"></i>
        <i data-handle="rotate" title="Putar · Shift untuk langkah 15°">↻</i>
      </div>
    </div>
    <span class="tag" id="ed-tag">SELEPAS</span><span class="side-tag after" hidden>SELEPAS</span>
  </div></div></div>
  ${info}</div>
  <aside class="ed-side">
    <div class="histo"><canvas id="ed-histo" width="300" height="96"></canvas><p id="ed-exif"></p></div>
    ${rail}
    <div class="panel-head"><h2 id="panel-title">Develop</h2>
    <button id="ed-pointer" title="➤ Pilih & alih"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 3l16 10-7 1 4 7-3 1-4-7-5 5z"/></svg></button>
    <button id="ed-reset" title="Set semula warna">${icon('rotate-ccw')}</button>
    <button id="ed-keys" title="Tetapan API key">${icon('key-round')}</button></div>
    ${developPanelHtml}
    <section class="ed-panel" id="panel-color" hidden>
      <div class="panel-row"><h3>Preset warna</h3><button id="ed-import">${icon('plus')} Import</button></div>
      <input id="ed-import-file" type="file" accept=".cube,.xmp" multiple hidden>
      <div id="looks"></div><select hidden id="ed-preset"></select>
      <label class="slider"><span>Kekuatan <output id="ed-amount-out">100%</output></span><input id="ed-amount" type="range" min="0" max="100" value="100"></label>
    </section>
    ${skinPanelHtml}
    ${healPanelHtml}
    ${maskPanelHtml}
    <section class="ed-panel" id="panel-compose" hidden>
      <div class="step"><span class="st">Nisbah</span>
        <div class="ratios" id="ed-ratios">${RATIOS.map(([l]) => `<button data-r="${l}">${l}</button>`).join('')}</div></div>
      <div class="two"><button id="ed-turn-left" class="outline" title="Putar 90° lawan jam">⟲ Putar kiri</button><button id="ed-turn-right" class="outline" title="Putar 90° ikut jam">Putar kanan ⟳</button></div>
      <div class="two"><button id="ed-flip-h" class="outline" title="Terbalikkan kiri-kanan">⇋ Flip mendatar</button><button id="ed-flip-v" class="outline" title="Terbalikkan atas-bawah">⇵ Flip menegak</button></div>
      <div class="two"><label class="slider" style="grid-column: 1 / -1"><span>Luruskan <output id="ed-rotate-out">0°</output></span><input id="ed-rotate" type="range" min="-10" max="10" step="0.1" value="0"></label>
        <button id="ed-straighten" class="outline" title="App cari garisan lurus (dinding, pintu, ufuk) dan luruskan gambar">Luruskan auto</button><button id="ed-straighten-0" class="outline">0°</button></div>
      <div class="seg" role="group" aria-label="Cara">
        <button id="ed-mode-crop" class="on">Crop</button><button id="ed-mode-expand">Luaskan guna AI</button>
      </div>
      <div id="ed-crop-box" class="step">
        <button id="ed-crop-auto" class="outline">Crop auto</button>
        <label class="slider"><span>Saiz <output id="ed-size-out">100%</output></span><input id="ed-size" type="range" min="40" max="100" value="100"></label>
        <p class="dim">Seret atas gambar untuk alih kotak crop. Muka diletak di garis 1/3 atas.</p>
      </div>
      <div id="ed-expand-box" class="step" hidden>
        <label class="slider"><span>Kedudukan gambar</span><input id="ed-pos" type="range" min="0" max="100" value="50"></label>
        <p class="dim">Seret gambar dalam kanvas untuk alih. AI isi kawasan berjalur.</p>
        <p id="ed-expand-note" class="dim">Pilih nisbah yang lain daripada gambar asal.</p>
        <textarea id="ed-expand-prompt" placeholder="Tak wajib. Contoh: sambung dewan dan lampu"></textarea>
        <select id="ed-model2" aria-label="Pilih AI"></select>
        <div class="two">
          <button id="ed-expand-gen" class="primary big" style="grid-column: 1 / -1">Generate</button>
          <button id="ed-expand-accept" class="primary" hidden>Terima</button>
          <button id="ed-expand-retry" class="outline" hidden>Cuba lagi</button>
          <button id="ed-expand-cancel" class="outline" hidden style="grid-column: 1 / -1">Batal</button>
        </div>
      </div>
      <button id="ed-compose-reset" class="danger">Buang komposisi</button>
    </section>
    <section class="ed-panel" id="panel-fill" hidden>
      ${detectionPanel}
      <div class="step"><span class="st">Kemaskan pilihan</span>
        <label class="row">Berus <input id="ed-brush" type="range" min="5" max="200" value="40"><output id="ed-brush-out">40</output></label>
        <button id="fill-lasso" class="outline" aria-pressed="false">Lasso</button>
        <div class="two"><button id="ed-erase" class="outline">Pemadam</button><button id="ed-clear" class="outline">Kosongkan</button></div>
      </div>
      <div class="step"><label class="st" for="ed-prompt">Arahan AI</label>
        <textarea id="ed-prompt" placeholder="Contoh: buang lampu tu, ganti dengan langsir putih"></textarea>
      </div>
      <button id="ed-remove" class="outline">Buang objek yang dipilih</button>
      ${assistantPanel}
      <div class="step"><label class="st" for="ed-model">Model gambar</label><select id="ed-model"></select></div>
      <div class="two" id="ed-gen-row">
        <button id="ed-generate" class="primary big" style="grid-column: 1 / -1">Generate</button>
        <button id="ed-accept" class="primary" hidden>Terima</button>
        <button id="ed-retry" class="outline" hidden>Cuba lagi</button>
        <button id="ed-cancel" class="outline" hidden style="grid-column: 1 / -1">Batal</button>
      </div>
      <ul class="fills" id="ed-fills"></ul>
    </section>
    ${layerPanelHtml()}
    <div class="ed-bottom lr-bottom"><div class="row2"><button id="ed-prev" title="Salin semua setting Develop dari gambar yang diedit sebelum ni">Sebelumnya</button><button id="ed-reset-all" title="Buang semua edit gambar ni (boleh Undo)">Set semula</button></div><div class="row3"><button id="ed-sync" title="Pilih apa yang disalin, atau samakan warna">${icon('copy')} Sync…</button><button id="ed-sync-all" title="Salin warna gambar ni (preset dan Develop) ke semua gambar lain">Sync semua</button><button id="ed-done" class="primary">${icon('check')} Siap</button></div></div>
  </aside>
  ${film}
</div>`;

const clone = r => ({ ...r, retouch: r.retouch && { ...r.retouch, people: r.retouch.people?.map(p => p && { ...p }) }, fills: [...(r.fills || [])], layers: r.layers ? r.layers.map(l => ({ ...l })) : r.layers,
  heals: r.heals?.map(s => ({ ...s })), removes: r.removes?.map(s => ({ ...s, pts: s.pts.map(p => [...p]) })), masks: r.masks?.map(m => ({ ...m, adjust: { ...(m.adjust || {}) }, parts: m.parts.map(p => ({ ...p })) })) });

// opts.tab: open on this tab; opts.back: the view to go back to when done (e.g. 'album')
let returnTo = null;
async function preparePhoto(p) {
  const full = await decode(p.blob);
  let preview, turned;
  try {
    const scale = Math.min(1, PREVIEW / Math.max(full.width, full.height));
    preview = await createImageBitmap(full, {
      resizeWidth: Math.max(1, Math.round(full.width * scale)),
      resizeHeight: Math.max(1, Math.round(full.height * scale)), resizeQuality: 'high',
    });
    const { orient = 0, flip } = p.recipe;
    turned = await orientImage(full, orient, flip);
    return { srcFull: full, srcPreview: preview, full: turned, preview: await orientImage(preview, orient, flip) };
  } catch (error) {
    for (const image of new Set([full, preview, turned])) image?.close?.();
    throw error;
  }
}

export async function openEditor(id, opts = {}) {
  if (opts.back) returnTo = opts.back;
  const p = opts.photo ?? await getPhoto(id);
  if (!$('#editor').hidden || $('#view-photos').hidden) return;
  if (!p) return;
  const ed = $('#editor');
  ed.dataset.photo = id;
  $('#nav-photos').classList.remove('on');
  $('#nav-editor').classList.add('on');
  $('#view-title').textContent = 'Editor';
  ed.innerHTML = html; ed.hidden = false;
  $('#ed-title').textContent = p.name;
  let images = opts.images;
  try { images ??= await preparePhoto(p); }
  catch (error) { close(); toast('Gagal buka gambar: ' + error.message, { error: true }); return; }
  if (ed.dataset.photo !== id) {
    for (const image of new Set(Object.values(images))) image.close?.();
    return;
  }
  const o = p.recipe.orient || 0;
  st = { id, ...images, recipe: clone(p.recipe), pending: null, pendingExpand: null, erase: false, seq: 0, before: false, tab: 'develop' };
  const mine = st;
  const linked = p.linked && p.source?.path
    ? fetch('/api/exists', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ paths: [p.source.path] }) })
      .then(r => r.json()).then(data => data.exists?.[0] === true).catch(() => false)
    : Promise.resolve(false);
  st.aspect = st.preview.width / st.preview.height; st.orientNow = `${o}|${p.recipe.flip || null}`;
  st.hist = new History(clone(st.recipe)); st.sizeText = sizeText;
  initCompose();
  const cv = $('#ed-canvas'), ov = $('#ed-overlay');
  cv.width = ov.width = st.preview.width; cv.height = ov.height = st.preview.height;
  const ps = $('#ed-preset');
  ps.replaceChildren(new Option('Tiada preset', ''), ...presets.map(x => new Option(x.name, x.id)));
  ps.value = presets.some(x => x.id === st.recipe.presetId) ? st.recipe.presetId : '';
  $('#ed-amount').value = Math.round((st.recipe.amount ?? 1) * 100);
  syncOutputs();
  wire();
  undoUi();
  workspace(st, draw, save, changePhoto, applySnippet);
  $('#ed-exif').textContent = exifLine(p);
  wireLeft(st, { restore, useRecipe, clone, applySnippet, applyPreset: pickPreset, zoomTo: z => st.zoomTo?.(z) });
  $('#ed-prev').onclick = previousSettings;
  $('#ed-reset-all').onclick = resetAll;
  $('#ed-sync').onclick = async () => { await save(); (await import('./sync-ui.js')).openSync({ id: st.id, recipe: clone(st.recipe) }); };
  $('#ed-sync-all').onclick = async () => { await save(); (await import('./sync-ui.js')).syncAll({ id: st.id, recipe: clone(st.recipe) }); };
  wireDetection(st, clearOverlay);
  document.addEventListener('keys-changed', loadModels);
  loadModels();
  renderFills();
  if (st.recipe.faces || st.recipe.retouch) st.faceReady = findFaces();
  else syncSkin(st);
  syncDevelop(st.recipe);
  await draw(false, opts.rendered);
  if (st !== mine) return;
  linked.then(exists => {
    if (mine !== st) return;
    mine.fromOriginal = exists;
    loadDevelopSource(mine, p, PREVIEW, () => { if (mine === st) draw(); });
  });
  if (opts.tab) setTab(opts.tab);
  if (returnTo && !switching) toast(returnTo === 'album' ? 'Tekan Siap (atau Esc) untuk kembali ke album.' : '', { ms: 3000 });
}

function syncOutputs() {
  $('#ed-brush-out').textContent = $('#ed-brush').value;
  $('#ed-amount-out').textContent = `${$('#ed-amount').value}%`;
}

async function findFaces() {
  const label = $('#ed-faces');
  try {
    if (!st.recipe.faces) {
      const mine = st, source = st.preview;
      const faces = await detectFaces(source, { tiles: true });
      if (st !== mine || st.preview !== source) return;
      st.recipe.faces = faces;
      await save();
      if (st !== mine || st.preview !== source) return;
    }
    if (!st) return;
    const n = st.recipe.faces.length;
    label.textContent = n ? `${n} muka dikesan` : 'Tiada muka dikesan';
    label.classList.toggle('badge-blue', !!n);
    $('#ed-skin-auto').disabled = !n;
    syncSkin(st);
  } catch (e) {
    console.error(e);
    if (st) label.textContent = 'Gagal kesan muka: ' + e.message;
  }
}

async function loadModels() {
  if (!st) return;
  const { models, profiles } = await (await fetch('/api/config')).json();
  if (!st) return;
  loadAssistants(profiles);
  const first = models.find(m => m.enabled);
  for (const sel of [$('#ed-model'), $('#ed-model2')]) {
    const previous = sel.value;
    sel.replaceChildren(...models.map(m => {
      const o = new Option(m.enabled ? m.label + (m.slot ? ' · Slot ' + m.slot : ' · tanpa key') : `${m.label} (tiada API key)`, m.id);
      o.disabled = !m.enabled; return o;
    }));
    sel.value = models.find(m => m.enabled && m.id === previous)?.id || first?.id || '';
  }
  const bg = $('#ly-model'), old = bg.value;
  for (const option of [...bg.querySelectorAll('[data-cloud]')]) option.remove();
  for (const option of $('#ed-model').options) {
    const copy = option.cloneNode(true);
    copy.dataset.cloud = '1';
    bg.add(copy);
  }
  bg.value = ['subject', 'local', 'fast', 'pro'].includes(old) || models.some(m => m.enabled && m.id === old) ? old : 'subject';
}

async function draw(showBefore = st?.before ?? false, rendered = null) {
  const cv = $('#ed-canvas'); if (!cv || !st) return;
  const my = ++st.seq;
  $('#ed-overlay').style.visibility = showBefore ? 'hidden' : '';
  cv.dataset.busy = '1';
  const recipe = effective();
  const mine = st;
  let out;
  const slow = setTimeout(() => showBusy(st?.tab === 'compose' ? 'Crop…' : 'Memproses…'), 140); // only when it takes a moment
  try {
    if (rendered) out = rendered;
    else if (showBefore) out = st.basePreview || st.preview;
    else if (['fill', 'skin', 'heal', 'mask'].includes(st.tab)) out = await renderRecipe(st.preview, { ...recipe, frame: null, expand: null, rotate: 0, layers: null }, 0); // whole photo: fills are painted on it, face marks line up
    else if (st.tab === 'layer') out = await layerView();
    else if (st.tab === 'compose') out = await composeView();
    else out = await renderRecipe(st.preview, recipe, st.fast ? LIVE : 0); // moving a slider: smaller picture, sharp again when it stops
  } catch (e) { clearTimeout(slow); hideBusy(); if (st === mine) toast('Gagal render: ' + e.message, { error: true }); return; }
  clearTimeout(slow);
  if (st !== mine || my !== st.seq) return;
  hideBusy();
  // Sebelah: the photo before any edit, in its own canvas on the left (every tab; the tools stay on the right one)
  const side = st.split && !showBefore, bw = $('.before-wrap');
  bw.hidden = !side; $('.side-tag.after').hidden = !side;
  if (side) {
    const b = st.srcPreview, bc = $('#ed-before-cv');
    if (bc.width !== b.width || bc.height !== b.height) { bc.width = b.width; bc.height = b.height; }
    bc.getContext('2d').drawImage(b, 0, 0);
  }
  if (cv.width !== out.width || cv.height !== out.height) { cv.width = out.width; cv.height = out.height; }
  cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
  cv.getContext('2d').drawImage(out, 0, 0);
  cv.dataset.rendered = '1';
  marks(); redrawLocal();
  st.layout?.();
  syncTransform(showBefore);
  drawHistogram(cv); drawNavigator();
  cv.dataset.busy = '0';
}

// While a slider moves, draw a smaller picture (about 4x fewer pixels), then the full one 170 ms after it stops.
const LIVE = 900;
function drawLive() {
  if (!st) return Promise.resolve();
  st.fast = true; clearTimeout(st.fastT);
  st.fastT = setTimeout(() => { if (st) { st.fast = false; draw(); } }, 170);
  return draw();
}
function showBusy(text) {
  const stage = $('#ed-canvas')?.closest('.stage'); if (!stage) return;
  let el = $('#ed-busy');
  if (!el) { el = document.createElement('div'); el.id = 'ed-busy'; el.setAttribute('role', 'status'); el.innerHTML = '<i></i><span></span><b></b>'; stage.append(el); }
  el.querySelector('span').textContent = text; el.hidden = false;
}
const hideBusy = () => { const el = $('#ed-busy'); if (el) el.hidden = true; };

async function save() {
  if (!st) return;
  const { id, recipe, hist } = st;
  if (hist.push(clone(recipe))) undoUi();
  await setRecipe(id, clone(recipe));
}

// ---- undo / redo (this editor session) ----
function undoUi() {
  if (!st) return;
  $('#ed-undo').disabled = !st.hist.canUndo; $('#ed-redo').disabled = !st.hist.canRedo;
  refreshHistory();
}
async function restore(snap) {
  if (!snap || !st) return;
  cancelSelection();
  st.pending = null; st.pendingExpand = null; st.lmask = null;
  const turned = (snap.orient || 0) !== (st.recipe.orient || 0) || (snap.flip || null) !== (st.recipe.flip || null);
  st.recipe = { ...clone(snap), faces: turned ? snap.faces ?? null : st.recipe.faces };
  if (turned) { await applyOrient(); st.faceReady = findFaces(); }
  refreshControls(); undoUi();
  await redevelop(st);
  await draw();
  await setRecipe(st.id, clone(st.recipe));
}
const undo = () => restore(st?.hist.undo());
// a whole recipe (snapshot, reset, previous): like an undo step, then recorded as a new step
async function useRecipe(r) { if (!st) return; await restore(clone(r)); await save(); }
async function pickPreset(id) {
  if (!st) return;
  $('#ed-preset').value = presets.some(x => x.id === id) ? id : '';
  await $('#ed-preset').onchange(); refreshLeft();
}
// Lightroom "Previous": every colour and tone setting of the photo edited before this one (or the one on the left)
let lastEdited = null;
const PREVIOUS_GROUPS = ['light', 'wb', 'color', 'mixer', 'effects', 'detail', 'lens', 'look', 'skin'];
async function previousSettings() {
  if (!st) return;
  const ids = libraryOrder(), from = lastEdited && lastEdited !== st.id && photos.has(lastEdited) ? lastEdited : ids[ids.indexOf(st.id) - 1];
  const src = from && photos.get(from);
  if (!src) return toast('Tiada gambar sebelum ni untuk disalin.');
  await applySnippet(pickSettings(src.recipe, PREVIOUS_GROUPS));
  toast(`Setting disalin dari ${src.name} (boleh Undo).`);
}
async function resetAll() {
  if (!st) return;
  await useRecipe({ ...defaultRecipe(), faces: st.recipe.faces });
  syncDevelop(st.recipe); refreshLeft();
  toast('Semua edit gambar ni dibuang (boleh Undo).');
}
const redo = () => restore(st?.hist.redo());
function refreshControls() {
  const r = st.recipe;
  $('#ed-preset').value = presets.some(x => x.id === r.presetId) ? r.presetId : '';
  $('#ed-amount').value = Math.round((r.amount ?? 1) * 100);
  syncSkin(st);
  syncLocal(st);
  syncColor(r);
  syncDevelop(r);
  syncOutputs();
  showChoice(false); $('#ed-overlay').style.opacity = '1';
  renderFills();
  initCompose(); composeUi();
  layerUi();
}
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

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
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 50 ? 1 : 0; // the faint outer edge of a soft selection doesn't count
  return m;
}
const clearOverlay = () => { const ov = $('#ed-overlay'); ov.getContext('2d').clearRect(0, 0, ov.width, ov.height); };

// ---- generative fill ----
const toBlob = c => c.convertToBlob ? c.convertToBlob({ type: 'image/png' }) : new Promise(r => c.toBlob(r, 'image/png'));
const toDataUrl = b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });

async function generate() {
  const owner = st;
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
  if (owner !== st) return;

  const btn = $('#ed-generate');
  if (btn.disabled) return;
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Sedang jana…';
  try {
    const r = await sendFill({
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ modelId, prompt, image: await toDataUrl(await toBlob(img)), mask: await toDataUrl(maskPng) }),
    });
    const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
    if (!r.ok || !j.image) throw new Error(j.error || 'Gagal');
    // normalise the result to the crop size we sent
    const res = await createImageBitmap(await (await fetch(j.image)).blob());
    const pc = new OffscreenCanvas(sw, sh);
    pc.getContext('2d').drawImage(res, 0, 0, sw, sh); res.close();
    if (st !== owner) return;
    owner.pending = {
      box: { x: box.x / F.width, y: box.y / F.height, w: box.w / F.width, h: box.h / F.height },
      maskPng, patchPng: await toBlob(pc), prompt, modelId,
    };
    if (st !== owner) return;
    ov.style.opacity = '0';
    await draw();
    if (owner === st) showChoice(true);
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

let switching = false, destination = null;
async function changePhoto(id) {
  if (!st || !id) return;
  destination = id;
  if (switching) return;
  switching = true;
  try {
    while (st && destination && destination !== st.id) {
      const previous = st, target = destination;
      const photo = await getPhoto(target);
      if (st !== previous || !photo) break;
      if (destination !== target) continue;
      const images = await preparePhoto(photo);
      let adopted = false;
      try {
        if (st !== previous) break;
        if (destination !== target) continue;
        // Keep the previous frame visible until the edited next photo is ready.
        const rendered = await renderRecipe(images.preview, photo.recipe, 0);
        if (st !== previous) break;
        if (destination !== target) continue;
        const back = returnTo;
        if (!close()) break;
        adopted = true;
        await openEditor(target, { photo, images, rendered, back });
      } finally {
        if (!adopted) for (const image of new Set(Object.values(images))) image.close?.();
      }
    }
  } catch (error) {
    toast('Gagal buka gambar: ' + error.message, { error: true });
  } finally {
    switching = false;
    destination = null;
  }
}
// Putar 90°: the picture turns, so crop, AI fills and found faces (all in picture coordinates) start again.
async function turn(d, flipAxis = null) {
  if (!st) return;
  const r = st.recipe;
  if ((r.fills?.length || r.expand || r.heals?.length || r.removes?.length || r.masks?.length) && !confirm('Putar / flip akan buang AI Fill, Luaskan, tompok Buang dan mask pada gambar ni (boleh Undo). Teruskan?')) return;
  cancelSelection();
  const mine = st, o = (((r.orient || 0) + d) % 360 + 360) % 360;
  // a flip toggles; flipping both ways is a half turn
  let flip = r.flip || null;
  if (flipAxis) flip = flip === flipAxis ? null : flip ? null : flipAxis;
  const extra = flipAxis && r.flip && r.flip !== flipAxis ? 180 : 0;
  st.recipe = { ...r, orient: ((o + extra) % 360) || undefined, flip: flip || undefined, frame: null, expand: null, fills: [], faces: null, heals: [], removes: [], masks: [], blurSubject: null };
  st.pending = null; st.pendingExpand = null;
  if (!(await applyOrient(mine))) return;
  initCompose(); composeUi(); renderFills(); clearOverlay();
  await draw(); await save();
  st.faceReady = findFaces();
}
// rebuild the working pictures for st.recipe.orient (after a turn, or an undo across one)
async function applyOrient(mine = st) {
  const o = st.recipe.orient || 0, fl = st.recipe.flip || null, key = `${o}|${fl}`;
  if (st.orientNow === key && st.full) return true;
  const full = await orientImage(st.srcFull, o, fl), base = await orientImage(st.srcPreview, o, fl);
  if (st !== mine) return false;
  for (const b of new Set([st.full, st.preview, st.basePreview])) if (b !== st.srcFull && b !== st.srcPreview) b?.close?.();
  st.full = full; st.basePreview = st.preview = base; st.aspect = base.width / base.height; st.orientNow = key;
  await redevelop(st);
  const cv = $('#ed-canvas'), ov = $('#ed-overlay');
  cv.width = ov.width = st.preview.width; cv.height = ov.height = st.preview.height;
  $('#dimensions').textContent = sizeText(st);
  return true;
}

// A preset of your own picked in the Warna tab: only its setting groups change.
async function applySnippet(snip) {
  if (!st) return;
  st.recipe = applySettings(st.recipe, snip);
  refreshControls();
  await redevelop(st); await draw(); await save();
}
export const closeEditor = () => close(true); // quiet: another view is opening
function close(quiet = false) {
  if (!st) {
    delete $('#editor').dataset.photo;
    $('#editor').hidden = true;
    $('#nav-editor').classList.remove('on');
    return true;
  }
  if ((st.pending || st.pendingExpand) && !confirm('Keluar tanpa menerima hasil AI ini?')) return false;
  cancelSelection();
  document.removeEventListener('keys-changed', loadModels);
  if (st.hist.push(clone(st.recipe))) setRecipe(st.id, clone(st.recipe));
  if (st.hist.steps.length > 1) lastEdited = st.id;
  for (const url of st.urls || []) URL.revokeObjectURL(url);
  delete $('#editor').dataset.photo;
  $('#nav-editor').classList.remove('on');
  $('#nav-photos').classList.add('on');
  $('#view-title').textContent = 'Gambar';
  st.resizeObserver?.disconnect();
  st.closed = true;
  for (const b of new Set([st.full, st.preview, st.basePreview, st.srcFull, st.srcPreview])) b?.close?.();
  st = null;
  $('#editor').hidden = true; $('#editor').innerHTML = '';
  document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKeyUp);
  const back = returnTo; returnTo = null;
  if (back && !quiet && !switching) document.dispatchEvent(new CustomEvent('editor-back', { detail: back })); // e.g. back to the album
  return true;
}
// Lightroom-style keys (shown in the bar under the picture)
const TAB_KEYS = { d: 'develop', r: 'compose', q: 'heal', m: 'mask', k: 'skin', w: 'color' };
function onKey(e) {
  if (!st || $('#settings').open || document.querySelector('dialog[open]') || e.target.matches('textarea, input[type=text], input[type=search], input[type=number], select')) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 'c' && !getSelection()?.toString()) { e.preventDefault(); return quickCopy(); }
  if (mod && k === 'v') { e.preventDefault(); return pasteSettings(); }
  if (mod && k === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
  if (mod && k === 'y') { e.preventDefault(); return redo(); }
  if (mod && (k === '=' || k === '+')) { e.preventDefault(); return st.zoomBy?.(20); }
  if (mod && k === '-') { e.preventDefault(); return st.zoomBy?.(-20); }
  if (mod && k === '0') { e.preventDefault(); st.zoomed = false; return st.zoomTo?.('fit'); }
  if (mod || e.altKey) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { // next / previous photo, also while a slider has focus
    e.preventDefault();
    if (e.repeat && e.timeStamp - st.lastArrow < 110) return;
    st.lastArrow = e.timeStamp;
    const current = destination || st.id;
    const ids = navOrder(current), i = ids.indexOf(current), to = ids[i + (e.key === 'ArrowRight' ? 1 : -1)];
    if (to) changePhoto(to); return;
  }
  if (e.key === 'Escape') return st.cancelLocal?.() || st.cancelFill?.() || st.cancelLayer?.() || cancelSelection() || close();
  if (e.target.matches('input')) return; // a focused slider keeps its own keys
  if (k === 'g') return close();
  if (e.key === '\\' && !e.repeat) return setBefore(true);
  if (k === 'z') return st.zoomToggle?.();
  if (k === 'y') return setSplit(!st.split);
  if (TAB_KEYS[k]) return setTab(TAB_KEYS[k]);
  if (k === '[' || k === ']') {
    const d = k === ']' ? 1 : -1, sl = st.tab === 'fill' ? $('#ed-brush') : st.tab === 'layer' ? $('#ly-brush') : null;
    if (sl) { sl.value = +sl.value + d * 10; sl.dispatchEvent(new Event('input')); return; }
    return document.dispatchEvent(new CustomEvent('brush-size', { detail: d }));
  }
  if (k === 'p' || k === 'x' || k === 'u') {
    const pick = { p: 'keep', x: 'reject', u: null }[k];
    setPick([st.id], pick); $('#favorite').classList.toggle('on', pick === 'keep');
    return toast({ keep: 'Ditanda simpan', reject: 'Ditanda buang', null: 'Tanda dibuang' }[pick]);
  }
  if (/^[0-5]$/.test(k)) { setRating([st.id], +k); return toast(+k ? `${'★'.repeat(+k)} ${k} bintang` : 'Bintang dibuang'); }
}
function onKeyUp(e) { if (e.key === '\\') setBefore(false); }
function setSplit(on) {
  st.split = on; localStorage.setItem('fotolab.split', on ? '1' : '0');
  $('#ed-split').classList.toggle('on', on);
  if (on && st.before) setBefore(false); else draw();
}
function setBefore(on) {
  if (on) cancelSelection();
  st.before = on;
  $('#ed-before').classList.toggle('on', on); $('#ed-after').classList.toggle('on', !on);
  $('#ed-tag').textContent = on ? 'SEBELUM' : 'SELEPAS';
  draw(on);
}
function setTab(t, background = false) {
  if (t !== st.tab) {
    st.cancelLocal?.();
    st.cancelLayer?.();
    st.cancelFill?.();
    cancelSelection();
  }
  st.tab = t;
  $('#panel-title').textContent = background ? 'Buang latar' : {develop:'Develop', color:'Warna', skin:'Retouch kulit', heal:'Buang objek', mask:'Mask (edit terpilih)', compose:'Komposisi', fill:'AI Fill', layer:'Layer'}[t];
  $('#ed-reset').hidden = t !== 'color';
  $('#ed-keys').hidden = !['compose','fill','layer'].includes(t);
  $('#ed-bg').classList.toggle('on', background);
  $('#panel-layer').classList.toggle('background-only', background);
  if (t !== 'layer') st.lmode = 'move';
  for (const k of ['develop', 'color', 'skin', 'heal', 'mask', 'compose', 'fill', 'layer']) {
    $(`#tab-${k}`).classList.toggle('on', k === t && !background);
    $(`#tab-${k}`).setAttribute('aria-selected', String(k === t));
    $(`#panel-${k}`).hidden = k !== t;
  }
  $('#ed-overlay').hidden = t !== 'fill';
  $('#ed-canvas').classList.toggle('movable', t === 'compose');
  if (['skin', 'mask', 'fill', 'compose', 'heal'].includes(t)) st.faceReady ??= findFaces();
  if (t === 'compose') composeUi();
  if (t === 'layer') layerUi();
  $('#ed-canvas').classList.toggle('layering', t === 'layer');
  draw();
}

function wire() {
  $('#ed-back').onclick = $('#ed-done').onclick = () => close();
  document.addEventListener('keydown', onKey); document.addEventListener('keyup', onKeyUp);
  $('#ed-before').onclick = () => setBefore(true);
  $('#ed-undo').onclick = undo; $('#ed-redo').onclick = redo;
  $('#ed-after').onclick = () => setBefore(false);
  $('#ed-split').onclick = () => setSplit(!st.split);
  st.split = localStorage.getItem('fotolab.split') === '1'; $('#ed-split').classList.toggle('on', st.split);
  for (const k of ['develop', 'color', 'skin', 'heal', 'mask', 'compose', 'fill', 'layer']) $(`#tab-${k}`).onclick = () => setTab(k);
  $('#ed-keys').hidden = true;
  $('#tab-develop').classList.add('on');
  wireLayers({ st: () => st, draw: () => draw(), save, useRecipe });
  wireDevelop({ st: () => st, draw: () => drawLive(), save });
  wireSkin(st, { draw: () => draw(), save });
  wireLocal(st, { draw: () => draw(), save });
  $('#ed-keys').onclick = async () => {
    const { openSettings } = await import('./settings-ui.js');
    await openSettings();
  };
  $('#ed-pointer').onclick = () => { setTab('layer'); $('#ly-cursor').click(); };
  $('#ed-bg').onclick = () => { setTab('layer', true); selectBase(); };
  $('#ed-remove').onclick = () => {
    $('#ed-prompt').value = 'Buang objek yang ditanda dan sambungkan latar sekeliling.';
  };
  wireCompose();
  const colorChanged = async () => {
    st.recipe.presetId = $('#ed-preset').value || null;
    st.recipe.amount = +$('#ed-amount').value / 100;
    syncColor(st.recipe); syncOutputs(); save(); await draw();
  };
  $('#ed-preset').onchange = colorChanged;
  $('#ed-amount').oninput = () => { st.recipe.amount = +$('#ed-amount').value / 100; syncOutputs(); drawLive(); };
  $('#ed-amount').onchange = colorChanged;
  $('#ed-brush').oninput = () => { syncOutputs(); flashBrush(+$('#ed-brush').value / 2, st.erase); };
  $('#ed-erase').onclick = () => { st.erase = !st.erase; $('#ed-erase').classList.toggle('erase-on', st.erase); };
  $('#ed-clear').onclick = clearOverlay;
  $('#ed-generate').onclick = generate;
  $('#ed-accept').onclick = accept;
  $('#ed-retry').onclick = async () => { await cancel(); generate(); };
  $('#ed-cancel').onclick = cancel;
  const ov = $('#ed-overlay');
  $('#fill-lasso').onclick = e => {
    st.fillLasso = !st.fillLasso;
    ov.classList.toggle('brushing', !st.fillLasso);
    hideBrush();
    e.currentTarget.setAttribute('aria-pressed', String(st.fillLasso));
  };
  st.cancelFill = wireLasso(ov, () => st?.tab === 'fill' && st.fillLasso && !st.before && !st.pending,
    points => paintLasso(ov, points, st.erase, 'rgba(255,60,60,0.55)'));
  let last = null;
  ov.onpointerdown = e => { if (st.pending) return; ov.setPointerCapture(e.pointerId); last = paintAt(e, null); };
  ov.onpointermove = e => { brushAt(e, +$('#ed-brush').value / 2, st.erase); if (last) last = paintAt(e, last); };
  ov.onpointerleave = () => hideBrush();
  ov.classList.add('brushing');
  ov.onpointerup = ov.onpointercancel = () => { last = null; };
}

// size of the original (what export gives), and the proxy being edited
export function sizeText(s) {
  const p = photos.get(s.id), o = s.recipe?.orient === 90 || s.recipe?.orient === 270, w = p?.w && (o ? p.h : p.w), h = p?.h && (o ? p.w : p.h);
  return w && h && w !== s.full.width ? `${w} × ${h} px · proxy ${s.full.width} × ${s.full.height}` : `${s.full.width} × ${s.full.height} px`;
}
export const isOpen = () => !!st && photos.has(st.id);

// ---- komposisi: crop and AI expansion ----
// recipe shown everywhere outside the AI Fill tab, including what is waiting for Terima
function effective() {
  let r = st.pending ? { ...st.recipe, fills: [...st.recipe.fills, st.pending] } : st.recipe;
  if (st.pendingExpand) r = { ...r, frame: st.pendingExpand.frame, expand: st.pendingExpand };
  return r;
}
const sameFrame = (a, b) => !!a && !!b && ['x', 'y', 'w', 'h'].every(k => Math.abs(a[k] - b[k]) < 1e-6);
const ratioOf = label => RATIOS.find(r => r[0] === label)?.[1] ?? null;
const faces = () => st.recipe.faces || [];

function initCompose() {
  const f = st.recipe.frame, a = st.aspect;
  const c = { mode: f && isExpand(f) ? 'expand' : 'crop', ratio: 'Asal', size: 1, pos: 0.5, draft: null };
  if (f) {
    const fa = frameAspect(a, f);
    c.ratio = RATIOS.slice(1).reduce((b, r) => (Math.abs(Math.log(r[1] / fa)) < Math.abs(Math.log(ratioOf(b) / fa)) ? r[0] : b), '1:1');
    if (c.mode === 'crop') c.size = Math.min(1, f.w / cropFrame(a, ratioOf(c.ratio), faces(), 1).w);
    else { c.draft = f; c.pos = f.w > 1 ? -f.x / (f.w - 1) : f.h > 1 ? -f.y / (f.h - 1) : 0.5; }
  }
  st.compose = c;
}

function composeUi() {
  const c = st.compose;
  for (const b of $('#ed-ratios').children) b.className = b.dataset.r === c.ratio ? 'on' : '';
  $('#ed-mode-crop').classList.toggle('on', c.mode === 'crop');
  $('#ed-mode-expand').classList.toggle('on', c.mode === 'expand');
  $('#ed-crop-box').hidden = c.mode !== 'crop';
  $('#ed-expand-box').hidden = c.mode !== 'expand';
  $('#ed-size').value = Math.round(c.size * 100); $('#ed-size-out').textContent = `${Math.round(c.size * 100)}%`;
  $('#ed-size').disabled = $('#ed-crop-auto').disabled = c.ratio === 'Asal';
  $('#ed-pos').value = Math.round(c.pos * 100);
  $('#ed-rotate').value = st.recipe.rotate || 0; $('#ed-rotate-out').textContent = `${st.recipe.rotate || 0}°`;
  const can = !!c.draft && isExpand(c.draft);
  $('#ed-expand-note').hidden = can;
  $('#ed-pos').disabled = !can;
  $('#ed-expand-gen').disabled = !can;
  const choosing = !!st.pendingExpand;
  $('#ed-expand-gen').hidden = choosing;
  for (const b of ['#ed-expand-accept', '#ed-expand-retry', '#ed-expand-cancel']) $(b).hidden = !choosing;
}

// apply the current ratio / mode / size: a crop goes straight into the recipe, an expansion waits for the AI
function applyCompose({ keepCentre = false } = {}) {
  const c = st.compose, r = ratioOf(c.ratio);
  st.pendingExpand = null;
  if (c.mode === 'crop') {
    if (!r) { st.recipe.frame = null; st.recipe.expand = null; }
    else {
      let f = cropFrame(st.aspect, r, faces(), c.size);
      const old = st.recipe.frame;
      if (keepCentre && old && !isExpand(old)) f = moveFrame(f, old.x + old.w / 2 - (f.x + f.w / 2), old.y + old.h / 2 - (f.y + f.h / 2));
      st.recipe.frame = f; st.recipe.expand = null;
    }
    save();
  } else {
    c.draft = r ? expandFrame(st.aspect, r, c.pos) : null;
  }
  composeUi(); draw();
}

async function composeView() {
  const P = st.preview, c = st.compose;
  // dragging the crop box only moves the box: the picture under it is rendered once and kept until the drag ends
  const keep = st.cropHold && st.cropBase?.src === P && st.cropBase.rot === (st.recipe.rotate || 0);
  const base = keep ? st.cropBase.cv : await renderRecipe(P, { ...st.recipe, fills: effective().fills, frame: null, expand: null, layers: null }, 0);
  if (st.cropHold && !keep) st.cropBase = { src: P, rot: st.recipe.rotate || 0, cv: base };
  if (c.mode === 'expand') {
    const f = c.draft;
    if (!f) return base;
    if (st.pendingExpand) return renderRecipe(P, effective(), 0);
    if (st.recipe.expand && sameFrame(st.recipe.frame, f)) return renderRecipe(P, st.recipe, 0);
    const { w, h } = framedSize(P.width, P.height, f, 0);
    const out = new OffscreenCanvas(w, h), g = out.getContext('2d');
    g.fillStyle = '#26262E'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#3A3A46'; g.lineWidth = Math.max(2, w / 150);
    for (let i = -h; i < w; i += w / 25) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); }
    g.drawImage(base, Math.round((-f.x / f.w) * w), Math.round((-f.y / f.h) * h));
    return out;
  }
  const f = st.recipe.frame && !isExpand(st.recipe.frame) ? st.recipe.frame : null;
  if (!f) return base;
  const out = new OffscreenCanvas(base.width, base.height), g = out.getContext('2d');
  g.drawImage(base, 0, 0);
  const x = f.x * base.width, y = f.y * base.height, w = f.w * base.width, h = f.h * base.height;
  g.fillStyle = 'rgba(0,0,0,0.6)';
  g.beginPath(); g.rect(0, 0, base.width, base.height); g.rect(x, y, w, h); g.fill('evenodd');
  g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1;
  for (const k of [1, 2]) {
    g.beginPath(); g.moveTo(x + (w * k) / 3, y); g.lineTo(x + (w * k) / 3, y + h); g.moveTo(x, y + (h * k) / 3); g.lineTo(x + w, y + (h * k) / 3); g.stroke();
  }
  g.strokeStyle = '#fff'; g.lineWidth = Math.max(2, base.width / 400); g.strokeRect(x, y, w, h);
  return out;
}

async function generateExpand() {
  const owner = st, c = st.compose, f = c.draft;
  if (!f || !isExpand(f)) return;
  const modelId = $('#ed-model2').value;
  if (!modelId) return toast('Tiada model aktif. Isi API key dalam Tetapan (⚙).', { error: true });
  let F = st.full;
  const rot = st.recipe.rotate || 0;
  if (rot) { // the AI must see the straightened photo, as the final render does
    const r = new OffscreenCanvas(F.width, F.height), rg = r.getContext('2d'), k = rotateFill(F.width, F.height, rot);
    rg.translate(F.width / 2, F.height / 2); rg.rotate((rot * Math.PI) / 180); rg.scale(k, k); rg.drawImage(F, -F.width / 2, -F.height / 2);
    F = r;
  }
  const { w, h } = framedSize(F.width, F.height, f, 1024);
  const ox = Math.round((-f.x / f.w) * w), oy = Math.round((-f.y / f.h) * h);
  const pw = Math.round(w / f.w), ph = Math.round(h / f.h);
  const img = new OffscreenCanvas(w, h), g = img.getContext('2d');
  g.filter = 'blur(24px)'; g.drawImage(F, 0, 0, w, h); g.filter = 'none';   // rough colours as a hint for the new area
  g.drawImage(F, ox, oy, pw, ph);
  const mc = new OffscreenCanvas(w, h), mg = mc.getContext('2d');
  mg.fillStyle = '#fff'; mg.fillRect(0, 0, w, h); mg.fillStyle = '#000'; mg.fillRect(ox, oy, pw, ph);
  const user = $('#ed-expand-prompt').value.trim();
  const prompt = 'Extend the photo naturally into the white masked area (outpainting): continue the scene, lighting, perspective and grain seamlessly, do not add text or frames.' + (user ? ` ${user}` : '');
  const btn = $('#ed-expand-gen');
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Sedang jana…';
  try {
    const r = await sendFill({
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ modelId, prompt, image: await toDataUrl(await toBlob(img)), mask: await toDataUrl(await toBlob(mc)) }),
    });
    const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
    if (!r.ok || !j.image) throw new Error(j.error || 'Gagal');
    if (!st || st.compose.draft !== f) return; // closed or moved meanwhile
    const res = await createImageBitmap(await (await fetch(j.image)).blob());
    const pc = new OffscreenCanvas(w, h);
    pc.getContext('2d').drawImage(res, 0, 0, w, h); res.close();
    if (owner !== st) return;
    owner.pendingExpand = { frame: f, patchPng: await toBlob(pc), prompt: user, modelId };
  } catch (e) {
    toast(e.message, { error: true });
  } finally {
    if (st) { btn.textContent = 'Generate'; composeUi(); draw(); }
  }
}

function wireCompose() {
  $('#ed-ratios').onclick = e => { const b = e.target.closest('button'); if (b) { st.compose.ratio = b.dataset.r; applyCompose(); } };
  $('#ed-mode-crop').onclick = () => { st.compose.mode = 'crop'; applyCompose(); };
  $('#ed-mode-expand').onclick = () => { st.compose.mode = 'expand'; applyCompose(); };
  $('#ed-crop-auto').onclick = () => applyCompose();
  $('#ed-size').onpointerdown = () => { st.cropHold = true; };
  $('#ed-size').onchange = () => { st.cropHold = false; st.cropBase = null; };
  $('#ed-size').oninput = () => { st.compose.size = +$('#ed-size').value / 100; applyCompose({ keepCentre: true }); };
  $('#ed-pos').oninput = () => { st.compose.pos = +$('#ed-pos').value / 100; applyCompose(); };
  $('#ed-expand-gen').onclick = generateExpand;
  const rotated = debounce(() => { if (st) { draw(); save(); } }, 80);
  $('#ed-turn-left').onclick = () => turn(-90);
  $('#ed-turn-right').onclick = () => turn(90);
  $('#ed-flip-h').onclick = () => turn(0, 'h');
  $('#ed-flip-v').onclick = () => turn(0, 'v');
  $('#ed-straighten').onclick = async () => {
    const src = st.preview, k = Math.min(1, 900 / Math.max(src.width, src.height)), c = new OffscreenCanvas(Math.round(src.width * k), Math.round(src.height * k)), g = c.getContext('2d');
    g.drawImage(src, 0, 0, c.width, c.height);
    const deg = Math.max(-10, Math.min(10, autoStraighten(g.getImageData(0, 0, c.width, c.height))));
    if (!deg && !st.recipe.rotate) return toast('Gambar ni dah lurus, atau tiada garisan lurus yang jelas.');
    $('#ed-rotate').value = deg; $('#ed-rotate').oninput(); $('#ed-rotate').onchange?.();
    toast(deg ? `Diluruskan ${deg > 0 ? '+' : ''}${deg}°. Boleh laras lagi dengan slider.` : 'Gambar ni dah lurus.');
  };
  $('#ed-straighten-0').onclick = () => { $('#ed-rotate').value = 0; $('#ed-rotate').oninput(); $('#ed-rotate').onchange?.(); };
  $('#ed-rotate').oninput = () => { st.recipe.rotate = +$('#ed-rotate').value || 0; $('#ed-rotate-out').textContent = `${st.recipe.rotate}°`; rotated(); };
  $('#ed-expand-retry').onclick = () => { st.pendingExpand = null; generateExpand(); };
  $('#ed-expand-cancel').onclick = () => { st.pendingExpand = null; composeUi(); draw(); };
  $('#ed-expand-accept').onclick = async () => {
    const pe = st.pendingExpand; if (!pe) return;
    st.recipe.frame = pe.frame; st.recipe.expand = { patchPng: pe.patchPng, prompt: pe.prompt, modelId: pe.modelId };
    st.pendingExpand = null; composeUi(); await draw(); await save();
  };
  $('#ed-compose-reset').onclick = async () => {
    st.recipe.frame = null; st.recipe.expand = null; st.recipe.rotate = 0; st.pendingExpand = null;
    initCompose(); composeUi(); await draw(); await save();
  };
  // drag: move the crop box, or the photo inside the bigger canvas
  const cv = $('#ed-canvas');
  let last = null;
  const release = () => { if (!st) return; const was = st.cropHold; st.cropHold = false; st.cropBase = null; if (was && st.tab === 'compose') draw(); };
  cv.onpointerdown = e => { if (st.tab !== 'compose' || st.pendingExpand) return; cv.setPointerCapture(e.pointerId); last = { x: e.clientX, y: e.clientY }; st.cropHold = true; };
  cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release);
  cv.onpointermove = e => {
    if (!last) return;
    const r = cv.getBoundingClientRect(), dx = (e.clientX - last.x) / r.width, dy = (e.clientY - last.y) / r.height;
    last = { x: e.clientX, y: e.clientY };
    const c = st.compose;
    if (c.mode === 'crop' && st.recipe.frame && !isExpand(st.recipe.frame)) st.recipe.frame = moveFrame(st.recipe.frame, dx, dy);
    else if (c.mode === 'expand' && c.draft && isExpand(c.draft)) {
      c.draft = moveFrame(c.draft, -dx * c.draft.w, -dy * c.draft.h);
      c.pos = c.draft.w > 1 ? -c.draft.x / (c.draft.w - 1) : -c.draft.y / (c.draft.h - 1);
      composeUi();
    } else return;
    draw();
  };
  cv.onpointerup = cv.onpointercancel = () => { if (last && st.compose.mode === 'crop') save(); last = null; };
}
