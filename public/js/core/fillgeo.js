// Geometry for generative fill: where to crop, how to feather, how to paste back.
import { boxBlur } from './retouch.js';

export function maskBounds(mask, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

export function cropBox(b, imgW, imgH, pad = 0.35, maxSide = 1024) {
  const side = Math.round(Math.max(b.w, b.h) * (1 + 2 * pad));
  const fit = (start, len, size, limit) => {
    const L = Math.min(limit, Math.max(len, size));
    let s = Math.round(start + len / 2 - L / 2);
    s = Math.max(0, Math.min(limit - L, s));
    return [s, L];
  };
  const [x, w] = fit(b.x, b.w, side, imgW);
  const [y, h] = fit(b.y, b.h, side, imgH);
  return { x, y, w, h, scale: Math.min(1, maxSide / Math.max(w, h)) };
}

export function featherMask(mask, w, h, radius) {
  const f = new Float32Array(w * h);
  for (let i = 0; i < f.length; i++) f[i] = mask[i] ? 1 : 0;
  if (radius >= 1) for (let k = 0; k < 3; k++) boxBlur(f, w, h, radius);
  for (let i = 0; i < f.length; i++) {
    if (mask[i]) f[i] = 1;
    else if (f[i] < 1e-3) f[i] = 0;
  }
  return f;
}

export function compositePatch(img, patch, box, feather) {
  const W = img.width, d = img.data, p = patch.data;
  for (let y = 0; y < box.h; y++) {
    const gy = box.y + y;
    if (gy < 0 || gy >= img.height) continue;
    for (let x = 0; x < box.w; x++) {
      const gx = box.x + x;
      if (gx < 0 || gx >= W) continue;
      const k = feather[gy * W + gx];
      if (!(k > 0)) continue;
      const gi = (gy * W + gx) * 4, pi = (y * patch.width + x) * 4;
      for (let c = 0; c < 3; c++) d[gi + c] = d[gi + c] + (p[pi + c] - d[gi + c]) * k;
    }
  }
}
