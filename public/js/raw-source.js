// Where a photo's pixels come from. RAW whose original is still on disk: re-read and developed from the real
// 16-bit data. Otherwise (browser, file moved, drive unplugged): the full-size JPEG kept at import.
import { decodeLinear } from './raw.js';
import { developLinear, downscaleLinear, sharpenNoise, DEVELOP_DEFAULTS } from './core/develop-raw.js';
import { decode, markDeveloped } from './render-browser.js';

// -> {w, h, data: Uint16Array linear RGB} | null (not RAW, no path, or the file can't be read now)
export async function loadLinear(rec, { half = false } = {}) {
  const path = rec?.raw && rec.source?.path;
  if (!path) return null;
  try {
    const r = await fetch(`/api/file?path=${encodeURIComponent(path)}`, { headers: { 'x-fotolab': '1' }, cache: 'no-store' });
    if (!r.ok) return null;
    return await decodeLinear(new Uint8Array(await r.arrayBuffer()), half);
  } catch (e) { console.warn('RAW original not readable', path, e); return null; }
}

// Linear data -> developed ImageBitmap (marked so renderBase doesn't develop it twice). fullW = original width.
export async function developBitmap(lin, develop, maxSide = 0, fullW = lin.w) {
  const s = downscaleLinear(lin.data, lin.w, lin.h, maxSide);
  const d = develop || DEVELOP_DEFAULTS;
  const img = new ImageData(developLinear(s.data, s.w * s.h, d, { base: 'raw' }), s.w, s.h);
  sharpenNoise(img, d, s.w / fullW);
  const bmp = await createImageBitmap(img);
  markDeveloped(bmp);
  return bmp;
}

// A JPEG / PNG kept only as a reference (desktop catalog): the original file from its folder, or null if it's away.
export async function loadOriginal(rec) {
  const path = rec?.linked && rec.source?.path;
  if (!path) return null;
  try {
    const r = await fetch(`/api/file?path=${encodeURIComponent(path)}`, { headers: { 'x-fotolab': '1' }, cache: 'no-store' });
    return r.ok ? await r.blob() : null;
  } catch { return null; }
}

// -> {bitmap, developed, fromOriginal}
export async function loadSource(rec, maxSide = 0) {
  if (rec?.linked) {
    const orig = await loadOriginal(rec);
    return { bitmap: await decode(orig ?? rec.blob), developed: false, fromOriginal: !!orig };
  }
  const lin = await loadLinear(rec, { half: maxSide > 0 && rec.w > 0 && maxSide * 2.2 <= Math.max(rec.w, rec.h) });
  if (lin) {
    const fullW = rec.w || lin.w;
    return { bitmap: await developBitmap(lin, rec.recipe?.develop, maxSide, fullW), developed: true, fromOriginal: true };
  }
  return { bitmap: await decode(rec.original ?? rec.blob), developed: false, fromOriginal: !!rec.original };
}
