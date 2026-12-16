// One photo -> finished JPEG: {id, opts} -> {id, name, blob} | {id, error}
// opts: {quality 1-100, size/long/inches/dpi (see core/export-opts.js), exif, watermark: {blob, corner, size, opacity}}
import { getPhoto } from './store.js';
import { renderRecipe, forgetLut } from './render-browser.js';
import { loadSource } from './raw-source.js';
import { framedSize } from './core/frame.js';
import { outSize } from './core/export-opts.js';
import { setJpegMeta } from './core/jpegmeta.js';
import { readExif } from './core/exif.js';
import { writeTiff, pngMeta, sharpenFor } from './core/filewrite.js';
import { buildIcc, srgbToAdobe } from './core/print/icc.js';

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
    let c = await renderRecipe(bmp, r, o.enlarged ? 0 : o.maxSide);
    bmp.close();
    if (o.enlarged) { // "Jangan besarkan" off: grow a small photo to the size asked for
      const big = new OffscreenCanvas(o.w, o.h), bg = big.getContext('2d'); bg.imageSmoothingQuality = 'high'; bg.drawImage(c, 0, 0, o.w, o.h); c = big;
    }
    if (opts.watermark?.blob) { const logo = await createImageBitmap(opts.watermark.blob); drawWatermark(c, logo, opts.watermark); logo.close(); }
    const format = opts.format || 'jpeg', colour = format === 'png' ? 'srgb' : opts.colour || 'srgb';
    // output sharpening and Adobe RGB, in strips so a big photo doesn't need a second full copy
    if ((opts.sharpen && opts.sharpen !== 'none') || colour === 'adobe' || format === 'tiff') {
      const g = c.getContext('2d', { willReadFrequently: true });
      if (opts.sharpen && opts.sharpen !== 'none') { const img = g.getImageData(0, 0, c.width, c.height); sharpenFor(img, opts.sharpen, opts.sharpenAmount); g.putImageData(img, 0, 0); }
      if (colour === 'adobe') for (let y = 0; y < c.height; y += 512) { const h = Math.min(512, c.height - y), img = g.getImageData(0, y, c.width, h); srgbToAdobe(img); g.putImageData(img, 0, y); }
    }
    const metaMode = opts.metadata || (opts.exif === false ? 'none' : 'all');
    const credit = { artist: opts.artist || '', copyright: opts.copyright || '' };
    let blob;
    if (format === 'tiff') {
      const img = c.getContext('2d').getImageData(0, 0, c.width, c.height);
      blob = new Blob([writeTiff(img, { dpi: opts.dpi || 300, icc: buildIcc(colour), ...(metaMode === 'none' ? {} : credit) })], { type: 'image/tiff' });
    } else if (format === 'png') {
      const png = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
      blob = new Blob([pngMeta(png, { dpi: opts.dpi || 72, ...(metaMode === 'none' ? {} : credit) })], { type: 'image/png' });
    } else {
      const q = (opts.quality ?? (quality != null ? quality * 100 : 95)) / 100;
      const jpeg = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: q })).arrayBuffer());
      let meta = null;
      if (metaMode === 'all') meta = { ...(p.meta || (p.raw ? {} : readExif(await (p.original ?? p.blob).slice(0, 512 * 1024).arrayBuffer())) || {}), ...credit };
      else if (metaMode === 'copyright' && (credit.artist || credit.copyright)) meta = credit;
      blob = new Blob([setJpegMeta(jpeg, { dpi: opts.dpi || 72, exif: meta, icc: colour === 'adobe' ? buildIcc('adobe') : null })], { type: 'image/jpeg' });
    }
    self.postMessage({ id, name: p.name, blob });
  } catch (e) {
    self.postMessage({ id, name: p?.name, error: String(e?.message || e) });
  }
};
