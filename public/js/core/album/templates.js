// 100 built-in spread templates: layouts x styles (see themes.js). Coordinates are fractions of the open spread
// (spine at x = 0.5). Text slots carry a role ('names' | 'date' | 'title') filled from the album's details. Pure.
import { STYLES, themeOf } from './themes.js';

const P = (x, y, w, h, extra = {}) => ({ x, y, w, h, kind: 'photo', shape: 'rect', ...extra });
const T = (role, x, y, w, h) => ({ x, y, w, h, kind: 'text', role, shape: 'rect' });
// a column / grid of photos inside box [x0, y0, x1, y1] with gap g
const col = (x0, y0, x1, y1, n, g, extra) => Array.from({ length: n }, (_, i) => { const h = (y1 - y0 - g * (n - 1)) / n; return P(x0, y0 + i * (h + g), x1 - x0, h, extra); });
const row = (x0, y0, x1, y1, n, g, extra) => Array.from({ length: n }, (_, i) => { const w = (x1 - x0 - g * (n - 1)) / n; return P(x0 + i * (w + g), y0, w, y1 - y0, extra); });
const grid = (x0, y0, x1, y1, c, r, g, gy = g * 3) => { const out = []; const h = (y1 - y0 - gy * (r - 1)) / r; for (let j = 0; j < r; j++) out.push(...row(x0, y0 + j * (h + gy), x1, y0 + j * (h + gy) + h, c, g)); return out; };

// layouts: (m = margin, g = gap between photos, as fractions of the spread width; vertical gaps scale by 3 ~ spread aspect)
// for: which styles it suits ('*' = all)
export const LAYOUTS = [
  { id: 'hero', name: 'Satu penuh', for: '*', make: () => [P(0, 0, 1, 1)] },
  { id: 'kanan-teks', name: 'Gambar & nama', for: '*', make: m => [P(0.5, 0, 0.5, 1), T('title', 0.08, 0.3, 0.34, 0.08), T('names', 0.06, 0.42, 0.38, 0.16), T('date', 0.1, 0.62, 0.3, 0.06)] },
  { id: 'tengah', name: 'Tengah', for: ['minimalis', 'klasik', 'mewah', 'melayu'], make: m => [P(0.3, m * 3, 0.4, 1 - m * 6)] },
  { id: 'dua-halaman', name: 'Dua halaman', for: '*', make: (m, g) => [P(m, m * 3, 0.5 - m - g, 1 - m * 6), P(0.5 + g, m * 3, 0.5 - m - g, 1 - m * 6)] },
  { id: 'penuh-potret', name: 'Penuh + potret', for: '*', make: m => [P(0, 0, 0.5, 1), P(0.6, m * 3, 0.3, 0.68), T('names', 0.56, 0.8, 0.38, 0.1)] },
  { id: 'tiga-a', name: 'Besar + dua', for: '*', make: (m, g) => [P(m, m * 3, 0.5 - m - g, 1 - m * 6), ...col(0.5 + g, m * 3, 1 - m, 1 - m * 3, 2, g * 3)] },
  { id: 'tiga-jalur', name: 'Tiga jalur', for: '*', make: (m, g) => row(m, m * 4, 1 - m, 1 - m * 4, 3, g * 2) },
  { id: 'tiga-teks', name: 'Teks + tiga', for: '*', make: (m, g) => [T('title', m + 0.03, 0.18, 0.36, 0.07), T('names', m + 0.02, 0.3, 0.38, 0.14), P(m + 0.06, 0.5, 0.26, 1 - m * 3 - 0.5), P(0.5 + g, m * 3, 0.5 - m - g, (1 - m * 6) * 0.6), P(0.5 + g, m * 3 + (1 - m * 6) * 0.6 + g * 3, 0.5 - m - g, (1 - m * 6) * 0.4 - g * 3)] },
  { id: 'empat-halaman', name: 'Empat', for: '*', make: (m, g) => [...col(m, m * 3, 0.5 - g, 1 - m * 3, 2, g * 3), ...col(0.5 + g, m * 3, 1 - m, 1 - m * 3, 2, g * 3)] },
  { id: 'empat-filem', name: 'Filem 4', for: ['minimalis', 'moden', 'klasik', 'romantik'], make: (m, g) => row(m, 0.2, 1 - m, 0.8, 4, g * 1.5) },
  { id: 'penuh-tiga', name: 'Penuh + tiga', for: '*', make: (m, g) => [P(0, 0, 0.5, 1), ...col(0.5 + g * 2, m * 3, 1 - m, 1 - m * 3, 3, g * 3)] },
  { id: 'lima-majalah', name: 'Majalah 5', for: '*', make: (m, g) => [P(m, m * 3, 0.5 - m - g, 1 - m * 6), ...grid(0.5 + g, m * 3, 1 - m, 1 - m * 3, 2, 2, g)] },
  { id: 'lima-jalur', name: 'Jalur 5', for: ['moden', 'minimalis', 'klasik', 'mewah'], make: (m, g) => { const y = m * 3 + (1 - m * 6) * 0.55; return [...row(m, m * 3, 1 - m, y, 3, g), ...row(0.2, y + g * 3, 0.8, 1 - m * 3, 2, g)]; } },
  { id: 'enam-grid', name: 'Grid 6', for: '*', make: (m, g) => [...col(m, m * 3, 0.5 - g, 1 - m * 3, 3, g * 3), ...col(0.5 + g, m * 3, 1 - m, 1 - m * 3, 3, g * 3)] },
  { id: 'enam-majalah', name: 'Majalah 6', for: ['moden', 'klasik', 'minimalis', 'melayu', 'mewah'], make: (m, g) => [P(m, m * 3, 0.2, 1 - m * 6), ...col(m + 0.2 + g, m * 3, 0.5 - g, 1 - m * 3, 2, g * 3), P(0.5 + g, m * 3, 0.5 - m - g, (1 - m * 6) * 0.6), ...row(0.5 + g, m * 3 + (1 - m * 6) * 0.6 + g * 3, 1 - m, 1 - m * 3, 2, g)] },
  { id: 'tujuh-mozek', name: 'Mozek 7', for: ['moden', 'minimalis', 'romantik', 'klasik'], make: (m, g) => { const h = (1 - m * 6) * 0.62; return [P(m, m * 3, 0.5 - m - g, h), ...row(m, m * 3 + h + g * 3, 0.5 - g, 1 - m * 3, 2, g), ...grid(0.5 + g, m * 3, 1 - m, 1 - m * 3, 2, 2, g)]; } },
  { id: 'lapan-grid', name: 'Grid 8', for: ['minimalis', 'moden', 'klasik', 'romantik', 'melayu', 'mewah'], make: (m, g) => [...grid(m, m * 3, 0.5 - g, 1 - m * 3, 2, 2, g), ...grid(0.5 + g, m * 3, 1 - m, 1 - m * 3, 2, 2, g)] },
  { id: 'oval-dua', name: 'Oval berdua', for: ['romantik', 'klasik', 'mewah', 'melayu'], make: m => [P(0.08, 0.12, 0.34, 0.76, { shape: 'oval' }), P(0.58, 0.12, 0.34, 0.76, { shape: 'oval' }), T('names', 0.36, 0.86, 0.28, 0.1)] },
  { id: 'bulat-tiga', name: 'Bulat tiga', for: ['romantik', 'moden', 'minimalis'], make: () => [P(0.06, 0.2, 0.2, 0.6, { shape: 'oval' }), P(0.4, 0.15, 0.2, 0.6, { shape: 'oval' }), P(0.74, 0.2, 0.2, 0.6, { shape: 'oval' }), T('date', 0.4, 0.84, 0.2, 0.07)] },
  { id: 'polaroid', name: 'Polaroid', for: ['romantik', 'moden', 'minimalis', 'klasik'], make: () => [P(0.05, 0.12, 0.2, 0.5, { rotate: -4 }), P(0.27, 0.32, 0.2, 0.5, { rotate: 3 }), P(0.54, 0.1, 0.2, 0.5, { rotate: -2 }), P(0.76, 0.34, 0.2, 0.5, { rotate: 4 }), T('title', 0.56, 0.72, 0.18, 0.08)] },
];

const suits = (l, s) => l.for === '*' || l.for.includes(s);
const photosIn = slots => slots.filter(s => s.kind === 'photo').length;

// Every layout for every style it suits, colourways in turn; then exactly 100, styles kept even.
function build() {
  const per = new Map(STYLES.map(s => [s.id, []]));
  for (const s of STYLES) {
    let k = 0;
    for (const l of LAYOUTS) {
      if (!suits(l, s.id)) continue;
      const theme = themeOf(s.id, k++);
      const slots = l.make(theme.margin, theme.gap);
      if (!slots.length) continue;
      per.get(s.id).push({ id: `t-${s.id}-${l.id}`, name: `${l.name} · ${theme.name}`, style: s.id, colour: theme.colour, layout: l.id, n: photosIn(slots), builtin: true, slots });
    }
  }
  const out = [];
  for (let i = 0; out.length < 100; i++) {
    let added = false;
    for (const s of STYLES) { const t = per.get(s.id)[i]; if (t && out.length < 100) { out.push(t); added = true; } }
    if (!added) break;
  }
  return out;
}
export const TEMPLATE_LIBRARY = build();

// orientation of a template's photo slots at spread aspect A: 'landscape' | 'portrait' | 'mix'
export function templateOrient(t, A) {
  const ph = t.slots.filter(s => s.kind !== 'text');
  const land = ph.filter(s => (s.w * A) / s.h > 1.05).length, port = ph.filter(s => (s.w * A) / s.h < 0.95).length;
  return land && !port ? 'landscape' : port && !land ? 'portrait' : 'mix';
}

// filters: {style ('all'|id|'mine'), n (0 = any), orient ('all'|...)}
export function filterTemplates(list, { style = 'all', n = 0, orient = 'all' } = {}, A = 3) {
  return list.filter(t => (style === 'all' || (style === 'mine' ? !t.builtin : t.style === style))
    && (!n || (n >= 8 ? photosIn(t.slots) >= 8 : photosIn(t.slots) === n))
    && (orient === 'all' || templateOrient(t, A) === orient));
}
