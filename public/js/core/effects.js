// Develop "Kesan" (effects) and colour mixer / grading as a LUT. Pure, on 8-bit {width, height, data}.
import { boxBlur } from './retouch.js';
import { developToLut } from './develop.js';
import { defaultSettings, COLORS } from './xmp.js';

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const luma = (d, q) => 0.299 * d[q] + 0.587 * d[q + 1] + 0.114 * d[q + 2];

// ---- colour mixer (HSL per colour) and colour grading: one 3D LUT ----
export const MIX_COLORS = COLORS; // Red, Orange, Yellow, Green, Aqua, Blue, Purple, Magenta
export const hasMix = d => !!(d?.hsl && ['hue', 'sat', 'lum'].some(k => COLORS.some(c => d.hsl[k]?.[c])));
export const hasGrading = d => !!(d?.grading && ['shadowSat', 'midSat', 'highlightSat', 'globalSat'].some(k => d.grading[k]));
const lutCache = new Map();
export function colourLut(d) {
  if (!hasMix(d) && !hasGrading(d)) return null;
  const key = JSON.stringify([d.hsl, d.grading]);
  if (!lutCache.has(key)) {
    const s = defaultSettings(), z = k => Object.fromEntries(COLORS.map(c => [c, d.hsl?.[k]?.[c] || 0]));
    Object.assign(s, { hue: z('hue'), sat: z('sat'), lum: z('lum') });
    const g = d.grading || {};
    Object.assign(s, { shadowHue: g.shadowHue || 0, shadowSat: g.shadowSat || 0, midHue: g.midHue || 0, midSat: g.midSat || 0,
      highlightHue: g.highlightHue || 0, highlightSat: g.highlightSat || 0, globalHue: g.globalHue || 0, globalSat: g.globalSat || 0, gradeBalance: g.balance || 0 });
    if (lutCache.size > 20) lutCache.delete(lutCache.keys().next().value);
    lutCache.set(key, developToLut(s));
  }
  return lutCache.get(key);
}

// ---- local contrast (clarity: big radius, midtones; texture: small radius) ----
function localContrast(img, amount, radius, midtonesOnly) {
  const { width: w, height: h, data: d } = img, n = w * h, Y = new Float32Array(n);
  for (let i = 0; i < n; i++) Y[i] = luma(d, i * 4) / 255;
  const B = boxBlur(boxBlur(Float32Array.from(Y), w, h, radius), w, h, radius);
  const k = (amount / 100) * (midtonesOnly ? 1.1 : 1.6);
  for (let i = 0; i < n; i++) {
    const y = Y[i], wgt = midtonesOnly ? 1 - Math.abs(2 * y - 1) ** 2 : 1;
    const ny = clamp01(y + (y - B[i]) * k * wgt), f = y > 0.002 ? ny / y : 1, q = i * 4;
    if (y > 0.002) { d[q] *= f; d[q + 1] *= f; d[q + 2] *= f; } else d[q] = d[q + 1] = d[q + 2] = ny * 255;
  }
}
export const clarity = (img, amount) => amount && localContrast(img, amount, Math.max(2, Math.round(Math.max(img.width, img.height) * 0.02)), true);
export const texture = (img, amount) => amount && localContrast(img, amount, Math.max(1, Math.round(Math.max(img.width, img.height) * 0.003)), false);

// ---- dehaze: dark-channel estimate of haze, lifted (or added when negative) ----
export function dehaze(img, amount) {
  if (!amount) return;
  const { width: w, height: h, data: d } = img, n = w * h, dark = new Float32Array(n);
  let A = 0;
  for (let i = 0; i < n; i++) { const q = i * 4, m = Math.min(d[q], d[q + 1], d[q + 2]) / 255; dark[i] = m; }
  const sorted = Float32Array.from(dark).sort(); A = Math.max(0.5, sorted[Math.floor(n * 0.995)] || 1); // airlight: brightest haze
  const r = Math.max(2, Math.round(Math.max(w, h) * 0.01));
  boxBlur(dark, w, h, r);
  const k = Math.abs(amount) / 100;
  for (let i = 0; i < n; i++) {
    const q = i * 4;
    if (amount > 0) {
      const t = Math.max(0.25, 1 - 0.9 * k * (dark[i] / A));
      for (let c = 0; c < 3; c++) d[q + c] = ((d[q + c] / 255 - A) / t + A) * 255;
    } else for (let c = 0; c < 3; c++) d[q + c] += (A * 255 - d[q + c]) * k * 0.5;
  }
}

// ---- grain: film-like noise on brightness; size 0..100 makes the grains bigger ----
export function grain(img, amount, size = 25, seed = 1) {
  if (!amount) return;
  const { width: w, height: h, data: d } = img, cell = 1 + Math.round((size / 100) * 3);
  const gw = Math.ceil(w / cell) + 1, gh = Math.ceil(h / cell) + 1, g = new Float32Array(gw * gh);
  let s = seed >>> 0; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < g.length; i++) g[i] = (rnd() + rnd() + rnd() - 1.5) / 1.5;
  const k = (amount / 100) * 40;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = g[Math.floor(y / cell) * gw + Math.floor(x / cell)], q = (y * w + x) * 4, y0 = luma(d, q) / 255;
    const add = v * k * (1 - Math.abs(2 * y0 - 1) * 0.6);
    d[q] += add; d[q + 1] += add; d[q + 2] += add;
  }
}

// ---- vignette after crop: darker (−) or lighter (+) towards the edges of the final picture ----
export function postVignette(img, amount, midpoint = 50) {
  if (!amount) return;
  const { width: w, height: h, data: d } = img, cx = (w - 1) / 2, cy = (h - 1) / 2, m = 0.35 + (midpoint / 100) * 0.5;
  const k = amount / 100;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const rx = (x - cx) / cx, ry = (y - cy) / cy, r = Math.sqrt(rx * rx + ry * ry) / Math.SQRT2;
    const f = Math.max(0, Math.min(1, (r - m) / (1 - m + 1e-6))) ** 1.6, q = (y * w + x) * 4;
    if (!f) continue;
    for (let c = 0; c < 3; c++) d[q + c] = k < 0 ? d[q + c] * (1 + k * f) : d[q + c] + (255 - d[q + c]) * k * f;
  }
}
