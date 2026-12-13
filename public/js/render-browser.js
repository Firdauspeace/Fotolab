// Browser glue: decode photo + fill assets, run the pure renderer on a canvas. Works in pages and workers.
import { renderPixels } from './core/render.js';
import { applyLut } from './core/lut.js';
import { framedSize, isExpand, blendOriginal } from './core/frame.js';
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

// Render `bitmap` with `recipe`; the output's longest side <= maxSide (0 = full size). Returns the canvas.
// Order: AI fills and retouch on the original pixels, then the composition frame (crop / AI expansion),
// then the preset over the whole output so an AI-made border gets the same colour.
export async function renderRecipe(bitmap, recipe, maxSide = 0) {
  const f = recipe.frame || null;
  const { w: OW, h: OH, s } = framedSize(bitmap.width, bitmap.height, f, maxSide);
  const W = Math.max(1, Math.round(bitmap.width * s)), H = Math.max(1, Math.round(bitmap.height * s));
  const c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, 0, 0, W, H);
  const img = g.getImageData(0, 0, W, H);
  const fills = [];
  for (const fl of recipe.fills || []) {
    const x = Math.max(0, Math.round(fl.box.x * W)), y = Math.max(0, Math.round(fl.box.y * H));
    const w = Math.max(1, Math.min(W - x, Math.round(fl.box.w * W))), h = Math.max(1, Math.min(H - y, Math.round(fl.box.h * H)));
    const patch = await pixelsOf(fl.patchPng, w, h);
    const m = await pixelsOf(fl.maskPng, w, h);
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = m.data[i * 4];
    fills.push({ box: { x, y, w, h }, patch, mask });
  }
  const lut = await lutFor(recipe.presetId);
  if (!f) {
    renderPixels(img, recipe, { lut, fills });
    g.putImageData(img, 0, 0);
    return c;
  }
  renderPixels(img, recipe, { lut: null, fills });
  const out = canvas(OW, OH), og = out.getContext('2d', { willReadFrequently: true });
  const ox = Math.round((-f.x / f.w) * OW), oy = Math.round((-f.y / f.h) * OH);
  let o;
  if (isExpand(f)) {
    if (recipe.expand?.patchPng) {
      const bmp = await createImageBitmap(recipe.expand.patchPng);
      og.drawImage(bmp, 0, 0, OW, OH); bmp.close();
    } else { og.fillStyle = '#808080'; og.fillRect(0, 0, OW, OH); }
    o = og.getImageData(0, 0, OW, OH);
    const sides = { l: f.x < 0, t: f.y < 0, r: f.x + f.w > 1, b: f.y + f.h > 1 };
    blendOriginal(o, img, ox, oy, Math.round(0.015 * Math.max(OW, OH)), sides);
  } else {
    g.putImageData(img, 0, 0);
    og.drawImage(c, ox, oy);
    o = og.getImageData(0, 0, OW, OH);
  }
  if (lut && recipe.presetId) applyLut(o, lut, recipe.amount ?? 1);
  og.putImageData(o, 0, 0);
  return out;
}
