// Semakan sebelum export: what might be wrong with a photo. Pure.
export const FLAG_TEXT = { gelap: 'Terlalu gelap', terbakar: 'Highlight terbakar', muka: 'Crop potong muka', belum: 'Belum diedit', kecil: 'Saiz kecil, mungkin kabur bila dicetak' };
export const DARK = 0.16, BURNT = 0.03;

// 8-bit render -> {median brightness 0..1, burnt: share of pixels with a channel at 254+}
export function toneStats(img) {
  const d = img.data, n = d.length / 4, hist = new Uint32Array(256);
  let burnt = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    hist[Math.round(0.299 * r + 0.587 * g + 0.114 * b)]++;
    if (r >= 254 || g >= 254 || b >= 254) burnt++;
  }
  let c = 0, m = 0; for (; m < 256; m++) { c += hist[m]; if (c >= n / 2) break; }
  return { median: m / 255, burnt: burnt / n };
}

// faces: normalised ovals on the original; frame: crop (normalised), null = whole photo
export function faceCut(faces, frame) {
  if (!frame || !faces?.length) return false;
  const tol = 0.01;
  return faces.some(f => {
    const xs = f.oval.map(p => p[0]), ys = f.oval.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const ix = Math.min(x1, frame.x + frame.w) - Math.max(x0, frame.x), iy = Math.min(y1, frame.y + frame.h) - Math.max(y0, frame.y);
    if (ix <= 0 || iy <= 0) return false; // the face isn't in the picture at all
    return x0 < frame.x - tol || y0 < frame.y - tol || x1 > frame.x + frame.w + tol || y1 > frame.y + frame.h + tol;
  });
}

// base: stats of the photo before editing; burnt light that was already in the camera file isn't blamed on the edit
export function checkFlags({ stats, base = null, edited, faceCut: cut = false, upscale = false }) {
  const f = [];
  if (stats?.median < DARK) f.push('gelap');
  if (stats?.burnt > BURNT && (!base || stats.burnt > base.burnt + 0.02)) f.push('terbakar');
  if (cut) f.push('muka');
  if (!edited) f.push('belum');
  if (upscale) f.push('kecil');
  return f;
}
