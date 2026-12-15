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
export const hasLens = d => !!(d && (d.distortion || d.vignette || d.perspV || d.perspH || d.ca));
export const orientedAspect = (aspect, orient) => ((orient || 0) % 180 ? 1 / aspect : aspect);

// img: {width, height, data}; returns a new image the same size.
// distortion / vignette (lens), perspV / perspH (geometry: straighten converging verticals / horizontals), ca (lateral
// chromatic aberration: red and blue scaled against each other). One resample for all of them.
export function lensCorrect(img, { distortion = 0, vignette = 0, perspV = 0, perspH = 0, ca = 0 } = {}) {
  const { width: W, height: H, data: d } = img;
  const out = { width: W, height: H, data: new Uint8ClampedArray(d.length) };
  const o = out.data, cx = (W - 1) / 2, cy = (H - 1) / 2, R = Math.hypot(cx, cy) || 1;
  const k = lensK(distortion), s = fillScale(k), v = (vignette / 100) * 0.8;
  const a = (perspV / 100) * 0.35, b = (perspH / 100) * 0.35, sg = 1 / (1 + Math.abs(a) + Math.abs(b)); // zoom in so no empty edges
  const cr = (ca / 100) * 0.003;
  const sample = (sx, sy, c) => {
    sx = Math.min(W - 1, Math.max(0, sx)); sy = Math.min(H - 1, Math.max(0, sy));
    const x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1), ax = sx - x0, ay = sy - y0;
    const p = d[(y0 * W + x0) * 4 + c], q = d[(y0 * W + x1) * 4 + c], e = d[(y1 * W + x0) * 4 + c], g = d[(y1 * W + x1) * 4 + c];
    return (p + (q - p) * ax) + ((e + (g - e) * ax) - (p + (q - p) * ax)) * ay;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let gx = x - cx, gy = y - cy;
    if (a || b) { const u = (gx / (cx || 1)) * sg, w = (gy / (cy || 1)) * sg; gx = u * (1 + a * w) * cx; gy = w * (1 + b * u) * cy; }
    const nx = gx / R, ny = gy / R, r2 = nx * nx + ny * ny, f = s * (1 + k * s * s * r2);
    const ox = (x - cx) / R, oy = (y - cy) / R, gain = 1 + v * (ox * ox + oy * oy), q = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) {
      const m = f * (c === 0 ? 1 + cr : c === 2 ? 1 - cr : 1);
      const val = sample(cx + gx * m, cy + gy * m, c);
      o[q + c] = v ? enc(Math.min(1, LIN[Math.round(val)] * gain)) : val;
    }
    o[q + 3] = 255;
  }
  return out;
}

// Purple / green fringes along high-contrast edges lose their colour.
export function defringe(img, amount) {
  if (!amount) return;
  const { width: W, height: H, data: d } = img, k = amount / 100, Y = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) Y[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x, edge = Math.max(Math.abs(Y[i + 1] - Y[i - 1]), Math.abs(Y[i + W] - Y[i - W]));
    if (edge < 25) continue;
    const q = i * 4, r = d[q], g = d[q + 1], bl = d[q + 2];
    const purple = bl > g + 15 && r > g + 5, green = g > r + 15 && g > bl + 15;
    if (!purple && !green) continue;
    const w = Math.min(1, (edge - 25) / 40) * k, m = Y[i];
    d[q] = r + (m - r) * w; d[q + 1] = g + (m - g) * w; d[q + 2] = bl + (m - bl) * w;
  }
}
