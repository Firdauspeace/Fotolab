// Lens blur: the background goes soft, the subject (alpha 1) stays sharp. Pure.
import { boxBlur } from './retouch.js';
export function lensBlur(img, subject, amount) {
  if (!amount) return;
  const { width: w, height: h, data: d } = img, n = w * h, r = Math.max(1, Math.round(Math.max(w, h) * 0.012 * (amount / 100)));
  const ch = [0, 1, 2].map(c => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = d[i * 4 + c]; for (let k = 0; k < 3; k++) boxBlur(a, w, h, r); return a; });
  // soften the subject edge a little so there is no halo line
  const m = boxBlur(Float32Array.from(subject), w, h, Math.max(1, Math.round(r / 3)));
  for (let i = 0; i < n; i++) { const t = 1 - Math.min(1, Math.max(0, m[i])); if (t <= 0) continue; for (let c = 0; c < 3; c++) d[i * 4 + c] += (ch[c][i] - d[i * 4 + c]) * t; }
}
