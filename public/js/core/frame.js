// Composition frame: {x, y, w, h} normalised to the original photo.
// Inside [0,1] it is a crop; reaching beyond it is an expansion that the AI fills.
import { smartCrop, faceBoxes } from './album/crop.js';

export const RATIOS = [['Asal', null], ['1:1', 1], ['4:5', 4 / 5], ['2:3', 2 / 3], ['3:2', 3 / 2], ['16:9', 16 / 9]];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const EPS = 1e-9;

export const isExpand = f => !!f && (f.x < -EPS || f.y < -EPS || f.x + f.w > 1 + EPS || f.y + f.h > 1 + EPS);
export const frameAspect = (imgAspect, f) => (f ? (imgAspect * f.w) / f.h : imgAspect);

// Largest crop of this ratio with faces placed well, then shrunk to `size` around its centre.
export function cropFrame(imgAspect, ratio, faces, size = 1) {
  const c = smartCrop(imgAspect, faceBoxes(faces), ratio);
  const w = c.w * size, h = c.h * size;
  return { x: clamp(c.x + (c.w - w) / 2, 0, 1 - w), y: clamp(c.y + (c.h - h) / 2, 0, 1 - h), w, h };
}

// Smallest frame of this ratio that holds the whole photo; pos 0..1 places the photo along the free axis.
export function expandFrame(imgAspect, ratio, pos = 0.5) {
  if (Math.abs(ratio - imgAspect) < 1e-6) return { x: 0, y: 0, w: 1, h: 1 };
  if (ratio > imgAspect) { const w = ratio / imgAspect; return { x: -(w - 1) * pos, y: 0, w, h: 1 }; }
  const h = imgAspect / ratio;
  return { x: 0, y: -(h - 1) * pos, w: 1, h };
}

// Move by (dx, dy) in photo units: a crop stays inside the photo, an expansion keeps the photo inside it.
export function moveFrame(f, dx, dy) {
  if (isExpand(f)) return { ...f, x: clamp(f.x + dx, Math.min(0, 1 - f.w), Math.max(0, 1 - f.w)), y: clamp(f.y + dy, Math.min(0, 1 - f.h), Math.max(0, 1 - f.h)) };
  return { ...f, x: clamp(f.x + dx, 0, 1 - f.w), y: clamp(f.y + dy, 0, 1 - f.h) };
}

export function mapFaces(faces, f) {
  if (!faces) return [];
  if (!f) return faces;
  const m = ([x, y]) => [(x - f.x) / f.w, (y - f.y) / f.h];
  return faces.map(fc => ({ oval: fc.oval.map(m), exclude: (fc.exclude || []).map(p => p.map(m)) }));
}

// Output pixel size for an original of W x H; s = scale applied to the original's pixels.
export function framedSize(W, H, f, maxSide = 0) {
  const fw = W * (f ? f.w : 1), fh = H * (f ? f.h : 1);
  const s = maxSide ? Math.min(1, maxSide / Math.max(fw, fh)) : 1;
  return { w: Math.max(1, Math.round(fw * s)), h: Math.max(1, Math.round(fh * s)), s };
}
