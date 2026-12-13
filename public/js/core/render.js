// Pure renderer: recipe + decoded assets -> pixels. Same code for preview, thumbnails and full-res export.
import { applyLut } from './lut.js';
import { skinMask, smoothSkin, faceRadius } from './retouch.js';
import { featherMask, compositePatch } from './fillgeo.js';

export const defaultRecipe = () => ({ presetId: null, amount: 1, retouch: null, faces: null, fills: [] });

const scaleFaces = (faces, w, h) =>
  faces.map(f => ({ oval: f.oval.map(([x, y]) => [x * w, y * h]), exclude: f.exclude.map(p => p.map(([x, y]) => [x * w, y * h])) }));

// fills: [{box: {x,y,w,h} in pixels at this scale, patch: {data,width,height} box-sized, mask: box-sized 0..255}]
export function renderPixels(img, recipe, { lut = null, fills = [] } = {}) {
  for (const f of fills) {
    const { box } = f;
    const bin = new Uint8Array(box.w * box.h);
    for (let i = 0; i < bin.length; i++) bin[i] = f.mask[i] > 127 ? 1 : 0;
    const feather = featherMask(bin, box.w, box.h, Math.max(1, Math.round(Math.max(box.w, box.h) * 0.01)));
    // composite in box-local space
    const sub = { width: box.w, height: box.h, data: new Uint8ClampedArray(box.w * box.h * 4) };
    for (let y = 0; y < box.h; y++) {
      const gy = box.y + y; if (gy < 0 || gy >= img.height) continue;
      const s = (gy * img.width + box.x) * 4;
      sub.data.set(img.data.subarray(s, s + box.w * 4), y * box.w * 4);
    }
    compositePatch(sub, f.patch, { x: 0, y: 0, w: box.w, h: box.h }, feather);
    for (let y = 0; y < box.h; y++) {
      const gy = box.y + y; if (gy < 0 || gy >= img.height) continue;
      img.data.set(sub.data.subarray(y * box.w * 4, (y + 1) * box.w * 4), (gy * img.width + box.x) * 4);
    }
  }
  if (recipe.retouch && recipe.faces?.length && recipe.retouch.smooth > 0) {
    const faces = scaleFaces(recipe.faces, img.width, img.height);
    smoothSkin(img, skinMask(img, faces), { ...recipe.retouch, radius: faceRadius(faces) * 2 });
  }
  if (lut && recipe.presetId) applyLut(img, lut, recipe.amount ?? 1);
}
