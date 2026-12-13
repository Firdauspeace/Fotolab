// Monotone cubic (Fritsch–Carlson) through Lightroom curve points (0..255) -> 256-entry table 0..1.
export function curveTable(points) {
  const pts = [...points].map(([x, y]) => [+x, +y]).sort((a, b) => a[0] - b[0]);
  const out = new Float32Array(256);
  if (pts.length < 2) { for (let i = 0; i < 256; i++) out[i] = i / 255; return out; }
  const n = pts.length, xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / ((xs[i + 1] - xs[i]) || 1);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  let seg = 0;
  for (let x = 0; x < 256; x++) {
    let y;
    if (x <= xs[0]) y = ys[0];
    else if (x >= xs[n - 1]) y = ys[n - 1];
    else {
      while (x > xs[seg + 1]) seg++;
      const h = xs[seg + 1] - xs[seg], t = (x - xs[seg]) / h, t2 = t * t, t3 = t2 * t;
      y = (2 * t3 - 3 * t2 + 1) * ys[seg] + (t3 - 2 * t2 + t) * h * m[seg] +
          (-2 * t3 + 3 * t2) * ys[seg + 1] + (t3 - t2) * h * m[seg + 1];
    }
    out[x] = Math.max(0, Math.min(1, y / 255));
  }
  return out;
}

export function lookup(table, v) {
  const f = Math.max(0, Math.min(1, v)) * 255, i = Math.min(254, Math.floor(f));
  return table[i] + (table[i + 1] - table[i]) * (f - i);
}

export const isIdentityCurve = pts => pts.length === 2 && pts[0][0] === 0 && pts[0][1] === 0 && pts[1][0] === 255 && pts[1][1] === 255;
