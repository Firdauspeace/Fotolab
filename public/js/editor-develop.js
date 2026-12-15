// Editor tab "Develop": the basic panel. RAW photos whose original is on disk are developed from the real
// 16-bit data (a preview-sized copy is kept in memory); others are developed from their 8-bit pixels.
import { $ } from './ui.js';
import { icon } from './icons.js';
import { DEVELOP_DEFAULTS, downscaleLinear, isDefaultDevelop } from './core/develop-raw.js';
import { loadLinear, developBitmap } from './raw-source.js';
import { orientImage } from './render-browser.js';
import { personMask } from './segment.js';
import { toast } from './ui.js';

const MIX = [['Red', 'Merah', '#e5484d'], ['Orange', 'Oren', '#f76b15'], ['Yellow', 'Kuning', '#ffc53d'], ['Green', 'Hijau', '#46a758'], ['Aqua', 'Aqua', '#12a594'], ['Blue', 'Biru', '#3e63dd'], ['Purple', 'Ungu', '#8e4ec6'], ['Magenta', 'Magenta', '#d6409f']];
const HUE_TRACK = 'linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)';
// sections: [title, open?, sliders [key path, label, min, max, step, track]]
export const SLIDERS = [
  ['Cahaya', true, [['exposure', 'Exposure', -5, 5, 0.05], ['contrast', 'Contrast'], ['highlights', 'Highlights'], ['shadows', 'Shadows'], ['whites', 'Whites'], ['blacks', 'Blacks']]],
  ['Warna', true, [['temp', 'Temp'], ['tint', 'Tint'], ['vibrance', 'Vibrance'], ['saturation', 'Saturation']]],
  ['Pencampur warna (HSL)', false, ['hue', 'sat', 'lum'].flatMap(m => MIX.map(([c, l, col]) => [`hsl.${m}.${c}`, l, -100, 100, 1, col, m]))],
  ['Color grading', false, [
    ...[['shadow', 'Bayang (shadows)'], ['mid', 'Tengah (midtones)'], ['highlight', 'Cerah (highlights)'], ['global', 'Keseluruhan']].flatMap(([k, l]) =>
      [[`grading.${k}Hue`, `${l} · warna`, 0, 360, 1, HUE_TRACK], [`grading.${k}Sat`, `${l} · kekuatan`, 0, 100]]),
    ['grading.balance', 'Imbangan bayang / cerah']]],
  ['Kesan', false, [['texture', 'Texture'], ['clarity', 'Clarity'], ['dehaze', 'Dehaze'], ['pvignette', 'Vignette'], ['grain', 'Grain', 0, 100], ['grainSize', 'Saiz grain', 0, 100], ['lensBlur', 'Lens blur (kabur latar)', 0, 100]]],
  ['Detail', false, [['sharpen', 'Sharpening', 0, 100], ['noise', 'Noise (kecerahan)', 0, 100], ['colorNoise', 'Noise warna', 0, 100]]],
  ['Optik', false, [['distortion', 'Herotan (lengkung)'], ['vignette', 'Bucu gelap lensa'], ['ca', 'Chromatic aberration'], ['defringe', 'Buang fringe ungu / hijau', 0, 100]]],
  ['Geometri', false, [['perspV', 'Perspektif menegak'], ['perspH', 'Perspektif mendatar']]],
];
const ALL = SLIDERS.flatMap(([, , s]) => s);
const id = k => k.replace(/\./g, '-');
const fmt = (k, v) => (k === 'exposure' ? `${v > 0 ? '+' : ''}${Number(v).toFixed(2)}` : /Hue$/.test(k) ? `${v}°` : `${v > 0 && !/Sat$|grain|noise|Noise|sharpen|defringe|lensBlur/.test(k) ? '+' : ''}${v}`);
const getPath = (d, k) => k.split('.').reduce((o, p) => o?.[p], d) || 0;
function setPath(d, k, v) {
  const [a, b, c] = k.split('.');
  if (!b) return { ...d, [a]: v };
  if (!c) return { ...d, [a]: { ...(d[a] || {}), [b]: v } };
  return { ...d, [a]: { ...(d[a] || {}), [b]: { ...(d[a]?.[b] || {}), [c]: v } } };
}
const slider = ([k, label, min = -100, max = 100, step = 1, track, mix]) => `<label class="slider${mix ? ` mix mix-${mix}` : ''}"${mix && mix !== 'hue' ? ' hidden' : ''}><span>${label} <output id="dev-${id(k)}-out">0</output></span><input id="dev-${id(k)}" data-k="${k}" type="range" min="${min}" max="${max}" step="${step}" value="0"${track ? ` style="--track:${track}" class="tracked"` : ''}></label>`;

export const developPanelHtml = `
<section class="ed-panel" id="panel-develop">
  <p class="dev-src" id="ed-dev-src"></p>
  ${SLIDERS.map(([group, open, list]) => `<details class="dev-sec"${open ? ' open' : ''}><summary>${group}</summary>${group.startsWith('Pencampur') ? '<div class="seg mix-seg"><button data-m="hue" class="on">Hue</button><button data-m="sat">Saturation</button><button data-m="lum">Luminance</button></div>' : ''}${list.map(slider).join('')}</details>`).join('')}
  <p class="dim" id="ed-dev-legacy" hidden>Gambar ni ada pelarasan dari versi lama. Set semula untuk buang.</p>
  <button id="ed-dev-reset" class="outline">${icon('rotate-ccw')} Set semula Develop</button>
</section>`;

export function syncDevelop(recipe) {
  const d = recipe.develop || DEVELOP_DEFAULTS;
  for (const [k] of ALL) { const v = getPath(d, k); $(`#dev-${id(k)}`).value = v; $(`#dev-${id(k)}-out`).textContent = fmt(k, v); }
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
  if (st.recipe.orient || st.recipe.flip) { const t = await orientImage(bmp, st.recipe.orient, st.recipe.flip); bmp.close(); bmp = t; }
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
    const field = $(`#dev-${id(k)}`);
    field.oninput = () => {
      const s = st(); if (!s) return;
      s.recipe.develop = setPath(s.recipe.develop || { ...DEVELOP_DEFAULTS }, k, +field.value);
      if (isDefaultDevelop(s.recipe.develop)) s.recipe.develop = null;
      $(`#dev-${id(k)}-out`).textContent = fmt(k, +field.value);
      if (k === 'lensBlur' && +field.value && !s.recipe.blurSubject) findSubject(s, update);
      update();
    };
    field.onchange = () => save();
    field.ondblclick = () => { field.value = 0; field.oninput(); save(); }; // double-click a slider: back to 0
  }
  $('#panel-develop .mix-seg').onclick = e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    for (const x of $('#panel-develop .mix-seg').children) x.classList.toggle('on', x === b);
    for (const l of document.querySelectorAll('#panel-develop .slider.mix')) l.hidden = !l.classList.contains(`mix-${b.dataset.m}`);
  };
  $('#ed-dev-reset').onclick = async () => {
    const s = st(); if (!s) return;
    s.recipe.develop = null; s.recipe.adjustments = null;
    syncDevelop(s.recipe);
    await update(); await save();
  };
}

// Lens blur needs to know what stays sharp: the people in the photo (found once, kept with the edit).
let finding = false;
async function findSubject(s, done) {
  if (finding) return; finding = true;
  try {
    const m = await personMask(s.preview, 1600);
    const g = m.getContext('2d'), img = g.getImageData(0, 0, m.width, m.height);
    let on = 0; for (let i = 3; i < img.data.length; i += 4) if (img.data[i] > 128) on++;
    if (on < img.data.length / 4 * 0.01) { toast('Tiada orang dikesan: bahagian tengah gambar dikekalkan tajam.'); return; }
    s.recipe.blurSubject = await m.convertToBlob({ type: 'image/png' });
    done();
  } catch (e) { console.warn('subject', e); } finally { finding = false; }
}
