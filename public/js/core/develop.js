// DevelopSettings -> 3D LUT. Every adjustment here is global (per-colour), so a LUT captures it exactly.
import { buildLut } from './lut.js';
import { curveTable, lookup, isIdentityCurve } from './curve.js';
import { COLORS } from './xmp.js';

const CENTERS = { Red: 0, Orange: 30, Yellow: 60, Green: 120, Aqua: 180, Blue: 240, Purple: 270, Magenta: 300 };
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const toLin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055);
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function rgbToHsl(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360;
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}
const hueDist = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
const tintVec = hue => { const [r, g, b] = hslToRgb(hue, 1, 0.5); const m = (r + g + b) / 3; return [r - m, g - m, b - m]; };

export function developToLut(s, size = 33) {
  const t = s.temperature / 100, wbR = 1 + 0.3 * t, wbB = 1 - 0.3 * t, wbG = 1 - 0.2 * (s.tint / 100);
  const ev = 2 ** s.exposure, c = (s.contrast / 100) * 0.6;
  const curves = [s.curve, s.curveR, s.curveG, s.curveB].map(p => (isIdentityCurve(p) ? null : curveTable(p)));
  const hslOn = COLORS.some(k => s.hue[k] || s.sat[k] || s.lum[k]);
  const grade = [
    [s.shadowSat, tintVec(s.shadowHue), L => (1 - L) ** 2],
    [s.midSat, tintVec(s.midHue), L => Math.max(0, 1 - (1 - L) ** 2 - L ** 2)],
    [s.highlightSat, tintVec(s.highlightHue), L => L ** 2],
    [s.globalSat, tintVec(s.globalHue), () => 1],
  ].filter(g => g[0]);
  const bal = s.gradeBalance / 200;
  const tonal = s.highlights || s.shadows || s.whites || s.blacks;

  return buildLut((r, g, b) => {
    // 1-2. white balance + exposure in linear light
    if (t || s.tint || s.exposure) {
      r = toSrgb(toLin(r) * wbR * ev); g = toSrgb(toLin(g) * wbG * ev); b = toSrgb(toLin(b) * wbB * ev);
      r = clamp01(r); g = clamp01(g); b = clamp01(b);
    }
    // 3. contrast S-curve around 0.5
    if (c) {
      const S = v => clamp01(v - (c * Math.sin(2 * Math.PI * v)) / (2 * Math.PI));
      r = S(r); g = S(g); b = S(b);
    }
    // 4. highlights / shadows / whites / blacks on luminance bands
    if (tonal) {
      const L = luma(r, g, b);
      const d = 0.25 * ((s.highlights / 100) * Math.exp(-(((L - 0.75) / 0.2) ** 2)) + (s.shadows / 100) * Math.exp(-(((L - 0.25) / 0.2) ** 2))) +
                0.15 * ((s.whites / 100) * clamp01((L - 0.5) / 0.5) ** 2 + (s.blacks / 100) * clamp01((0.5 - L) / 0.5) ** 2);
      r = clamp01(r + d); g = clamp01(g + d); b = clamp01(b + d);
    }
    // 5. tone curves
    if (curves[0]) { r = lookup(curves[0], r); g = lookup(curves[0], g); b = lookup(curves[0], b); }
    if (curves[1]) r = lookup(curves[1], r);
    if (curves[2]) g = lookup(curves[2], g);
    if (curves[3]) b = lookup(curves[3], b);
    // 6-7. HSL, vibrance, saturation
    if (hslOn || s.vibrance || s.saturation || s.grayscale) {
      let [h, sa, l] = rgbToHsl(r, g, b);
      if (hslOn && sa > 0) {
        let dh = 0, ds = 0, dl = 0;
        for (const k of COLORS) {
          const dist = hueDist(h, CENTERS[k]);
          if (dist >= 45) continue;
          const w = 0.5 * (1 + Math.cos((Math.PI * dist) / 45));
          dh += w * s.hue[k]; ds += w * s.sat[k]; dl += w * s.lum[k];
        }
        h += (dh / 100) * 30;
        l = clamp01(l + (dl / 100) * 0.2 * sa);
        sa = Math.max(0, sa * (1 + ds / 100));
      }
      if (s.vibrance) sa = sa * (1 + (s.vibrance / 100) * (1 - sa));
      sa = s.grayscale ? 0 : clamp01(sa * (1 + s.saturation / 100));
      [r, g, b] = hslToRgb(h, sa, l);
    }
    // 8. colour grading / split toning
    if (grade.length) {
      const L = clamp01(luma(r, g, b) - bal);
      for (const [sat, v, wf] of grade) {
        const k = (sat / 100) * 0.2 * wf(L);
        r += v[0] * k; g += v[1] * k; b += v[2] * k;
      }
    }
    return [clamp01(r), clamp01(g), clamp01(b)];
  }, size);
}
