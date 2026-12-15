// Editor tab "Develop": the basic panel. RAW photos whose original is on disk are developed from the real
// 16-bit data (a preview-sized copy is kept in memory); others are developed from their 8-bit pixels.
import { $ } from './ui.js';
import { icon } from './icons.js';
import { DEVELOP_DEFAULTS, downscaleLinear, isDefaultDevelop } from './core/develop-raw.js';
import { loadLinear, developBitmap } from './raw-source.js';
import { orientImage } from './render-browser.js';

export const SLIDERS = [
  ['Cahaya', [['exposure', 'Exposure', -5, 5, 0.05], ['contrast', 'Contrast'], ['highlights', 'Highlights'], ['shadows', 'Shadows'], ['whites', 'Whites'], ['blacks', 'Blacks']]],
  ['Warna', [['temp', 'Temp'], ['tint', 'Tint'], ['vibrance', 'Vibrance'], ['saturation', 'Saturation']]],
  ['Detail', [['sharpen', 'Sharpening', 0, 100], ['noise', 'Noise', 0, 100]]],
  ['Lensa', [['distortion', 'Herotan (lengkung)'], ['vignette', 'Bucu gelap']]],
];
const ALL = SLIDERS.flatMap(([, s]) => s);
const fmt = (k, v) => (k === 'exposure' ? `${v > 0 ? '+' : ''}${Number(v).toFixed(2)}` : `${v > 0 ? '+' : ''}${v}`);

export const developPanelHtml = `
<section class="ed-panel" id="panel-develop">
  <p class="dev-src" id="ed-dev-src"></p>
  ${SLIDERS.map(([group, list]) => `<h3>${group}</h3>` + list.map(([k, label, min = -100, max = 100, step = 1]) =>
    `<label class="slider"><span>${label} <output id="dev-${k}-out">0</output></span><input id="dev-${k}" type="range" min="${min}" max="${max}" step="${step}" value="0"></label>`).join('')).join('')}
  <p class="dim" id="ed-dev-legacy" hidden>Gambar ni ada pelarasan dari versi lama. Set semula untuk buang.</p>
  <button id="ed-dev-reset" class="outline">${icon('rotate-ccw')} Set semula Develop</button>
</section>`;

export function syncDevelop(recipe) {
  const d = recipe.develop || DEVELOP_DEFAULTS;
  for (const [k] of ALL) { $(`#dev-${k}`).value = d[k] || 0; $(`#dev-${k}-out`).textContent = fmt(k, d[k] || 0); }
  const a = recipe.adjustments;
  $('#ed-dev-legacy').hidden = !(a && Object.values(a).some(Boolean));
}

function sourceLabel(st, p) {
  const el = $('#ed-dev-src'); if (!el) return;
  el.classList.remove('ok', 'warn');
  if (p.linked) {
    el.textContent = st.fromOriginal ? `Fail asal dari folder ${p.source?.folder || ''} (tak diubah).` : 'Fail asal tak dijumpai (dialih atau drive dicabut). Guna pratonton katalog. Cari semula dalam Tetapan → Katalog.';
    if (st.fromOriginal) el.classList.add('ok'); else el.classList.add('warn');
    return;
  }
  if (!p.raw) { el.textContent = 'JPEG / PNG: dilaras dari piksel 8-bit.'; return; }
  if (st.lin) { el.textContent = `RAW asal dari cakera · ${p.meta?.model || 'kamera'}`; el.classList.add('ok'); return; }
  if (st.linLoading) { el.textContent = 'Membaca fail RAW asal…'; return; }
  el.textContent = p.source?.path ? 'Fail RAW asal tak dijumpai (dialih atau drive dicabut). Guna salinan pratonton.' : 'RAW: guna salinan yang dibuat masa import.';
  if (p.source?.path) el.classList.add('warn');
}

// Start reading the RAW original in the background; when it arrives the preview switches to it.
export async function loadDevelopSource(st, p, PREVIEW, draw) {
  st.basePreview = st.preview;
  sourceLabel(st, p);
  if (!p.raw || !p.source?.path) return;
  st.linLoading = true; sourceLabel(st, p);
  const half = p.w > 0 && PREVIEW * 2.2 <= Math.max(p.w, p.h);
  const lin = await loadLinear(p, { half });
  if (st.closed) return;
  st.linLoading = false;
  if (lin) {
    st.fullW = p.w || lin.w;
    st.lin = downscaleLinear(lin.data, lin.w, lin.h, PREVIEW);
    await redevelop(st);
    await draw();
  }
  sourceLabel(st, p);
}

// Re-run develop on the cached RAW preview; the newest request wins.
export async function redevelop(st) {
  if (!st.lin) return;
  const my = st.devSeq = (st.devSeq || 0) + 1;
  let bmp = await developBitmap(st.lin, st.recipe.develop, 0, st.fullW);
  if (st.recipe.orient) { const t = await orientImage(bmp, st.recipe.orient); bmp.close(); bmp = t; }
  if (st.closed || my !== st.devSeq) { bmp.close(); return; }
  if (st.preview !== st.basePreview) st.preview.close?.();
  st.preview = bmp;
}

export function wireDevelop({ st, draw, save }) {
  let busy = false, again = false;
  const update = async () => {
    if (busy) { again = true; return; }
    busy = true;
    try { do { again = false; await redevelop(st()); await draw(); } while (again && st()); }
    finally { busy = false; }
  };
  for (const [k] of ALL) {
    const field = $(`#dev-${k}`);
    field.oninput = () => {
      const s = st(); if (!s) return;
      s.recipe.develop = { ...(s.recipe.develop || DEVELOP_DEFAULTS), [k]: +field.value };
      if (isDefaultDevelop(s.recipe.develop)) s.recipe.develop = null;
      $(`#dev-${k}-out`).textContent = fmt(k, +field.value);
      update();
    };
    field.onchange = () => save();
    field.ondblclick = () => { field.value = 0; field.oninput(); save(); }; // double-click a slider: back to 0
  }
  $('#ed-dev-reset').onclick = async () => {
    const s = st(); if (!s) return;
    s.recipe.develop = null; s.recipe.adjustments = null;
    syncDevelop(s.recipe);
    await update(); await save();
  };
}
