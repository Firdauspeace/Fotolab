// Draws one album spread onto a 2D context. Used for the on-screen preview and the full-size export (worker).
import { pageRects } from './core/album/geometry.js';
import { smartCrop, faceBoxes } from './core/album/crop.js';

// Slot rectangles of a spread in print pixels: [{side, page, slot, id, rect}].
export function spreadSlots(sp, spread) {
  const out = [];
  spread.pages.forEach((page, pi) => {
    const side = pi === 0 ? 'L' : 'R';
    pageRects(sp, side, page.tpl).forEach((rect, si) => {
      if (si < page.photos.length) out.push({ side, page: pi, slot: si, id: page.photos[si], rect });
    });
  });
  return out;
}

// Longest side (px) a photo of this aspect must have so its crop covers a w x h slot.
export function neededSide(aspect, crop, w, h) {
  const needW = w / crop.w, needH = h / crop.h;           // full-image size in px
  return Math.ceil(aspect >= 1 ? Math.max(needW, needH * aspect) : Math.max(needH, needW / aspect));
}

// info: Map id -> {aspect, faces}; getImage(id, maxSide) -> image source (or null), may be async.
export async function drawSpread(ctx, sp, scale, spread, info, getImage) {
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, Math.round(sp.W * scale), Math.round(sp.H * scale));
  for (const s of spreadSlots(sp, spread)) {
    const x = s.rect.x * scale, y = s.rect.y * scale, w = s.rect.w * scale, h = s.rect.h * scale;
    const meta = info.get(s.id);
    const img = meta && await getImage(s.id, neededSide(meta.aspect, smartCrop(meta.aspect, faceBoxes(meta.faces), w / h), w, h));
    if (!img) { ctx.fillStyle = '#D9D9DE'; ctx.fillRect(x, y, w, h); continue; }
    const iw = img.width, ih = img.height;
    const c = smartCrop(iw / ih, faceBoxes(meta.faces), w / h);
    ctx.drawImage(img, c.x * iw, c.y * ih, c.w * iw, c.h * ih, x, y, w, h);
  }
}
