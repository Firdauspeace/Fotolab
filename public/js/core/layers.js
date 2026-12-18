// Layers on top of (or under) the edited photo. Pure data and maths; drawing lives in layers-render.js.
// recipe.layers: bottom -> top. One entry is {kind: 'base'}: the photo itself (preset, retouch, crop...).
// Every other layer: {id, kind: 'image'|'text', visible, opacity, blend, x, y (centre, fraction of output W/H),
//   scale (width as a fraction of the output's shorter side), rotate (deg), mask? (Blob, alpha = shown), rev}
//   image: {blob, aspect, name}; text: {text, font, color, size (font px as a fraction of the shorter side)}.
// The base may carry a mask too (in output coordinates), so a layer moved under it shows through.

export const BLENDS = [
  { id: 'normal', label: 'Normal', op: 'source-over' },
  { id: 'multiply', label: 'Multiply', op: 'multiply' },
  { id: 'screen', label: 'Screen', op: 'screen' },
  { id: 'overlay', label: 'Overlay', op: 'overlay' },
  { id: 'soft-light', label: 'Soft light', op: 'soft-light' },
];
export const blendOp = id => (BLENDS.find(b => b.id === id) ?? BLENDS[0]).op;

const uid = () => Math.random().toString(36).slice(2, 10);
export const BASE = { id: 'base', kind: 'base', visible: true, opacity: 1, blend: 'normal', rev: 0 };
export const withBase = layers => (layers ?? []).some(l => l.kind === 'base') ? [...layers] : [{ ...BASE }, ...(layers ?? [])];

export function newLayer(kind, extra = {}) {
  return { id: uid(), kind, visible: true, opacity: 1, blend: 'normal', x: 0.5, y: 0.5, scale: 0.5, rotate: 0, rev: 0, ...extra };
}
export const newText = () => newLayer('text', { text: 'Tulis di sini', font: 'serif', color: '#ffffff', size: 0.06, scale: 1 });

export function addLayer(recipe, layer) {
  recipe.layers = withBase(recipe.layers);
  recipe.layers.push(layer);
  return layer;
}
export function moveLayer(recipe, id, dir) {
  const L = recipe.layers, i = L.findIndex(l => l.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= L.length) return;
  [L[i], L[j]] = [L[j], L[i]];
}
// No layers left but the base (and the base has no mask): drop the list so the recipe is plain again.
export const plainBase = l => l.kind === 'base' && !l.mask && l.visible !== false &&
  (l.scale ?? 1) === 1 && !l.rotate &&
  (l.x ?? 0.5) === 0.5 && (l.y ?? 0.5) === 0.5 && (l.opacity ?? 1) === 1 && (l.blend ?? 'normal') === 'normal';
export function tidy(recipe) {
  if (recipe.layers && recipe.layers.every(plainBase)) recipe.layers = null;
}

// Where a layer sits in an output of W x H px. aspect = width / height of its content.
export function layerBox(l, W, H, aspect) {
  const w = l.scale * Math.min(W, H);
  return { cx: l.x * W, cy: l.y * H, w, h: w / aspect, rad: ((l.rotate || 0) * Math.PI) / 180 };
}
// Output pixel -> layer-local fractions (u, v in 0..1 when inside).
export function toLocal(b, px, py) {
  const dx = px - b.cx, dy = py - b.cy, c = Math.cos(-b.rad), s = Math.sin(-b.rad);
  const u = 0.5 + (dx * c - dy * s) / b.w, v = 0.5 + (dx * s + dy * c) / b.h;
  return { u, v, inside: u >= 0 && u <= 1 && v >= 0 && v <= 1 };
}
// The scale that makes content of `aspect` cover the whole W x H output.
export const coverScale = (W, H, aspect) => Math.max(W, H * aspect) / Math.min(W, H);

// Cache key: everything that changes the picture. Blobs count by size; masks bump `rev` when repainted.
export const layersKey = layers => layers?.length ? JSON.stringify(layers, (k, v) => (v && typeof v === 'object' && Object.prototype.toString.call(v) === '[object Blob]') ? `blob:${v.size}` : v) : '';

// Put a copy of `layer` on another photo's recipe, replacing an earlier copy of the same layer (logo on all photos).
export function copyToPhoto(recipe, layer) {
  const group = layer.group ?? layer.id;
  recipe.layers = withBase((recipe.layers ?? []).filter(l => l.group !== group && l.id !== group));
  recipe.layers.push({ ...layer, id: uid(), group });
  return recipe;
}
