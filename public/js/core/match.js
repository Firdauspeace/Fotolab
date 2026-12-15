// "Samakan warna": measure a photo, then work out Exposure / Temp / Tint so it looks like the reference. Pure.
import { DEVELOP_DEFAULTS } from './develop-raw.js';

const LIN = (() => { const t = new Float32Array(256); for (let v = 0; v < 256; v++) { const c = v / 255; t[v] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; } return t; })();
const ratios = (r, g, b) => ({ rg: Math.log2(r / g), bg: Math.log2(b / g) });

// Mean linear colour of the middle tones (no clipped or near-black pixels, extremes trimmed).
function meanColour(px) {
  if (px.length < 12) return null;
  const ys = px.map(([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b).sort((a, b) => a - b);
  const lo = ys[Math.floor(ys.length * 0.1)], hi = ys[Math.floor(ys.length * 0.9)];
  let r = 0, g = 0, b = 0, n = 0;
  for (const p of px) { const y = 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]; if (y >= lo && y <= hi) { r += p[0]; g += p[1]; b += p[2]; n++; } }
  return n && g > 0 ? ratios(r / n, g / n, b / n) : null;
}

// img: 8-bit sRGB {width, height, data}; faces: normalised ovals (optional) -> {Y, mid, skin}
export function statsOf(img, faces = null) {
  const { width: w, height: h, data: d } = img;
  const lum = [], mid = [], skin = [];
  const boxes = (faces || []).map(f => {
    const xs = f.oval.map(p => p[0]), ys = f.oval.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hw = (x1 - x0) / 4, hh = (y1 - y0) / 4; // centre half: cheeks, nose, forehead
    return [(cx - hw) * w, (cx + hw) * w, (cy - hh) * h, (cy + hh) * h];
  });
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 40000)));
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    const i = (y * w + x) * 4, R = d[i], G = d[i + 1], B = d[i + 2];
    const r = LIN[R], g = LIN[G], b = LIN[B];
    lum.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
    if (Math.max(R, G, B) < 250 && Math.min(R, G, B) > 6) {
      mid.push([r, g, b]);
      if (boxes.some(([a, c, e, f]) => x >= a && x <= c && y >= e && y <= f)) skin.push([r, g, b]);
    }
  }
  lum.sort((a, b) => a - b);
  return { Y: Math.max(1e-4, lum[lum.length >> 1]), mid: meanColour(mid), skin: boxes.length ? meanColour(skin) : null };
}

// How much to move the target's sliders: {exposure (EV), temp, tint (slider units)}
export function matchStep(ref, tgt) {
  const exposure = Math.log2(ref.Y / tgt.Y);
  const a = ref.skin && tgt.skin ? ref.skin : ref.mid, b = ref.skin && tgt.skin ? tgt.skin : tgt.mid;
  if (!a || !b) return { exposure, temp: 0, tint: 0 };
  // develop: R x2^(.35t), B x2^(-.35t), G x2^(-.25 tint)  =>  d(R/G) = .35t + .25k, d(B/G) = -.35t + .25k
  const dr = a.rg - b.rg, db = a.bg - b.bg;
  return { exposure, temp: ((dr - db) / 0.7) * 100, tint: ((dr + db) / 0.5) * 100 };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (v, k) => Math.round(v * k) / k;
export function applyMatch(develop, m) {
  const d = { ...DEVELOP_DEFAULTS, ...(develop || {}) };
  d.exposure = round(clamp(d.exposure + m.exposure, -5, 5), 100);
  d.temp = Math.round(clamp(d.temp + m.temp, -100, 100));
  d.tint = Math.round(clamp(d.tint + m.tint, -100, 100));
  return d;
}
