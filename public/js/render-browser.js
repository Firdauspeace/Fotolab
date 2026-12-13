// Browser glue: decode photo + fill assets, run the pure renderer on a canvas. Works in pages and workers.
import { renderPixels } from './core/render.js';
import { getPreset } from './store.js';

export const decode = blob => createImageBitmap(blob, { imageOrientation: 'from-image' });

function canvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}

async function pixelsOf(blob, w, h) {
  const bmp = await createImageBitmap(blob);
  const c = canvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, w, h); bmp.close();
  return g.getImageData(0, 0, w, h);
}

const lutCache = new Map();
async function lutFor(presetId) {
  if (!presetId) return null;
  if (!lutCache.has(presetId)) lutCache.set(presetId, (await getPreset(presetId))?.lut ?? null);
  return lutCache.get(presetId);
}
export const forgetLut = id => lutCache.delete(id);

// Render `bitmap` with `recipe`, longest side <= maxSide (0 = full size). Returns the canvas.
export async function renderRecipe(bitmap, recipe, maxSide = 0) {
  const s = maxSide ? Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height)) : 1;
  const W = Math.max(1, Math.round(bitmap.width * s)), H = Math.max(1, Math.round(bitmap.height * s));
  const c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, 0, 0, W, H);
  const img = g.getImageData(0, 0, W, H);
  const fills = [];
  for (const f of recipe.fills || []) {
    const x = Math.max(0, Math.round(f.box.x * W)), y = Math.max(0, Math.round(f.box.y * H));
    const w = Math.max(1, Math.min(W - x, Math.round(f.box.w * W))), h = Math.max(1, Math.min(H - y, Math.round(f.box.h * H)));
    const patch = await pixelsOf(f.patchPng, w, h);
    const m = await pixelsOf(f.maskPng, w, h);
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = m.data[i * 4];
    fills.push({ box: { x, y, w, h }, patch, mask });
  }
  renderPixels(img, recipe, { lut: await lutFor(recipe.presetId), fills });
  g.putImageData(img, 0, 0);
  return c;
}
