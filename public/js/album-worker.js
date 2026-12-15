// Renders one album sheet at full print size: {album, index (-1 = cover), info, print: {dpi, bleedMm, colour}, quality}
// -> {blob (JPEG with DPI and colour profile), w, h, bleed (px)} | {error}.
import { getPhoto } from './store.js';
import { renderRecipe } from './render-browser.js';
import { loadSource } from './raw-source.js';
import { drawSheet, sheetOf } from './album-render.js';
import { setJpegMeta } from './core/jpegmeta.js';
import { buildIcc, srgbToAdobe } from './core/print/icc.js';

self.onmessage = async ({ data: { album, index, info, quality = 0.95, print = {} } }) => {
  try {
    const sheet = sheetOf(album, index, print), { sp } = sheet;
    const c = new OffscreenCanvas(sp.W, sp.H), g = c.getContext('2d', { willReadFrequently: print.colour === 'adobe' });
    g.imageSmoothingQuality = 'high';
    await drawSheet(g, sheet, 1, new Map(Object.entries(info)), async (id, maxSide) => {
      const p = await getPhoto(id);
      if (!p) return null;
      const { bitmap: bmp } = await loadSource(p, maxSide);
      try { return await renderRecipe(bmp, p.recipe, maxSide); } finally { bmp.close(); }
    });
    if (print.colour === 'adobe') { // in strips, so a big spread doesn't need a second full copy
      const strip = 512;
      for (let y = 0; y < sp.H; y += strip) { const h = Math.min(strip, sp.H - y), img = g.getImageData(0, y, sp.W, h); srgbToAdobe(img); g.putImageData(img, 0, y); }
    }
    const jpeg = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality })).arrayBuffer());
    const blob = new Blob([setJpegMeta(jpeg, { dpi: sp.dpi, icc: buildIcc(print.colour || 'srgb') })], { type: 'image/jpeg' });
    self.postMessage({ blob, w: sp.W, h: sp.H, bleed: sp.bleed });
  } catch (e) {
    self.postMessage({ error: String(e?.message || e) });
  }
};
