// Browser glue: decode photo + fill assets, run the pure renderer on a canvas. Works in pages and workers.
import { renderPixels } from './core/render.js';
import { applyEffect } from './core/effect-brush.js';
import { applyLut, buildLut } from './core/lut.js';
import { framedSize, isExpand, blendOriginal, rotateFill } from './core/frame.js';
import { getPreset } from './store.js';
import { compositeLayers } from './layers-render.js';
import { developImageData, sharpenNoise, isDefaultDevelop } from './core/develop-raw.js';
import { lensCorrect, hasLens, defringe } from './core/lens.js';
import { colourLut, clarity, texture, dehaze, grain, postVignette } from './core/effects.js';
import { applyMask, isPicturePart, mergeMaskPart, finishMaskAlpha, MASK_ADJUST } from './core/mask.js';
import { healSpots } from './core/heal.js';
import { removeStrokes } from './core/inpaint.js';
import { lensBlur } from './core/lensblur.js';

// a mask picture (PNG, white = selected) as alpha 0..1 at w x h
async function alphaOf(blob, w, h) {
  const p = await pixelsOf(blob, w, h), a = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = (p.data[i * 4 + 3] / 255) * (p.data[i * 4] / 255);
  return a;
}
// develop steps after the tone: optics, spots, colour mixer / grading, effects, masks, lens blur. Picture coordinates.
async function developMore(img, recipe) {
  const d = recipe.develop || {}, W = img.width, H = img.height;
  if (hasLens(d)) img.data.set(lensCorrect(img, d).data);
  if (d.defringe) defringe(img, d.defringe);
  if (recipe.heals?.length) healSpots(img, recipe.heals);
  if (recipe.removes?.length) removeStrokes(img, recipe.removes); // Buang: content-aware
  const cl = colourLut(d); if (cl) applyLut(img, cl);
  if (d.bw) { const a = img.data; for (let q = 0; q < a.length; q += 4) { const y = 0.299 * a[q] + 0.587 * a[q + 1] + 0.114 * a[q + 2]; a[q] = a[q + 1] = a[q + 2] = y; } } // hitam putih, after the colour mixer so its luminance sliders shape the grey
  if (d.dehaze) dehaze(img, d.dehaze);
  if (d.clarity) clarity(img, d.clarity);
  if (d.texture) texture(img, d.texture);
  for (const m of recipe.masks || []) {
    const adjusted = MASK_ADJUST.some(k => m.adjust?.[k]);
    if (m.hidden || !m.parts?.length || (!adjusted && !m.effect?.strength)) continue;
    let alpha = null;
    for (const part of m.parts) {
      const pic = isPicturePart(part.type) && part.png ? await alphaOf(part.png, W, H) : null;
      alpha = mergeMaskPart(alpha, part, img, pic);
    }
    alpha = finishMaskAlpha(alpha, m, img);
    if (adjusted) applyMask(img, alpha, m.adjust);
    if (m.effect) applyEffect(img, alpha, m.effect);
  }
  if (d.lensBlur) {
    const subj = recipe.blurSubject ? await alphaOf(recipe.blurSubject, W, H) : (() => { const a = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a[y * W + x] = Math.max(0, 1 - Math.hypot(x / W - 0.5, y / H - 0.5) * 3); return a; })();
    lensBlur(img, subj, d.lensBlur);
  }
}
// last, on the final (cropped) picture: vignette after crop and grain
function finishing(img, d) {
  if (!d) return;
  if (d.pvignette) postVignette(img, d.pvignette);
  if (d.grain) grain(img, d.grain, d.grainSize || 25);
}

export const decode = blob => createImageBitmap(blob, { imageOrientation: 'from-image' });
// Bitmaps already developed from RAW data (raw-source.js): renderBase must not develop them again.
const developed = new WeakSet(), oriented = new WeakSet();
export const markDeveloped = bmp => developed.add(bmp);
// Turned 90 / 180 / 270 degrees clockwise (recipe.orient). Marked so renderBase doesn't turn it twice.
export function orientBitmap(src, deg, flip = null) {
  deg = ((deg || 0) % 360 + 360) % 360;
  if (!deg && !flip) return src;
  const swap = deg % 180 !== 0, w = swap ? src.height : src.width, h = swap ? src.width : src.height;
  const c = canvas(w, h), g = c.getContext('2d');
  g.translate(w / 2, h / 2); g.rotate((deg * Math.PI) / 180); if (flip) g.scale(flip === 'h' ? -1 : 1, flip === 'v' ? -1 : 1); g.drawImage(src, -src.width / 2, -src.height / 2);
  oriented.add(c); if (developed.has(src)) developed.add(c);
  return c;
}
export const markOriented = bmp => oriented.add(bmp);
// The same as an ImageBitmap (face detection and the editor want bitmaps), still marked.
export async function orientImage(src, deg, flip = null) {
  if (!((deg || 0) % 360) && !flip) return src;
  const c = orientBitmap(src, deg, flip), b = await createImageBitmap(c);
  oriented.add(b); if (developed.has(src)) developed.add(b);
  return b;
}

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
export const looks = [
  ['Hangat', (r,g,b) => [r*1.08+.025,g*1.025,b*.92]],
  ['Lembut', (r,g,b) => [r*.86+.115,g*.87+.10,b*.9+.09]],
  ['Mono', (r,g,b) => Array(3).fill(.213*r+.715*g+.072*b)],
  ['Filem', (r,g,b) => [r*1.05+.015,g*.98+.018,b*.9+.055]],
  ['Sepia', (r,g,b) => [.393*r+.769*g+.189*b,.349*r+.686*g+.168*b,.272*r+.534*g+.131*b]],
].map(([name, transform], i) => ({ id:'studio-'+i, name, kind:'studio', lut:buildLut(transform, 17) }));
for (const p of looks) lutCache.set(p.id,p.lut);

function adjust(pixels, settings) {
  if (!settings) return;
  const { light=0, contrast=0, warmth=0, saturation=0 } = settings;
  const d = pixels.data;
  const k = 1 + contrast / 100, offset = light * 1.4 + 128*(1-k);
  for (let i=0; i<d.length; i+=4) {
    const y = .213*d[i] + .715*d[i+1] + .072*d[i+2];
    d[i] = (d[i] + (d[i]-y)*saturation/100)*k + offset + warmth*.45;
    d[i+1] = (d[i+1] + (d[i+1]-y)*saturation/100)*k + offset;
    d[i+2] = (d[i+2] + (d[i+2]-y)*saturation/100)*k + offset - warmth*.45;
  }
}
async function lutFor(presetId) {
  if (!presetId) return null;
  if (!lutCache.has(presetId)) lutCache.set(presetId, (await getPreset(presetId))?.lut ?? null);
  return lutCache.get(presetId);
}
export const forgetLut = id => lutCache.delete(id);

// Render `bitmap` with `recipe`; the output's longest side <= maxSide (0 = full size). Returns the canvas.
// Order: AI fills and retouch on the original pixels, then straighten, then the composition frame (crop / AI expansion),
// then the preset over the whole output so an AI-made border gets the same colour. Layers go on last, after the preset.
export async function renderRecipe(bitmap, recipe, maxSide = 0, live = null) {
  const base = await renderBase(bitmap, recipe, maxSide);
  return recipe.layers?.length ? compositeLayers(base, recipe.layers, live) : base;
}

// The photo itself, without layers (the editor caches this while layers move).
const bodyMasks = new WeakMap();
async function bodySkin(bitmap, r) {
  if (!r?.body && !r?.people?.some(p => p?.body)) return;
  if (!bodyMasks.has(bitmap)) {
    bodyMasks.set(bitmap, import('./segment.js').then(({ peopleParts }) => peopleParts(bitmap, 768))
      .then(({ w, h, bodySkin }) => ({ w, h, data: bodySkin }))
      .catch(() => { bodyMasks.delete(bitmap); return null; }));
  }
  return bodyMasks.get(bitmap);
}

export async function renderBase(bitmap, recipe, maxSide = 0) {
  if ((recipe.orient || recipe.flip) && !oriented.has(bitmap)) bitmap = orientBitmap(bitmap, recipe.orient, recipe.flip);
  const f = recipe.frame || null;
  const { w: OW, h: OH, s } = framedSize(bitmap.width, bitmap.height, f, maxSide);
  const W = Math.max(1, Math.round(bitmap.width * s)), H = Math.max(1, Math.round(bitmap.height * s));
  const c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, 0, 0, W, H);
  const img = g.getImageData(0, 0, W, H);
  // Develop (basic panel) comes first: everything else works on the developed photo.
  if (!isDefaultDevelop(recipe.develop) && !developed.has(bitmap)) {
    developImageData(img, recipe.develop);
    sharpenNoise(img, recipe.develop, W / bitmap.width);
  }
  await developMore(img, recipe); // also for RAW developed from the original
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
  const lut = await lutFor(recipe.presetId), rot = recipe.rotate || 0;
  const bodyMask = await bodySkin(bitmap, recipe.retouch);
  if (!f && !rot) {
    renderPixels(img, recipe, { lut, fills, bodyMask });
    adjust(img, recipe.adjustments);
    finishing(img, recipe.develop);
    g.putImageData(img, 0, 0);
    return c;
  }
  renderPixels(img, recipe, { lut: null, fills, bodyMask });
  g.putImageData(img, 0, 0);
  let src = c;
  if (rot) { // rotate about the centre, scaled up so no empty corners show
    src = canvas(W, H);
    const rg = src.getContext('2d', { willReadFrequently: true }), k = rotateFill(W, H, rot);
    rg.imageSmoothingQuality = 'high';
    rg.translate(W / 2, H / 2); rg.rotate((rot * Math.PI) / 180); rg.scale(k, k); rg.drawImage(c, -W / 2, -H / 2);
  }
  const fr = f || { x: 0, y: 0, w: 1, h: 1 };
  const out = canvas(OW, OH), og = out.getContext('2d', { willReadFrequently: true });
  const ox = Math.round((-fr.x / fr.w) * OW), oy = Math.round((-fr.y / fr.h) * OH);
  let o;
  if (isExpand(fr)) {
    if (recipe.expand?.patchPng) {
      const bmp = await createImageBitmap(recipe.expand.patchPng);
      og.drawImage(bmp, 0, 0, OW, OH); bmp.close();
    } else { og.fillStyle = '#808080'; og.fillRect(0, 0, OW, OH); }
    o = og.getImageData(0, 0, OW, OH);
    const sides = { l: fr.x < 0, t: fr.y < 0, r: fr.x + fr.w > 1, b: fr.y + fr.h > 1 };
    const srcImg = src === c ? img : src.getContext('2d').getImageData(0, 0, W, H);
    blendOriginal(o, srcImg, ox, oy, Math.round(0.015 * Math.max(OW, OH)), sides);
  } else {
    og.drawImage(src, ox, oy);
    o = og.getImageData(0, 0, OW, OH);
  }
  if (lut && recipe.presetId) applyLut(o, lut, recipe.amount ?? 1);
  adjust(o, recipe.adjustments);
  finishing(o, recipe.develop);
  og.putImageData(o, 0, 0);
  return out;
}
