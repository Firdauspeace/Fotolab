// Free-form ("design") album spreads: a stack of layers over a background colour.
// Coordinates are fractions of the spread's trim box (spine at x = 0.5); A = trim width / height.
// Items, bottom first:
//   photo: {kind, uid, photo (id | null = empty slot), x, y, w, h, rotate, shape: 'rect'|'oval', adj?, border, shadow, score?}
//   image: {kind, uid, blob, name, x, y, w, h, rotate}           (AI background, PNG ornament, AI fill patch)
//   text:  {kind, uid, text, font, color, size (of trim height), x, y (centre), rotate}
// Every item also has opacity, blend and hidden.
import { collage } from './collage.js';
import { tidy as tidySlots } from './sketch.js';

let n = 0;
export const uid = () => `d${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const base = (kind, extra) => ({ kind, uid: uid(), rotate: 0, opacity: 1, blend: 'normal', hidden: false, ...extra });
export const photoItem = (photo, box, extra = {}) => base('photo', { photo, shape: 'rect', border: 0, shadow: false, ...box, ...extra });
export const imageItem = (blob, box, extra = {}) => base('image', { blob, name: 'Gambar', ...box, ...extra });
export const textItem = (extra = {}) => base('text', { text: 'Tajuk', font: 'script', color: '#1a1a1a', size: 0.08, x: 0.5, y: 0.5, ...extra });

export const designPhotos = d => d.items.filter(i => i.kind === 'photo' && i.photo).map(i => i.photo);
export const COLLAGE_BG = '#F4EFE8', COLLAGE_BORDER = 0.012;

// photos: [{id, aspect, score, faces (boxes)}]
export function collageDesign(photos, A, seed = 1) {
  const items = collage(photos, A, { seed }).map(c => {
    const p = photos.find(q => q.id === c.id);
    return photoItem(c.id, { x: c.x, y: c.y, w: c.w, h: c.h, rotate: c.rotate }, { border: COLLAGE_BORDER, shadow: true, score: p?.score ?? 0 });
  });
  return { style: 'collage', seed, bg: COLLAGE_BG, items };
}

// Best photo for each photo slot: big slots get the best photos, then each by the closest shape.
export function assignSlots(slots, photos, A) {
  const left = [...photos].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const order = slots.map((s, i) => i).filter(i => slots[i].kind !== 'text').sort((a, b) => slots[b].w * slots[b].h - slots[a].w * slots[a].h);
  const out = new Array(slots.length).fill(null);
  for (const i of order) {
    if (!left.length) break;
    const s = slots[i], want = (s.w * A) / s.h;
    // among the top few by score, take the best fitting shape
    const pool = left.slice(0, Math.max(2, Math.ceil(left.length / 2)));
    const pick = pool.reduce((b, p) => (Math.abs(Math.log(want / p.aspect)) < Math.abs(Math.log(want / b.aspect)) ? p : b));
    out[i] = pick.id; left.splice(left.indexOf(pick), 1);
  }
  return { ids: out, extra: left.map(p => p.id) };
}

// tpl: {aspect, slots: [{x, y, w, h, kind, shape}]}. Extra photos stay in the spread as hidden layers.
export function templateDesign(tpl, photos, A, bg = '#ffffff') {
  const { ids, extra } = assignSlots(tpl.slots, photos, A);
  const items = tpl.slots.map((s, i) => s.kind === 'text'
    ? textItem({ text: 'Tulis di sini', font: 'serif', size: Math.min(0.12, s.h * 0.75), x: s.x + s.w / 2, y: s.y + s.h / 2 })
    : photoItem(ids[i], { x: s.x, y: s.y, w: s.w, h: s.h }, { shape: s.shape || 'rect' }));
  extra.forEach((id, k) => items.push(photoItem(id, { x: 0.4 + k * 0.01, y: 0.35, w: 0.2, h: 0.3 }, { hidden: true })));
  return { style: 'template', tpl: tpl.id ?? null, bg, items };
}

// A spread's layout saved as a reusable template (photo and text boxes only).
export function templateOf(design, A) {
  const slots = design.items.filter(i => !i.hidden && (i.kind === 'photo' || i.kind === 'text')).map(i => i.kind === 'photo'
    ? { x: i.x, y: i.y, w: i.w, h: i.h, kind: 'photo', shape: i.shape }
    : { x: i.x - 0.15, y: i.y - i.size * 0.6, w: 0.3, h: i.size * 1.2, kind: 'text', shape: 'rect' });
  return { aspect: A, slots: tidySlots(slots) };
}
export const photoSlots = tpl => tpl.slots.filter(s => s.kind !== 'text').length;

// Split n photos into groups that fit the templates (each group = one spread): the closest count, about 4 per spread.
export function chunkByTemplates(nPhotos, templates) {
  const counts = [...new Set(templates.map(photoSlots).filter(c => c > 0))].sort((a, b) => a - b);
  if (!counts.length) return [];
  const out = [];
  let left = nPhotos;
  while (left > 0) {
    const fits = counts.filter(c => c <= left);
    const c = fits.length ? fits.reduce((b, x) => (Math.abs(x - 4) < Math.abs(b - 4) ? x : b)) : counts[0];
    out.push(Math.min(c, left)); left -= c;
  }
  return out;
}

// Kemas spread (pages + slot rects in print px) -> the same picture as design layers, so it can be edited freely.
// slots: [{id, rect (print px), crop: {x, y, w, h} of the image}], texts: [{...t, cx, cy (print px)}]; sp: spread px.
export function designFromSlots(slots, texts, sp) {
  const fx = v => (v - sp.bleed) / sp.trimW, fy = v => (v - sp.bleed) / sp.trimH;
  const items = slots.map(s => photoItem(s.id, { x: fx(s.rect.x), y: fy(s.rect.y), w: s.rect.w / sp.trimW, h: s.rect.h / sp.trimH },
    { adj: { cx: s.crop.x + s.crop.w / 2, cy: s.crop.y + s.crop.h / 2, z: s.zoom ?? 1 } }));
  for (const t of texts) items.push(textItem({ text: t.text, font: t.font, color: t.color, size: t.size, x: fx(t.cx), y: fy(t.cy) }));
  return { style: 'free', bg: '#ffffff', items };
}

// Deep copy that keeps Blob references (for undo snapshots).
export const cloneDesign = d => ({ ...d, items: d.items.map(i => ({ ...i, adj: i.adj ? { ...i.adj } : undefined })) });
