// Editor histogram (top of the right panel, like Lightroom) and the camera line under it.
export function histogramBins(data, step = 4) {
  const r = new Uint32Array(256), g = new Uint32Array(256), b = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4 * step) { r[data[i]]++; g[data[i + 1]]++; b[data[i + 2]]++; }
  return { r, g, b };
}
export function drawHistogram(src) {
  const cv = document.getElementById('ed-histo'); if (!cv || !src?.width) return;
  const s = Math.min(1, 320 / Math.max(src.width, src.height)), w = Math.max(1, Math.round(src.width * s)), h = Math.max(1, Math.round(src.height * s));
  const tmp = new OffscreenCanvas(w, h), t = tmp.getContext('2d', { willReadFrequently: true });
  t.drawImage(src, 0, 0, w, h);
  const { r, g, b } = histogramBins(t.getImageData(0, 0, w, h).data, 1);
  const W = cv.width, H = cv.height, c = cv.getContext('2d');
  let max = 1; for (const a of [r, g, b]) for (let i = 2; i < 254; i++) max = Math.max(max, a[i]); // ends clip a lot: ignore them for the scale
  c.clearRect(0, 0, W, H);
  c.globalCompositeOperation = 'lighter';
  for (const [a, col] of [[r, '#e5484d'], [g, '#46a758'], [b, '#3e63dd']]) {
    c.fillStyle = col; c.globalAlpha = 0.85; c.beginPath(); c.moveTo(0, H);
    for (let i = 0; i < 256; i++) c.lineTo((i / 255) * W, H - Math.min(1, Math.sqrt(a[i] / max)) * (H - 4));
    c.lineTo(W, H); c.closePath(); c.fill();
  }
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  // clipping warnings: lit corner when shadows or highlights are cut off
  const n = w * h, lo = (r[0] + g[0] + b[0]) / 3 / n, hi = (r[255] + g[255] + b[255]) / 3 / n;
  c.fillStyle = lo > 0.01 ? '#3e63dd' : '#ffffff22'; c.fillRect(3, 3, 9, 9);
  c.fillStyle = hi > 0.01 ? '#e5484d' : '#ffffff22'; c.fillRect(W - 12, 3, 9, 9);
  cv.title = `Bayang terpotong ${(lo * 100).toFixed(1)}% · cerah terbakar ${(hi * 100).toFixed(1)}%`;
}
const shutterText = s => (s >= 1 ? `${+s.toFixed(1)}s` : `1/${Math.round(1 / s)}s`);
export function exifLine(p) {
  const m = p?.meta || {}, bits = [];
  if (m.iso) bits.push(`ISO ${m.iso}`);
  if (m.focal) bits.push(`${Math.round(m.focal)} mm`);
  if (m.aperture) bits.push(`f/${m.aperture}`);
  if (m.shutter) bits.push(shutterText(m.shutter));
  const cam = [m.model, m.lens].filter(Boolean).join(' · ');
  return [bits.join('   '), cam].filter(Boolean).join('\n') || 'Tiada maklumat kamera';
}
