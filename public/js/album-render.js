// Draws one album sheet (the cover or a spread) onto a 2D context. Same code for the on-screen preview and the
// full-size export (worker), so what the owner sees is what gets printed.
import { pageRects, pageBox, spreadPx, coverPx, sizeById } from './core/album/geometry.js';
import { smartCrop, faceBoxes, adjustedCrop } from './core/album/crop.js';
import { FONTS } from './core/fonts.js';

// ---- fonts (bundled, so text prints the same offline; each loads only when a text uses it) ----
export { FONTS };
const loaded = new Map();
export function ensureFont(id) {
  const f = FONTS[id] ?? FONTS.serif;
  if (!loaded.has(f.id)) loaded.set(f.id, (async () => {
    const face = new FontFace(f.family, `url(${f.url})`, { weight: f.weight });
    await face.load();
    (self.document?.fonts ?? self.fonts).add(face);
  })().catch(e => { loaded.delete(f.id); console.warn('font:', f.name, e); }));
  return loaded.get(f.id);
}
export const fontsOf = sheet => [...new Set(sheet.pages.flatMap(p => (p.page.texts ?? []).map(t => t.font)))];
export const ensureFonts = sheet => Promise.all(fontsOf(sheet).map(ensureFont));
export const fontCss = (t, px) => { const f = FONTS[t.font] ?? FONTS.serif; return `${f.weight} ${px}px "${f.family}", serif`; };
export const newText = cover => ({ text: 'Tajuk', x: 0.5, y: cover ? 0.82 : 0.5, font: 'serif', color: '#ffffff', size: 0.07 });

// ---- sheets ----
// index -1 = cover; otherwise a spread. pages: [{side: 'C'|'L'|'R', page}] where page = {tpl, photos, texts?, crops?}
export function sheetOf(album, index) {
  const size = sizeById(album.size);
  if (index < 0) {
    const c = album.cover ?? { photo: null, texts: [] };
    return { sp: coverPx(size), pages: [{ side: 'C', page: { tpl: 'cover', photos: c.photo ? [c.photo] : [], texts: c.texts ?? [], crops: c.crops } }] };
  }
  return { sp: spreadPx(size), pages: album.spreads[index].pages.map((page, i) => ({ side: i ? 'R' : 'L', page })) };
}

// Slot rectangles in print pixels: [{side, page (index), slot, id, rect}].
export function sheetSlots(sheet) {
  const out = [];
  sheet.pages.forEach(({ side, page }, pi) => {
    const rects = side === 'C' ? [{ x: 0, y: 0, w: sheet.sp.W, h: sheet.sp.H }] : pageRects(sheet.sp, side, page.tpl);
    rects.forEach((rect, si) => { if (si < page.photos.length && page.photos[si]) out.push({ side, page: pi, slot: si, id: page.photos[si], rect }); });
  });
  return out;
}

// The part of the photo shown in a slot: the owner's own crop if set, else the face-aware one.
export function cropFor(meta, page, id, slotAspect) {
  const adj = page.crops?.[id];
  return adj ? adjustedCrop(meta.aspect, slotAspect, adj) : smartCrop(meta.aspect, faceBoxes(meta.faces), slotAspect);
}

// Longest side (px) a photo of this aspect must have so its crop covers a w x h slot.
export function neededSide(aspect, crop, w, h) {
  const needW = w / crop.w, needH = h / crop.h;
  return Math.ceil(aspect >= 1 ? Math.max(needW, needH * aspect) : Math.max(needH, needW / aspect));
}

// Text block of one text in print pixels (centre-anchored, multi-line). ctx is used to measure.
export function textRect(ctx, sheet, pi, t) {
  const box = pageBox(sheet.sp, sheet.pages[pi].side), px = t.size * box.h;
  ctx.font = fontCss(t, px);
  const lines = String(t.text).split('\n'), lh = px * 1.25;
  const w = Math.max(px, ...lines.map(l => ctx.measureText(l).width)), h = lh * lines.length;
  const cx = box.x + t.x * box.w, cy = box.y + t.y * box.h;
  return { x: cx - w / 2, y: cy - h / 2, w, h, cx, cy, px, lh, lines };
}

// info: Map id -> {aspect, faces}; getImage(id, maxSide) -> image source (or null), may be async.
export async function drawSheet(ctx, sheet, scale, info, getImage) {
  const { sp } = sheet;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, Math.round(sp.W * scale), Math.round(sp.H * scale));
  for (const s of sheetSlots(sheet)) {
    const x = s.rect.x * scale, y = s.rect.y * scale, w = s.rect.w * scale, h = s.rect.h * scale;
    const meta = info.get(s.id), page = sheet.pages[s.page].page;
    const img = meta && await getImage(s.id, neededSide(meta.aspect, cropFor(meta, page, s.id, w / h), w, h));
    if (!img) { ctx.fillStyle = '#D9D9DE'; ctx.fillRect(x, y, w, h); continue; }
    const iw = img.width, ih = img.height;
    const c = cropFor({ ...meta, aspect: iw / ih }, page, s.id, w / h);
    ctx.drawImage(img, c.x * iw, c.y * ih, c.w * iw, c.h * ih, x, y, w, h);
  }
  await ensureFonts(sheet);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  sheet.pages.forEach(({ page }, pi) => {
    for (const t of page.texts ?? []) {
      if (!String(t.text).trim()) continue;
      const r = textRect(ctx, sheet, pi, t);
      ctx.save();
      ctx.font = fontCss(t, r.px * scale);
      ctx.fillStyle = t.color;
      if (t.color === '#ffffff') { ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = r.px * scale * 0.12; }
      r.lines.forEach((l, i) => ctx.fillText(l, r.cx * scale, (r.cy - r.h / 2 + r.lh * (i + 0.5)) * scale));
      ctx.restore();
    }
  });
}
