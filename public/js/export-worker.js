import { getPhoto } from './store.js';
import { decode, renderRecipe, forgetLut } from './render-browser.js';

self.onmessage = async ({ data: { id, quality, clearLuts } }) => {
  try {
    if (clearLuts) for (const k of clearLuts) forgetLut(k);
    const p = await getPhoto(id);
    const bmp = await decode(p.blob);
    const c = await renderRecipe(bmp, p.recipe, 0);
    bmp.close();
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality });
    self.postMessage({ id, name: p.name, blob });
  } catch (e) {
    self.postMessage({ id, error: String(e?.message || e) });
  }
};
