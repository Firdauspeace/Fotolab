// Develop: the Lightroom-style basic panel. Works on linear light, so it can run on real 16-bit RAW data
// (developLinear) or on an 8-bit sRGB image (developImageData). Pure maths, no DOM.
import { boxBlur } from './retouch.js';

export const DEVELOP_DEFAULTS = Object.freeze({
  exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0,
  temp: 0, tint: 0, vibrance: 0, saturation: 0, sharpen: 0, noise: 0,
  distortion: 0, vignette: 0, // lens: applied as a separate (spatial) step, see core/lens.js
  colorNoise: 0, ca: 0, defringe: 0, perspV: 0, perspH: 0,              // detail, optics, geometry
  texture: 0, clarity: 0, dehaze: 0, pvignette: 0, grain: 0, grainSize: 0, lensBlur: 0, // effects
  hsl: null, grading: null,                                              // colour mixer, colour grading (objects)
  bw: 0,                                                                 // treatment: 1 = black & white
});
const KEYS = Object.keys(DEVELOP_DEFAULTS);
// RAW data has highlight headroom; like other RAW editors, lift it a third of a stop by default.
const RAW_BASELINE_EV = 0.33;
const emptyObj = v => v && typeof v === 'object' && Object.values(v).every(x => (x && typeof x === 'object' ? emptyObj(x) : !x));
export const isDefaultDevelop = d => !d || KEYS.every(k => !d[k] || emptyObj(d[k]));
// The colour/tone part only (sharpen and noise are spatial and run separately).
const SPATIAL = new Set(['sharpen', 'noise', 'distortion', 'vignette', 'colorNoise', 'ca', 'defringe', 'perspV', 'perspH', 'texture', 'clarity', 'dehaze', 'pvignette', 'grain', 'grainSize', 'lensBlur', 'hsl', 'grading', 'bw']);
const isToneDefault = d => !d || KEYS.every(k => SPATIAL.has(k) || !d[k]);

const toLin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
// sRGB encode, extended above 1 with the slope at 1 so super-whites stay ordered.
const encode = Y => (Y <= 0 ? 0 : Y <= 0.0031308 ? Y * 12.92 : Y <= 1 ? 1.055 * Y ** (1 / 2.4) - 0.055 : 1 + (Y - 1) * (1.055 / 2.4));
const decode = L => (L <= 0 ? 0 : L <= 1 ? toLin(L) : 1 + (L - 1) * (2.4 / 1.055));
const bell = (L, c) => Math.exp(-(((L - c) / 0.2) ** 2));
const S = (v, c) => (v >= 0 && v <= 1 ? v - (c * Math.sin(2 * Math.PI * v)) / (2 * Math.PI) : v);
const shoulder = (Y, k = 0.5) => (Y < k ? Y : k + (1 - k) * (1 - Math.exp(-(Y - k) / (1 - k))));

// Luminance curve Y -> Y'. Every step is monotonic on its own, so the chain is too.
function toneY(Y, d, raw) {
  const hl = (d.highlights || 0) / 100, sh = (d.shadows || 0) / 100;
  const wh = (d.whites || 0) / 100, bl = (d.blacks || 0) / 100, ct = ((d.contrast || 0) / 100) * 0.6;
  if (hl < 0) Y = Y + (shoulder(Y) - Y) * -hl; // pull clipped light back under 1
  let L = encode(Y);
  if (raw) L = S(L, 0.12); // gentle base look for flat RAW data
  if (ct) L = S(L, ct);
  if (sh) L += 0.15 * sh * bell(L, 0.25);
  if (hl) L += 0.15 * hl * bell(L, 0.75);
  if (wh) L = L <= 1 ? L + 0.25 * wh * L * L : 1 + 0.25 * wh + (L - 1) * (1 + 0.5 * wh);
  if (bl && L < 1) L += 0.25 * bl * (1 - L) ** 2;
  return decode(L);
}

const LUT_N = 4096, LUT_MAX = 4;
function toneLut(d, raw) {
  const t = new Float32Array(LUT_N + 1);
  for (let i = 0; i <= LUT_N; i++) { const u = i / LUT_N; t[i] = toneY(LUT_MAX * u * u, d, raw); }
  return t;
}
function lookupTone(t, Y) {
  if (Y <= 0) return t[0];
  const f = Math.sqrt(Y / LUT_MAX) * LUT_N;
  if (f >= LUT_N) return t[LUT_N];
  const i = f | 0, a = f - i;
  return t[i] + (t[i + 1] - t[i]) * a;
}

// Linear -> 8-bit sRGB encode table (fine steps at the dark end).
const ENC_N = 8192;
const ENC = (() => { const e = new Uint8ClampedArray(ENC_N + 1); for (let i = 0; i <= ENC_N; i++) e[i] = Math.round(encode((i / ENC_N) ** 2) * 255); return e; })();
const enc8 = v => (v <= 0 ? 0 : v >= 1 ? 255 : ENC[Math.round(Math.sqrt(v) * ENC_N)]);

function makeDeveloper(d, raw) {
  const t = (d.temp || 0) / 100;
  const wr = 2 ** (0.35 * t), wb = 2 ** (-0.35 * t), wg = 2 ** (-0.25 * ((d.tint || 0) / 100));
  const ev = 2 ** ((d.exposure || 0) + (raw ? RAW_BASELINE_EV : 0));
  const kr = wr * ev, kg = wg * ev, kb = wb * ev;
  const tone = toneLut(d, raw);
  const sat = 1 + (d.saturation || 0) / 100, vib = (d.vibrance || 0) / 100;
  const out = [0, 0, 0];
  return (r, g, b) => {
    r *= kr; g *= kg; b *= kb;
    const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (Y > 1e-7) {
      const Y2 = lookupTone(tone, Y), k = Math.min(Y2 / Y, 16), add = Y2 - Y * k;
      r = r * k + add; g = g * k + add; b = b * k + add;
    } else { const Y2 = lookupTone(tone, 0); r = g = b = Y2; }
    if (sat !== 1 || vib) {
      const Yn = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const s0 = mx > 0 ? (mx - mn) / mx : 0;
      const f = Math.max(0, sat * (1 + vib * (vib > 0 ? 1 - s0 : 1)));
      r = Yn + (r - Yn) * f; g = Yn + (g - Yn) * f; b = Yn + (b - Yn) * f;
    }
    out[0] = r; out[1] = g; out[2] = b;
    return out;
  };
}

// src: interleaved linear RGB (Uint16Array scaled to 65535, or Float32Array scaled to 1). Returns RGBA bytes.
export function developLinear(src, n, d, { base = 'raw' } = {}) {
  const dev = makeDeveloper(d || DEVELOP_DEFAULTS, base === 'raw');
  const sc = src instanceof Uint16Array ? 1 / 65535 : 1;
  const o = new Uint8ClampedArray(n * 4);
  for (let i = 0, j = 0; i < n; i++, j += 3) {
    const p = dev(src[j] * sc, src[j + 1] * sc, src[j + 2] * sc), q = i * 4;
    o[q] = enc8(p[0]); o[q + 1] = enc8(p[1]); o[q + 2] = enc8(p[2]); o[q + 3] = 255;
  }
  return o;
}

// In place on an 8-bit sRGB ImageData-like {width, height, data}. Exact identity at defaults.
export function developImageData(img, d) {
  if (isToneDefault(d)) return img;
  const dev = makeDeveloper(d, false), a = img.data;
  const lin = new Float32Array(256);
  for (let v = 0; v < 256; v++) lin[v] = toLin(v / 255);
  for (let q = 0; q < a.length; q += 4) {
    const p = dev(lin[a[q]], lin[a[q + 1]], lin[a[q + 2]]);
    a[q] = enc8(p[0]); a[q + 1] = enc8(p[1]); a[q + 2] = enc8(p[2]);
  }
  return img;
}

// Unsharp mask on luminance + chroma (and a little luma) noise reduction. scale = image size / full size.
// noise: brightness noise; colorNoise: colour speckles (older edits had one slider for both)
export function sharpenNoise(img, { sharpen = 0, noise = 0, colorNoise } = {}, scale = 1) {
  const cn = colorNoise ?? noise;
  if (!sharpen && !noise && !cn) return img;
  const { width: w, height: h, data: a } = img, n = w * h;
  const Y = new Float32Array(n), Cb = new Float32Array(n), Cr = new Float32Array(n);
  for (let i = 0, q = 0; i < n; i++, q += 4) {
    const r = a[q], g = a[q + 1], b = a[q + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    Y[i] = y; Cb[i] = b - y; Cr[i] = r - y;
  }
  if (cn) {
    const amt = Math.min(1, cn / 50), rc = Math.max(1, Math.round((1 + cn / 34) * scale));
    const bCb = boxBlur(Cb.slice(), w, h, rc), bCr = boxBlur(Cr.slice(), w, h, rc);
    for (let i = 0; i < n; i++) { Cb[i] += (bCb[i] - Cb[i]) * amt; Cr[i] += (bCr[i] - Cr[i]) * amt; }
  }
  if (noise) {
    const bY = boxBlur(Y.slice(), w, h, Math.max(1, Math.round(scale))), ly = colorNoise == null ? noise / 250 : noise / 120;
    for (let i = 0; i < n; i++) Y[i] += (bY[i] - Y[i]) * ly;
  }
  if (sharpen) {
    const amt = (sharpen / 100) * 1.2, bY = boxBlur(Y.slice(), w, h, Math.max(1, Math.round(scale)));
    for (let i = 0; i < n; i++) Y[i] += (Y[i] - bY[i]) * amt;
  }
  for (let i = 0, q = 0; i < n; i++, q += 4) {
    const y = Y[i], r = y + Cr[i], b = y + Cb[i];
    a[q] = r; a[q + 2] = b; a[q + 1] = (y - 0.299 * r - 0.114 * b) / 0.587;
  }
  return img;
}

// Box-average linear RGB down so the longest side <= maxSide (0 = keep). Returns Float32 (1 = white) when scaled.
export function downscaleLinear(data, w, h, maxSide) {
  const k = maxSide ? Math.ceil(Math.max(w, h) / maxSide) : 1;
  if (k <= 1) return { w, h, data };
  const sc = data instanceof Uint16Array ? 1 / 65535 : 1;
  const W = Math.floor(w / k), H = Math.floor(h / k), out = new Float32Array(W * H * 3), inv = sc / (k * k);
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    let r = 0, g = 0, b = 0;
    for (let y = Y * k; y < Y * k + k; y++) for (let x = X * k, j = (y * w + x) * 3; x < X * k + k; x++, j += 3) { r += data[j]; g += data[j + 1]; b += data[j + 2]; }
    const o = (Y * W + X) * 3; out[o] = r * inv; out[o + 1] = g * inv; out[o + 2] = b * inv;
  }
  return { w: W, h: H, data: out };
}
