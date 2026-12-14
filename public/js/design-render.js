// Draws a free-form ("design") album spread: background colour, then each layer bottom first.
// Same code for the on-screen preview, the strip thumbnails and the full-size export.
import { smartCrop, faceBoxes, adjustedCrop } from './core/album/crop.js';
import { blendOp } from './core/layers.js';
import { bitmapOf } from './layers-render.js';
import { ensureFont, fontCss } from './font-load.js';

const E = 0.0005;
// Box of an item in print px. Edges on the trim line run out into the bleed (full-bleed photos and backgrounds).
export function itemRect(it, sp) {
  let x0 = sp.bleed + it.x * sp.trimW, y0 = sp.bleed + it.y * sp.trimH;
  let x1 = x0 + it.w * sp.trimW, y1 = y0 + it.h * sp.trimH;
  if (!it.rotate) {
    if (it.x <= E) x0 = 0; if (it.y <= E) y0 = 0;
    if (it.x + it.w >= 1 - E) x1 = sp.W; if (it.y + it.h >= 1 - E) y1 = sp.H;
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// Text block of a text item in print px (centre-anchored, multi-line).
export function designTextRect(ctx, it, sp) {
  const px = it.size * sp.trimH, lines = String(it.text || ' ').split('\n'), lh = px * 1.25;
  ctx.font = fontCss(it, px);
  const w = Math.max(px * 0.5, ...lines.map(l => ctx.measureText(l).width)), h = lh * lines.length;
  const cx = sp.bleed + it.x * sp.trimW, cy = sp.bleed + it.y * sp.trimH;
  return { x: cx - w / 2, y: cy - h / 2, w, h, cx, cy, px, lh, lines };
}

// Inner (picture) box of a photo item, and its crop.
export function photoInner(it, r, sp) {
  const b = (it.border || 0) * sp.trimH;
  return { x: r.x + b, y: r.y + b, w: Math.max(1, r.w - 2 * b), h: Math.max(1, r.h - 2 * b) };
}
export const designCrop = (it, meta, aspect) => (it.adj ? adjustedCrop(meta.aspect, aspect, it.adj) : smartCrop(meta.aspect, faceBoxes(meta.faces), aspect));

const shapePath = (g, it, x, y, w, h) => {
  g.beginPath();
  if (it.shape === 'oval') g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else g.rect(x, y, w, h);
};

export const designFonts = d => [...new Set(d.items.filter(i => i.kind === 'text').map(i => i.font))];

// info: Map id -> {aspect, faces}; getImage(id, maxSide) -> image source or null. opts.hide: uid not to draw (being edited).
export async function drawDesign(ctx, sheet, scale, info, getImage, opts = {}) {
  const { sp, design } = sheet;
  ctx.save();
  ctx.fillStyle = design.bg || '#ffffff';
  ctx.fillRect(0, 0, Math.round(sp.W * scale), Math.round(sp.H * scale));
  await Promise.all(designFonts(design).map(ensureFont));
  for (const it of design.items) {
    if (it.hidden || it.uid === opts.hide) continue;
    ctx.save();
    ctx.globalAlpha = it.opacity ?? 1;
    ctx.globalCompositeOperation = blendOp(it.blend);
    ctx.imageSmoothingQuality = 'high';
    try {
      if (it.kind === 'text') await drawText(ctx, it, sp, scale);
      else {
        const r = itemRect(it, sp);
        ctx.translate((r.x + r.w / 2) * scale, (r.y + r.h / 2) * scale);
        ctx.rotate(((it.rotate || 0) * Math.PI) / 180);
        const x = -r.w / 2 * scale, y = -r.h / 2 * scale, w = r.w * scale, h = r.h * scale;
        if (it.kind === 'image') ctx.drawImage(await bitmapOf(it.blob), x, y, w, h);
        else await drawPhoto(ctx, it, sp, scale, { x, y, w, h }, r, info, getImage);
      }
    } finally { ctx.restore(); }
  }
  ctx.restore();
}

async function drawPhoto(g, it, sp, scale, box, r, info, getImage) {
  const { x, y, w, h } = box, b = (it.border || 0) * sp.trimH * scale;
  if (it.shadow || b > 0) {
    g.save();
    if (it.shadow) { g.shadowColor = 'rgba(0,0,0,0.28)'; g.shadowBlur = Math.max(2, 0.012 * sp.trimH * scale); g.shadowOffsetY = 0.004 * sp.trimH * scale; }
    g.fillStyle = b > 0 ? '#ffffff' : '#000000';
    shapePath(g, it, x, y, w, h); g.fill();
    g.restore();
  }
  const ix = x + b, iy = y + b, iw = Math.max(1, w - 2 * b), ih = Math.max(1, h - 2 * b);
  shapePath(g, it, ix, iy, iw, ih); g.clip();
  const meta = it.photo && info.get(it.photo);
  if (!meta) { g.fillStyle = '#DCDCE2'; g.fillRect(ix, iy, iw, ih); return; }
  const inner = photoInner(it, r, sp), c0 = designCrop(it, meta, inner.w / inner.h);
  const need = Math.ceil(Math.max(inner.w / c0.w, inner.h / c0.h) * Math.max(1, meta.aspect, 1 / meta.aspect));
  const img = await getImage(it.photo, Math.min(12000, need));
  if (!img) { g.fillStyle = '#DCDCE2'; g.fillRect(ix, iy, iw, ih); return; }
  const c = designCrop(it, { ...meta, aspect: img.width / img.height }, inner.w / inner.h);
  g.drawImage(img, c.x * img.width, c.y * img.height, c.w * img.width, c.h * img.height, ix, iy, iw, ih);
}

async function drawText(g, it, sp, scale) {
  if (!String(it.text).trim()) return;
  await ensureFont(it.font);
  const r = designTextRect(g, it, sp);
  g.translate(r.cx * scale, r.cy * scale);
  g.rotate(((it.rotate || 0) * Math.PI) / 180);
  g.font = fontCss(it, r.px * scale);
  g.fillStyle = it.color; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (it.color === '#ffffff') { g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = r.px * scale * 0.12; }
  r.lines.forEach((l, i) => g.fillText(l, 0, (-r.h / 2 + r.lh * (i + 0.5)) * scale));
}
