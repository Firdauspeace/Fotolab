// Album-wide work: spread operations, best-photo choice, locked spreads, spacing and the album look. Pure.
import { uid } from './design.js';
import { LAYOUTS } from './templates.js';
import { themeOf } from './themes.js';

const clone = v => structuredClone(v);
const withSpreads = (album, spreads) => ({ ...album, spreads });

export function usedPhotos(album) {
  const s = new Set();
  for (const sp of album?.spreads ?? []) {
    for (const pg of sp.pages ?? []) for (const id of pg.photos ?? []) s.add(id);
    for (const it of sp.design?.items ?? []) if (it.kind === 'photo' && it.photo && !it.hidden) s.add(it.photo);
  }
  return s;
}

export function duplicateSpread(album, i) {
  const copy = clone(album.spreads[i]); delete copy.locked;
  if (copy.design) copy.design.items = copy.design.items.map(it => ({ ...it, uid: uid() }));
  const spreads = [...album.spreads]; spreads.splice(i + 1, 0, copy);
  return withSpreads(album, spreads);
}
export const removeSpread = (album, i) => withSpreads(album, album.spreads.filter((_, k) => k !== i));
export function moveSpread(album, i, d) {
  const j = i + d; if (j < 0 || j >= album.spreads.length) return album;
  const spreads = [...album.spreads]; [spreads[i], spreads[j]] = [spreads[j], spreads[i]];
  return withSpreads(album, spreads);
}
export function addBlankSpread(album, i, bg = '#ffffff') {
  const spreads = [...album.spreads]; spreads.splice(i + 1, 0, { pages: [], design: { style: 'free', bg, items: [] } });
  return withSpreads(album, spreads);
}

// items: [{id, time, score, rating?, protect?}] -> the best n (0 = all), in time order. Five stars and protected always stay.
export function pickBest(items, n) {
  if (!n || n >= items.length) return [...items];
  const must = items.filter(i => i.rating >= 5 || i.protect);
  const rest = items.filter(i => !must.includes(i)).sort((a, b) => (b.score + (b.rating || 0) * 0.6) - (a.score + (a.rating || 0) * 0.6));
  const keep = new Set([...must, ...rest.slice(0, Math.max(0, n - must.length))]);
  return items.filter(i => keep.has(i));
}

// photos per spread so the album comes out at about `spreads` spreads (0 = about 4 each)
export const perSpread = (nPhotos, spreads) => (spreads > 0 ? Math.max(1, Math.ceil(nPhotos / spreads)) : 4);

// new spreads around the locked ones, which keep their index
export function mergeLocked(fresh, locked) {
  const out = [...fresh];
  for (const { i, spread } of [...locked].sort((a, b) => a.i - b.i)) out.splice(Math.min(i, out.length), 0, spread);
  return out;
}

// Same template, more or less room (k x the style's margin and gap). Photos (with their crops) keep their order.
export function respace(design, tpl, k) {
  const layout = tpl?.layout && LAYOUTS.find(l => l.id === tpl.layout);
  if (!layout) return design;
  const t = themeOf(tpl.style, tpl.colour ?? 0), slots = layout.make(t.margin * k, t.gap * k);
  let p = 0, q = 0;
  const ph = slots.filter(s => s.kind === 'photo'), tx = slots.filter(s => s.kind === 'text');
  const items = design.items.map(it => {
    if (it.theme || it.hidden) return it;
    if (it.kind === 'photo' && ph[p]) { const s = ph[p++]; return { ...it, x: s.x, y: s.y, w: s.w, h: s.h }; }
    if (it.kind === 'text' && it.role && tx[q]) { const s = tx[q++]; return { ...it, x: s.x + s.w / 2, y: s.y + s.h / 2 }; }
    return it;
  });
  return { ...design, spacing: k, items };
}

// The album's look: a style + colourway with the owner's choices on top.
export const SPACING = { rapat: 0.5, sederhana: 1, lapang: 1.7 };
export const FRAMES = { none: { border: 0, shadow: false }, thin: { border: 0.006, color: '#ffffff', shadow: true }, thick: { border: 0.016, color: '#ffffff', shadow: true }, gold: { border: 0.005, color: '#c9a54e', shadow: false }, black: { border: 0.005, color: '#111111', shadow: false } };
export function lookTheme(look) {
  if (!look?.style) return null;
  const t = themeOf(look.style, look.colour ?? 0), k = SPACING[look.spacing] ?? 1;
  if (look.frame && FRAMES[look.frame]) t.frame = { ...t.frame, radius: t.frame.radius, ...FRAMES[look.frame] };
  if (look.pattern) t.pattern = look.pattern === 'none' ? null : { type: look.pattern, opacity: 0.18, color: t.accent };
  if (look.bg) t.bg = look.bg;
  t.margin *= k; t.gap *= k; t.spacing = k;
  return t;
}
