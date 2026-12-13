// Renders one album spread at full print size: {album, index, info, quality} -> {blob} | {error}.
import { getPhoto } from './store.js';
import { decode, renderRecipe } from './render-browser.js';
import { SIZES, spreadPx } from './core/album/geometry.js';
import { drawSpread } from './album-render.js';

self.onmessage = async ({ data: { album, index, info, quality = 0.95 } }) => {
  try {
    const sp = spreadPx(SIZES.find(s => s.id === album.size) ?? SIZES[0]);
    const c = new OffscreenCanvas(sp.W, sp.H), g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    await drawSpread(g, sp, 1, album.spreads[index], new Map(Object.entries(info)), async (id, maxSide) => {
      const p = await getPhoto(id);
      if (!p) return null;
      const bmp = await decode(p.blob);
      try { return await renderRecipe(bmp, p.recipe, maxSide); } finally { bmp.close(); }
    });
    self.postMessage({ blob: await c.convertToBlob({ type: 'image/jpeg', quality }) });
  } catch (e) {
    self.postMessage({ error: String(e?.message || e) });
  }
};
