// Selective edits: masks made of parts (subject / sky / background / people parts / brush come as pictures; linear,
// radial, colour range and luminance range are computed here), combined with add / subtract / intersect. Pure.
import { developImageData } from './develop-raw.js';
import { clarity } from './effects.js';

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
export const PART_TYPES = { subject: 'Subjek', object: 'Objek (klik)', objscribble: 'Sapu objek', objbox: 'Kotak objek', sky: 'Langit', background: 'Latar', people: 'Orang', brush: 'Berus', linear: 'Linear', radial: 'Radial', color: 'Julat warna', luminance: 'Julat kecerahan' };
export const SELECTION_TYPES = { lasso: 'Lasso', selectObject: 'Pilih Objek', quickSelection: 'Pilihan Pantas' };
export const PEOPLE_PARTS = { all: 'Seluruh orang', faceSkin: 'Kulit muka', bodySkin: 'Kulit badan', hair: 'Rambut', clothes: 'Pakaian', eyes: 'Mata', brows: 'Kening', lips: 'Bibir' };
export const isPicturePart = t => Object.hasOwn(SELECTION_TYPES, t) || ['subject', 'object', 'objscribble', 'objbox', 'sky', 'background', 'people', 'brush'].includes(t);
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

// Compose in order so a mask with many strokes can be decoded one picture at a time.
export function mergeMaskPart(out, part, img, pic) {
  const alpha = isPicturePart(part.type) && pic ? pic : partAlpha(part, img);
  if (!out) {
    if (part.mode === 'subtract') return new Float32Array(img.width * img.height);
    return Float32Array.from(alpha, v => part.invert ? 1 - v : v);
  }
  for (let i = 0; i < out.length; i++) {
    const a = part.invert ? 1 - alpha[i] : alpha[i];
    if (part.mode === 'subtract') out[i] *= 1 - a;
    else if (part.mode === 'intersect') out[i] *= a;
    else out[i] = Math.max(out[i], a);
  }
  return out;
}

export function finishMaskAlpha(out, mask, img) {
  out ??= new Float32Array(img.width * img.height);
  const amount = mask.amount ?? 1;
  if (mask.invert || amount !== 1) {
    for (let i = 0; i < out.length; i++) out[i] = (mask.invert ? 1 - out[i] : out[i]) * amount;
  }
  return out;
}

export function maskAlpha(mask, img, pics = []) {
  const out = mask.parts.reduce((a, part, i) => mergeMaskPart(a, part, img, pics[i]), null);
  return finishMaskAlpha(out, mask, img);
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

// ---- objects without a model of their own ----
const near = (k, c) => k.reduce((m, x) => Math.min(m, (x[0] - c[0]) ** 2 + (x[1] - c[1]) ** 2 + (x[2] - c[2]) ** 2), Infinity);
// a few representative colours (coarse histogram peaks)
function palette(cols, n = 6) {
  const bins = new Map();
  for (const c of cols) { const k = (c[0] >> 5) * 64 + (c[1] >> 5) * 8 + (c[2] >> 5); const b = bins.get(k) ?? [0, 0, 0, 0]; b[0] += c[0]; b[1] += c[1]; b[2] += c[2]; b[3]++; bins.set(k, b); }
  return [...bins.values()].sort((a, b) => b[3] - a[3]).slice(0, n).map(b => [b[0] / b[3], b[1] / b[3], b[2] / b[3]]);
}
// box: {x, y, w, h} fractions. Inside the box, pixels that look more like the middle than like the box's edge are the
// object; then the piece connected to the middle is kept and the edge softened.
export function refineBox(img, box) {
  const { width: W, height: H, data: d } = img, a = new Float32Array(W * H);
  const x0 = Math.max(0, Math.round(box.x * W)), y0 = Math.max(0, Math.round(box.y * H)), x1 = Math.min(W - 1, Math.round((box.x + box.w) * W)), y1 = Math.min(H - 1, Math.round((box.y + box.h) * H));
  if (x1 - x0 < 3 || y1 - y0 < 3) return a;
  const px = (x, y) => { const q = (y * W + x) * 4; return [d[q], d[q + 1], d[q + 2]]; };
  const edge = [], mid = [], bw = x1 - x0, bh = y1 - y0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const u = (x - x0) / bw, v = (y - y0) / bh;
    if (u < 0.05 || u > 0.95 || v < 0.05 || v > 0.95) edge.push(px(x, y));
    else if (Math.abs(u - 0.5) < 0.22 && Math.abs(v - 0.5) < 0.22) mid.push(px(x, y));
  }
  const fg = palette(mid), bg = palette(edge), raw = new Uint8Array(W * H);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const c = px(x, y); raw[y * W + x] = near(fg, c) < near(bg, c) ? 1 : 0; }
  // keep what is connected to the middle
  const stack = [], cx = Math.round((x0 + x1) / 2), cy = Math.round((y0 + y1) / 2);
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const i = (cy + dy) * W + cx + dx; if (raw[i]) { a[i] = 1; stack.push(i); } }
  while (stack.length) { const i = stack.pop(), x = i % W, y = (i / W) | 0; for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { if (nx < x0 || nx > x1 || ny < y0 || ny > y1) continue; const j = ny * W + nx; if (raw[j] && !a[j]) { a[j] = 1; stack.push(j); } } }
  return a;
}
// click on a thing: grow from that point over similar colours (tol 0..100)
export function regionGrow(img, fx, fy, tol = 30) {
  const { width: W, height: H, data: d } = img, a = new Float32Array(W * H);
  const sx = Math.min(W - 1, Math.max(0, Math.round(fx * W))), sy = Math.min(H - 1, Math.max(0, Math.round(fy * H)));
  const q0 = (sy * W + sx) * 4, c0 = [d[q0], d[q0 + 1], d[q0 + 2]], lim = (8 + tol * 1.2) ** 2, stack = [sy * W + sx];
  a[sy * W + sx] = 1;
  while (stack.length) {
    const i = stack.pop(), x = i % W, y = (i / W) | 0;
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx; if (a[j]) continue;
      const q = j * 4; if ((d[q] - c0[0]) ** 2 + (d[q + 1] - c0[1]) ** 2 + (d[q + 2] - c0[2]) ** 2 > lim) continue;
      a[j] = 1; stack.push(j);
    }
  }
  return a;
}
