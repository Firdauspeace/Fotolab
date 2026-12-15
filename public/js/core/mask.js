// Selective edits: masks made of parts (subject / sky / background / people parts / brush come as pictures; linear,
// radial, colour range and luminance range are computed here), combined with add / subtract / intersect. Pure.
import { developImageData } from './develop-raw.js';
import { clarity } from './effects.js';

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
export const PART_TYPES = { subject: 'Subjek', sky: 'Langit', background: 'Latar', people: 'Orang', brush: 'Berus', linear: 'Linear', radial: 'Radial', color: 'Julat warna', luminance: 'Julat kecerahan' };
export const PEOPLE_PARTS = { all: 'Seluruh orang', faceSkin: 'Kulit muka', bodySkin: 'Kulit badan', hair: 'Rambut', clothes: 'Pakaian', eyes: 'Mata', brows: 'Kening', lips: 'Bibir' };
export const isPicturePart = t => ['subject', 'sky', 'background', 'people', 'brush'].includes(t);
export const MASK_ADJUST = ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'temp', 'tint', 'saturation', 'clarity'];

// rgb 0..255 -> rough Lab (good enough to pick "that red dress")
function lab(r, g, b) {
  const f = v => { v /= 255; v = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; return v; };
  const R = f(r), G = f(g), B = f(b);
  const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505, Y = 0.2126 * R + 0.7152 * G + 0.0722 * B, Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089;
  const t = v => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  return [116 * t(Y) - 16, 500 * (t(X) - t(Y)), 200 * (t(Y) - t(Z))];
}

// one part -> alpha 0..1 per pixel. img: {width, height, data}; pic: Float32Array for picture parts (already at w x h)
export function partAlpha(part, img, pic) {
  const { width: w, height: h, data: d } = img, n = w * h, a = new Float32Array(n);
  if (isPicturePart(part.type)) { if (pic) a.set(pic); return a; }
  if (part.type === 'linear') { // full effect on the (x0, y0) side, none past (x1, y1)
    const dx = (part.x1 - part.x0) * w, dy = (part.y1 - part.y0) * h, L = dx * dx + dy * dy || 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const t = ((x - part.x0 * w) * dx + (y - part.y0 * h) * dy) / L; a[y * w + x] = 1 - smooth(t); }
  } else if (part.type === 'radial') {
    const f = clamp01(part.feather ?? 0.5);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const r = Math.hypot((x / w - part.cx) / (part.rx || 1e-6), (y / h - part.cy) / (part.ry || 1e-6));
      a[y * w + x] = 1 - smooth((r - (1 - f)) / Math.max(1e-6, f));
    }
  } else if (part.type === 'color') {
    const [L0, A0, B0] = lab(part.r, part.g, part.b), range = 8 + (part.range ?? 50) * 0.6;
    for (let i = 0; i < n; i++) { const q = i * 4, [L, A, B] = lab(d[q], d[q + 1], d[q + 2]); const dist = Math.hypot((L - L0) * 0.5, A - A0, B - B0); a[i] = 1 - smooth((dist - range * 0.6) / (range * 0.4)); }
  } else if (part.type === 'luminance') {
    const lo = (part.min ?? 0) / 100, hi = (part.max ?? 100) / 100, s = Math.max(0.01, (part.soft ?? 10) / 100);
    for (let i = 0; i < n; i++) { const q = i * 4, y = (0.299 * d[q] + 0.587 * d[q + 1] + 0.114 * d[q + 2]) / 255; a[i] = Math.min(smooth((y - lo + s) / s), smooth((hi + s - y) / s)); }
  }
  return a;
}

// parts in order: the first sets, then each adds (max), subtracts (a * (1 - b)) or intersects (a * b)
export function maskAlpha(mask, img, pics = []) {
  const n = img.width * img.height;
  let out = null;
  mask.parts.forEach((p, i) => {
    let b = partAlpha(p, img, pics[i]);
    if (p.invert) b = b.map(v => 1 - v);
    if (!out) { out = p.mode === 'subtract' ? new Float32Array(n) : b; if (p.mode !== 'subtract') return; }
    const mode = p.mode || 'add';
    for (let k = 0; k < n; k++) out[k] = mode === 'subtract' ? out[k] * (1 - b[k]) : mode === 'intersect' ? out[k] * b[k] : Math.max(out[k], b[k]);
  });
  out ??= new Float32Array(n);
  if (mask.invert) for (let k = 0; k < n; k++) out[k] = 1 - out[k];
  const amt = mask.amount ?? 1;
  if (amt !== 1) for (let k = 0; k < n; k++) out[k] *= amt;
  return out;
}

// the mask's own sliders on a copy, blended back through the mask
export function applyMask(img, alpha, adj) {
  if (!adj || !MASK_ADJUST.some(k => adj[k])) return;
  const copy = { width: img.width, height: img.height, data: img.data.slice() };
  developImageData(copy, adj);
  if (adj.clarity) clarity(copy, adj.clarity);
  const d = img.data, c = copy.data;
  for (let i = 0, q = 0; i < alpha.length; i++, q += 4) {
    const t = alpha[i]; if (t <= 0) continue;
    d[q] += (c[q] - d[q]) * t; d[q + 1] += (c[q + 1] - d[q + 1]) * t; d[q + 2] += (c[q + 2] - d[q + 2]) * t;
  }
}

// Langit (no sky model offline): bright, smooth, bluish or near-white pixels that are connected to the top edge.
export function skyAlpha(img) {
  const { width: w, height: h, data: d } = img, n = w * h, cand = new Uint8Array(n), Y = new Float32Array(n);
  for (let i = 0; i < n; i++) Y[i] = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, q = i * 4, r = d[q], g = d[q + 1], b = d[q + 2];
    const grad = Math.abs(Y[i] - Y[Math.min(n - 1, i + 1)]) + Math.abs(Y[i] - Y[Math.min(n - 1, i + w)]);
    const blue = b >= r && b >= g * 0.9 && Y[i] > 0.35, white = Y[i] > 0.7 && Math.max(r, g, b) - Math.min(r, g, b) < 40;
    cand[i] = (blue || white) && grad < 0.06 ? 1 : 0;
  }
  const a = new Float32Array(n), stack = [];
  for (let x = 0; x < w; x++) if (cand[x]) { a[x] = 1; stack.push(x); }
  while (stack.length) {
    const i = stack.pop(), x = i % w;
    for (const j of [i - 1, i + 1, i - w, i + w]) { if (j < 0 || j >= n || a[j] || !cand[j] || (j === i - 1 && x === 0) || (j === i + 1 && x === w - 1)) continue; a[j] = 1; stack.push(j); }
  }
  return a;
}
