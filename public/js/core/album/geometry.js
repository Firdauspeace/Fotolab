// Spread geometry in print pixels.
import { tplById } from './layout.js';

export const SIZES = [
  { id: '12x36', w: 36, h: 12, label: '12×36 inci' },
  { id: '12x30', w: 30, h: 12, label: '12×30 inci' },
  { id: '10x30', w: 30, h: 10, label: '10×30 inci' },
  { id: '8x24', w: 24, h: 8, label: '8×24 inci' },
];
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
