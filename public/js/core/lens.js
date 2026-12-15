// Lens correction by hand (no lens database): distortion (barrel / pincushion) and corner shading. Pure.
// distortion > 0 straightens barrel (bulging) lines, < 0 pincushion; vignette > 0 lightens dark corners, < 0 darkens.
const LIN = (() => { const t = new Float32Array(256); for (let v = 0; v < 256; v++) { const c = v / 255; t[v] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; } return t; })();
const enc = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255;

export const lensK = distortion => (distortion / 100) * 0.18;
// zoom so the corners stay filled: find s with s * (1 + k s^2) = 1 (corner of the output samples the corner of the source)
export function fillScale(k) {
  if (k <= 0) return 1;
  let s = 1; for (let i = 0; i < 30; i++) s = 1 / (1 + k * s * s);
  return s;
}
export const hasLens = d => !!(d && (d.distortion || d.vignette));
export const orientedAspect = (aspect, orient) => ((orient || 0) % 180 ? 1 / aspect : aspect);

// img: {width, height, data}; returns a new image the same size
export function lensCorrect(img, { distortion = 0, vignette = 0 } = {}) {
  const { width: W, height: H, data: d } = img;
  const out = { width: W, height: H, data: new Uint8ClampedArray(d.length) };
  const o = out.data, cx = (W - 1) / 2, cy = (H - 1) / 2, R = Math.hypot(cx, cy) || 1;
  const k = lensK(distortion), s = fillScale(k), v = (vignette / 100) * 0.8;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const nx = (x - cx) / R, ny = (y - cy) / R, r2 = nx * nx + ny * ny, f = s * (1 + k * s * s * r2);
    let sx = cx + nx * f * R, sy = cy + ny * f * R;
    sx = Math.min(W - 1, Math.max(0, sx)); sy = Math.min(H - 1, Math.max(0, sy));
    const x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1), ax = sx - x0, ay = sy - y0;
    const gain = 1 + v * r2, q = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) {
      const a = d[(y0 * W + x0) * 4 + c], b = d[(y0 * W + x1) * 4 + c], e = d[(y1 * W + x0) * 4 + c], g = d[(y1 * W + x1) * 4 + c];
      const val = (a + (b - a) * ax) + ((e + (g - e) * ax) - (a + (b - a) * ax)) * ay;
      o[q + c] = v ? enc(Math.min(1, LIN[Math.round(val)] * gain)) : val;
    }
    o[q + 3] = 255;
  }
  return out;
}
