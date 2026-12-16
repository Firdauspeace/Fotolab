// One photo -> finished JPEG: {id, opts} -> {id, name, blob} | {id, error}
// opts: {quality 1-100, size/long/inches/dpi (see core/export-opts.js), exif, watermark: {blob, corner, size, opacity}}
import { getPhoto } from './store.js';
import { renderRecipe, forgetLut } from './render-browser.js';
import { loadSource } from './raw-source.js';
import { framedSize } from './core/frame.js';
import { outSize } from './core/export-opts.js';
import { setJpegMeta } from './core/jpegmeta.js';
import { readExif } from './core/exif.js';

function drawWatermark(c, logo, { corner = 'br', size = 0.15, opacity = 0.8 }) {
  const g = c.getContext('2d'), L = Math.max(c.width, c.height);
  const w = Math.max(8, Math.round(L * size)), h = Math.round((w * logo.height) / logo.width);
  const m = Math.round(Math.min(c.width, c.height) * 0.03);
  const x = corner.includes('l') ? m : corner === 'c' ? (c.width - w) / 2 : c.width - w - m;
  const y = corner.includes('t') ? m : corner === 'c' ? (c.height - h) / 2 : c.height - h - m;
  g.globalAlpha = opacity; g.drawImage(logo, x, y, w, h); g.globalAlpha = 1;
}

self.onmessage = async ({ data: { id, opts = {}, quality, clearLuts } }) => {
  let p;
  try {
    if (clearLuts) for (const k of clearLuts) forgetLut(k);
    p = await getPhoto(id);
    const r = p.recipe, f = r.frame;
    // output size: the framed photo, then the size setting (never upscaled)
    const t = (r.orient || 0) % 180, W = (t ? p.h : p.w) || 0, H = (t ? p.w : p.h) || 0;
    const want = W ? outSize(framedSize(W, H, f).w, framedSize(W, H, f).h, opts).maxSide : (opts.size === 'long' ? opts.long : 0);
    const srcMax = want ? Math.ceil(want / Math.min(1, Math.max(f?.w ?? 1, f?.h ?? 1))) : 0;
    const { bitmap: bmp } = await loadSource(p, srcMax);
    const fs = framedSize(bmp.width, bmp.height, f), o = outSize(fs.w, fs.h, opts);
    const c = await renderRecipe(bmp, r, o.maxSide);
    bmp.close();
    if (opts.watermark?.blob) { const logo = await createImageBitmap(opts.watermark.blob); drawWatermark(c, logo, opts.watermark); logo.close(); }
    const q = (opts.quality ?? (quality != null ? quality * 100 : 95)) / 100;
    const jpeg = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: q })).arrayBuffer());
    let meta = null;
    if (opts.exif) meta = p.meta || (p.raw ? null : readExif(await (p.original ?? p.blob).slice(0, 512 * 1024).arrayBuffer()));
    const blob = new Blob([setJpegMeta(jpeg, { dpi: opts.dpi || 72, exif: meta })], { type: 'image/jpeg' });
    self.postMessage({ id, name: p.name, blob });
  } catch (e) {
    self.postMessage({ id, name: p?.name, error: String(e?.message || e) });
  }
};
