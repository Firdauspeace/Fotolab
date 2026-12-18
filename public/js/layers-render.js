// Draws recipe.layers over/under the rendered photo. Same code for the editor, thumbnails, album and export.
import { blendOp, layerBox } from './core/layers.js';
import { ensureFont, fontCss } from './font-load.js';

function canvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}
const bitmaps = new WeakMap(); // Blob -> Promise<ImageBitmap>
export const bitmapOf = blob => { if (!bitmaps.has(blob)) bitmaps.set(blob, createImageBitmap(blob)); return bitmaps.get(blob); };

// Content `src` (w x h) with `mask` (Blob, ImageBitmap or canvas; alpha = shown) applied, at w x h.
async function masked(src, mask, w, h) {
  const t = canvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))), g = t.getContext('2d');
  g.drawImage(src, 0, 0, t.width, t.height);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(mask instanceof Blob ? await bitmapOf(mask) : mask, 0, 0, t.width, t.height);
  return t;
}

// Text block of a text layer in output px: {cx, cy, w, h, rad, px, lines}.
export function textBox(g, l, W, H) {
  const px = l.size * Math.min(W, H), lines = String(l.text || ' ').split('\n');
  g.font = fontCss(l, px);
  const w = Math.max(...lines.map(s => g.measureText(s).width), px * 0.5);
  return { cx: l.x * W, cy: l.y * H, w, h: lines.length * px * 1.25, rad: ((l.rotate || 0) * Math.PI) / 180, px, lines };
}

// Box of any layer (for hit testing and outlines).
export async function boxOf(g, l, W, H) {
  if (l.kind === 'text') { await ensureFont(l.font); return textBox(g, l, W, H); }
  if (l.kind === 'image') return layerBox(l, W, H, l.aspect);
  return { cx: (l.x ?? 0.5) * W, cy: (l.y ?? 0.5) * H, w: W * (l.scale ?? 1), h: H * (l.scale ?? 1), rad: (l.rotate || 0) * Math.PI / 180 };
}

// base: the rendered photo. live: {id, mask (canvas)} while a mask is being painted.
export async function compositeLayers(base, layers, live = null, transparent = false) {
  const W = base.width, H = base.height, out = canvas(W, H), g = out.getContext('2d');
  if (!transparent) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H); }
  g.imageSmoothingQuality = 'high';
  for (const l of layers) {
    if (l.visible === false) continue;
    const mask = live?.id === l.id ? live.mask : l.mask;
    g.save();
    g.globalAlpha = l.opacity ?? 1;
    g.globalCompositeOperation = blendOp(l.blend);
    if (l.kind === 'base') {
      const b = await boxOf(g, l, W, H);
      g.translate(b.cx, b.cy); g.rotate(b.rad);
      g.drawImage(mask ? await masked(base, mask, W, H) : base, -b.w / 2, -b.h / 2, b.w, b.h);
    } else if (l.kind === 'image' && l.blob) {
      const bmp = await bitmapOf(l.blob), b = layerBox(l, W, H, l.aspect);
      const content = mask ? await masked(bmp, mask, Math.min(bmp.width, Math.max(8, b.w)), Math.min(bmp.height, Math.max(8, b.h))) : bmp;
      g.translate(b.cx, b.cy); g.rotate(b.rad);
      g.drawImage(content, -b.w / 2, -b.h / 2, b.w, b.h);
    } else if (l.kind === 'text') {
      await ensureFont(l.font);
      const b = textBox(g, l, W, H), lh = b.px * 1.25;
      g.translate(b.cx, b.cy); g.rotate(b.rad);
      g.fillStyle = l.color || '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      if ((l.color || '#ffffff').toLowerCase() === '#ffffff') { g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = b.px * 0.12; }
      b.lines.forEach((s, i) => g.fillText(s, 0, (i - (b.lines.length - 1) / 2) * lh));
    }
    g.restore();
  }
  return out;
}
