// Spread geometry in print pixels.
import { tplById } from './layout.js';

// Named by page size (landscape pages, as photographers order them); w x h is the open spread (two pages).
const P = (h, pw) => {
  const orient = pw > h ? 'landscape' : pw < h ? 'portrait' : 'square';
  const label = orient === 'landscape' ? `${h}×${pw} inci (spread ${h}×${2 * pw})` : orient === 'portrait' ? `${pw}×${h} inci tegak (spread ${2 * pw}×${h})` : `${h}×${pw} inci segi empat (spread ${2 * pw}×${h})`;
  return { id: `${h}x${pw}`, w: 2 * pw, h, orient, label };
};
export const SIZES = [P(10, 15), P(10, 18), P(8, 12), P(12, 18), P(12, 15), P(10, 8), P(12, 8), P(15, 10), P(10, 10), P(12, 12), P(8, 8)];
export const ORIENTS = [['landscape', 'Landskap'], ['portrait', 'Tegak'], ['square', 'Segi empat']];
const OLD_IDS = { '12x36': '12x18', '12x30': '12x15', '10x30': '10x15', '8x24': '8x12' }; // albums saved before sizes were per page
export const sizeById = id => SIZES.find(s => s.id === (OLD_IDS[id] ?? id)) ?? SIZES[0];
export const MARGIN_IN = 0.4, GUTTER_IN = 0.15;

export function spreadPx(size, dpi = 300, bleedMm = 3) {
  const b = bleedMm / 25.4;
  return { W: Math.round((size.w + 2 * b) * dpi), H: Math.round((size.h + 2 * b) * dpi), bleed: b * dpi, dpi, trimW: size.w * dpi, trimH: size.h * dpi };
}

export const pageAspect = size => (size.w / 2 - 2 * MARGIN_IN) / (size.h - 2 * MARGIN_IN);

const R = (x0, y0, x1, y1) => {
  const x = Math.round(x0), y = Math.round(y0);
  return { x, y, w: Math.round(x1) - x, h: Math.round(y1) - y };
};

export function pageRects(sp, side, tplId) {
  const tpl = tplById(tplId), b = sp.bleed, pw = sp.trimW / 2;
  const px0 = side === 'L' ? b : b + pw, px1 = px0 + pw, spine = b + pw;
  if (tpl.id === 'hero') return side === 'L' ? [R(0, 0, spine, sp.H)] : [R(spine, 0, sp.W, sp.H)];
  const m = MARGIN_IN * sp.dpi, g = (GUTTER_IN * sp.dpi) / 2;
  const cx = px0 + m, cy = b + m, cw = px1 - px0 - 2 * m, ch = sp.trimH - 2 * m;
  return tpl.slots.map(s => R(
    cx + s.x * cw + (s.x > 1e-9 ? g : 0),
    cy + s.y * ch + (s.y > 1e-9 ? g : 0),
    cx + (s.x + s.w) * cw - (s.x + s.w < 1 - 1e-9 ? g : 0),
    cy + (s.y + s.h) * ch - (s.y + s.h < 1 - 1e-9 ? g : 0),
  ));
}

// Cover: one page with bleed on every side.
export function coverPx(size, dpi = 300, bleedMm = 3) {
  const b = (bleedMm / 25.4) * dpi;
  const trimW = (size.w / 2) * dpi, trimH = size.h * dpi;
  return { W: Math.round(trimW + 2 * b), H: Math.round(trimH + 2 * b), bleed: b, dpi, trimW, trimH, cover: true };
}

// Trim box of one page in print pixels: side 'L' / 'R' of a spread, or 'C' for the cover.
export function pageBox(sp, side) {
  if (side === 'C') return { x: sp.bleed, y: sp.bleed, w: sp.trimW, h: sp.trimH };
  const pw = sp.trimW / 2;
  return { x: sp.bleed + (side === 'R' ? pw : 0), y: sp.bleed, w: pw, h: sp.trimH };
}
