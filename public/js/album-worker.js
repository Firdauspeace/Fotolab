// Renders one album sheet at full print size: {album, index (-1 = cover), info, quality} -> {blob} | {error}.
import { getPhoto } from './store.js';
import { renderRecipe } from './render-browser.js';
import { loadSource } from './raw-source.js';
import { drawSheet, sheetOf } from './album-render.js';

self.onmessage = async ({ data: { album, index, info, quality = 0.95 } }) => {
  try {
    const sheet = sheetOf(album, index), { sp } = sheet;
    const c = new OffscreenCanvas(sp.W, sp.H), g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    await drawSheet(g, sheet, 1, new Map(Object.entries(info)), async (id, maxSide) => {
      const p = await getPhoto(id);
      if (!p) return null;
      const { bitmap: bmp } = await loadSource(p, maxSide);
      try { return await renderRecipe(bmp, p.recipe, maxSide); } finally { bmp.close(); }
    });
    self.postMessage({ blob: await c.convertToBlob({ type: 'image/jpeg', quality }) });
  } catch (e) {
    self.postMessage({ error: String(e?.message || e) });
  }
};
