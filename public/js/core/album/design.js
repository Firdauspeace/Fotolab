// Free-form ("design") album spreads: a stack of layers over a background colour.
// Coordinates are fractions of the spread's trim box (spine at x = 0.5); A = trim width / height.
// Items, bottom first:
//   photo: {kind, uid, photo (id | null = empty slot), x, y, w, h, rotate, shape: 'rect'|'oval', adj?, border, shadow, score?}
//   image: {kind, uid, blob, name, x, y, w, h, rotate}           (AI background, PNG ornament, AI fill patch)
//   text:  {kind, uid, text, font, color, size (of trim height), x, y (centre), rotate, role? ('names'|'date'|'title')}
//   shape: {kind, uid, shape: 'rect'|'line'|'circle'|'corner'|'band', x, y, w, h, color, stroke?, fill?, theme?} (ornaments)
// Photos may carry borderColor and radius (theme frames). The design may carry pattern {type, color, opacity} and theme {style, colour}.
// Every item also has opacity, blend and hidden.
import { collage } from './collage.js';
import { tidy as tidySlots } from './sketch.js';
import { themeOf, ornaments } from './themes.js';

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

// Words for text slots with a role, from the album's details (names of the couple, date, title).
export const ROLE_TEXT = { names: 'Nama & Nama', date: 'Tarikh majlis', title: 'Raikan Cinta' };
export const roleText = (role, info = {}) => (info[role] || '').trim() || ROLE_TEXT[role] || 'Tulis di sini';
const ROLE_FONT = { names: 'names', title: 'title', date: 'small' };

// Photo frame + text look of a theme, for one item.
function framed(item, theme) {
  return { ...item, border: theme.frame.border, borderColor: theme.frame.color, shadow: theme.frame.shadow, radius: theme.frame.radius };
}
function themedText(slot, theme, info) {
  const size = slot.role === 'names' ? Math.min(0.11, slot.h * 0.6) : slot.role === 'title' ? Math.min(0.06, slot.h * 0.75) : Math.min(0.04, slot.h * 0.7);
  return textItem({ text: roleText(slot.role, info), role: slot.role, font: theme.fonts[ROLE_FONT[slot.role]] ?? theme.fonts.small,
    color: theme.ink, size, x: slot.x + slot.w / 2, y: slot.y + slot.h / 2 });
}
const decor = (theme, A, items) => {
  const out = ornaments(theme, A).map(o => ({ ...o, uid: uid(), theme: true }));
  const names = items.find(i => i.kind === 'text' && i.role === 'names');
  if (theme.ornaments.includes('underline') && names) out.push({ kind: 'shape', shape: 'line', uid: uid(), theme: true, locked: true, hidden: false, rotate: 0, opacity: 0.5, blend: 'normal',
    color: theme.ink, x: names.x - 0.07, y: names.y + names.size * 0.9, w: 0.14, h: 0.004, name: 'Garis' });
  return out;
};

// filled shapes (colour blocks, circles) sit under the photos; lines, bands and corners go over them like a printed frame
const stack = (orn, items) => [...orn.filter(o => o.fill), ...items, ...orn.filter(o => !o.fill)];

// tpl: {slots: [{x, y, w, h, kind, shape, role?, rotate?}], style?, colour?}. Extra photos stay in the spread as hidden layers.
// opts: {bg, info: {names, date, title}, theme} (a string = bg, as before). Templates with a style bring its look.
export function templateDesign(tpl, photos, A, opts = {}) {
  if (typeof opts === 'string') opts = { bg: opts };
  const { ids, extra } = assignSlots(tpl.slots, photos, A);
  const theme = opts.theme ?? (tpl.style ? themeOf(tpl.style, tpl.colour ?? 0) : null);
  const items = tpl.slots.map((s, i) => s.kind === 'text'
    ? (theme && s.role ? themedText(s, theme, opts.info) : textItem({ text: s.role ? roleText(s.role, opts.info) : 'Tulis di sini', role: s.role, font: 'serif', size: Math.min(0.12, s.h * 0.75), x: s.x + s.w / 2, y: s.y + s.h / 2 }))
    : (theme ? framed : x => x)(photoItem(ids[i], { x: s.x, y: s.y, w: s.w, h: s.h, rotate: s.rotate || 0 }, { shape: s.shape || 'rect' }), theme));
  extra.forEach((id, k) => items.push(photoItem(id, { x: 0.4 + k * 0.01, y: 0.35, w: 0.2, h: 0.3 }, { hidden: true })));
  const d = { style: 'template', tpl: tpl.id ?? null, bg: theme?.bg ?? opts.bg ?? '#ffffff', items };
  if (theme) { d.theme = { style: theme.style, colour: theme.colour }; d.pattern = theme.pattern; d.items = stack(decor(theme, A, items), items); }
  return d;
}

// Put a theme on an existing spread: background, pattern, ornaments, frames, text fonts and colours. Photos stay put.
export function applyTheme(design, theme, A) {
  const items = design.items.filter(i => !i.theme).map(i => i.kind === 'photo' ? framed(i, theme)
    : i.kind === 'text' ? { ...i, color: theme.ink, font: i.role ? theme.fonts[ROLE_FONT[i.role]] ?? i.font : i.font } : i);
  return { ...design, bg: theme.bg, pattern: theme.pattern, theme: { style: theme.style, colour: theme.colour }, items: stack(decor(theme, A, items), items) };
}

// The couple's names / date / title changed: every text that still has its role follows.
export function fillRoles(design, info) {
  return { ...design, items: design.items.map(i => (i.kind === 'text' && i.role ? { ...i, text: roleText(i.role, info) } : i)) };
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
export function chunkByTemplates(nPhotos, templates, per = 4) {
  const counts = [...new Set(templates.map(photoSlots).filter(c => c > 0))].sort((a, b) => a - b);
  if (!counts.length) return [];
  const out = [];
  let left = nPhotos;
  while (left > 0) {
    const fits = counts.filter(c => c <= left);
    const c = fits.length ? fits.reduce((b, x) => (Math.abs(x - per) < Math.abs(b - per) ? x : b)) : counts[0];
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
export const cloneDesign = d => ({ ...d, pattern: d.pattern ? { ...d.pattern } : d.pattern, items: d.items.map(i => ({ ...i, adj: i.adj ? { ...i.adj } : undefined })) });
