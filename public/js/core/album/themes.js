// Album styles and their colourways: background, pattern, photo frames, spacing, fonts and ornaments. Pure data.
export const STYLES = [
  { id: 'minimalis', label: 'Minimalis' },
  { id: 'klasik', label: 'Klasik' },
  { id: 'moden', label: 'Moden' },
  { id: 'romantik', label: 'Romantik' },
  { id: 'melayu', label: 'Tradisional Melayu' },
  { id: 'mewah', label: 'Mewah' },
];

// colourway: {name, bg, ink (text), accent (lines, frames, patterns)}
const C = (name, bg, ink, accent) => ({ name, bg, ink, accent });
export const THEMES = {
  minimalis: {
    colours: [C('Putih', '#ffffff', '#1c1c1c', '#a3a3a3'), C('Kelabu', '#f1f0ed', '#222222', '#a8a59e'), C('Hitam', '#121214', '#f2f2f2', '#5c5c5c')],
    pattern: null, frame: { border: 0, color: '#ffffff', shadow: false, radius: 0 },
    margin: 0.08, gap: 0.025, fonts: { title: 'tenor-sans', names: 'italiana', small: 'raleway' }, ornaments: ['underline'],
  },
  klasik: {
    colours: [C('Krim', '#f6f0e4', '#3b2f25', '#8b6f47'), C('Gading', '#fbfaf6', '#262626', '#4a4a4a'), C('Sage', '#eef1ea', '#2f3a2c', '#6b7f62')],
    pattern: null, frame: { border: 0.007, color: '#ffffff', shadow: true, radius: 0 },
    margin: 0.07, gap: 0.03, fonts: { title: 'cinzel', names: 'pinyon-script', small: 'cormorant' }, ornaments: ['pageFrame'],
  },
  moden: {
    colours: [C('Biru', '#ffffff', '#111111', '#2563eb'), C('Terakota', '#f7efe9', '#1d1d1d', '#c2573a'), C('Malam', '#0f0f10', '#ffffff', '#e11d48')],
    pattern: null, frame: { border: 0, color: '#ffffff', shadow: false, radius: 0 },
    margin: 0.05, gap: 0.012, fonts: { title: 'bebas-neue', names: 'josefin-sans', small: 'poppins' }, ornaments: ['block'],
  },
  romantik: {
    colours: [C('Blush', '#fbeff0', '#6b3b45', '#e3a6b2'), C('Lavender', '#f3effa', '#4b3b6b', '#b9a6e3'), C('Peach', '#fdf3ec', '#6b4a3b', '#f0b79b')],
    pattern: { type: 'floral', opacity: 0.18 }, frame: { border: 0.008, color: '#ffffff', shadow: true, radius: 0.025 },
    margin: 0.07, gap: 0.03, fonts: { title: 'cormorant', names: 'script', small: 'cormorant' }, ornaments: ['circles'],
  },
  melayu: {
    colours: [C('Songket Merah', '#5a1220', '#f4d58d', '#d4a537'), C('Hijau Diraja', '#0f3b2e', '#f1d78a', '#c9a227'), C('Krim Emas', '#f7efdc', '#5a3a12', '#b8892b')],
    pattern: { type: 'songket', opacity: 0.16 }, frame: { border: 0.005, color: 'accent', shadow: false, radius: 0 },
    margin: 0.09, gap: 0.025, fonts: { title: 'cinzel-decorative', names: 'imperial-script', small: 'marcellus' }, ornaments: ['bands'],
  },
  mewah: {
    colours: [C('Hitam Emas', '#0d0d0d', '#e8d29a', '#c9a54e'), C('Marmar', '#f4f3f0', '#2a2a2a', '#b89b5e'), C('Navy Emas', '#0e1a33', '#e9d9a6', '#c8a85a')],
    pattern: { type: 'marble', opacity: 0.22, only: 1 }, frame: { border: 0.004, color: 'accent', shadow: true, radius: 0 },
    margin: 0.08, gap: 0.028, fonts: { title: 'bodoni-moda', names: 'pinyon-script', small: 'forum' }, ornaments: ['corners'],
  },
};

// The look for one style + colourway index: what a template / the whole album applies.
export function themeOf(style, colour = 0) {
  const t = THEMES[style] ?? THEMES.minimalis, c = t.colours[colour % t.colours.length];
  const pattern = t.pattern && (t.pattern.only == null || t.pattern.only === colour % t.colours.length) ? { type: t.pattern.type, opacity: t.pattern.opacity, color: c.accent } : null;
  return {
    style, colour: colour % t.colours.length, name: `${STYLES.find(s => s.id === style)?.label ?? style} · ${c.name}`,
    bg: c.bg, ink: c.ink, accent: c.accent, pattern,
    frame: { ...t.frame, color: t.frame.color === 'accent' ? c.accent : t.frame.color },
    margin: t.margin, gap: t.gap, fonts: { ...t.fonts }, ornaments: [...t.ornaments],
  };
}

// Ornament layers (kind 'shape') for a theme, bottom of the stack. Spread coords, spine at x = 0.5.
const SH = (shape, x, y, w, h, extra) => ({ kind: 'shape', shape, x, y, w, h, rotate: 0, opacity: 1, blend: 'normal', hidden: false, locked: true, ...extra });
export function ornaments(theme, A) {
  const a = theme.accent, out = [], ink = theme.ink;
  for (const o of theme.ornaments) {
    if (o === 'pageFrame') for (const px of [0, 0.5]) {
      out.push(SH('rect', px + 0.025, 0.05, 0.45, 0.9, { color: a, stroke: 0.0025, name: 'Bingkai halaman' }));
      out.push(SH('rect', px + 0.032, 0.07, 0.436, 0.86, { color: a, stroke: 0.001, name: 'Bingkai halaman' }));
    }
    if (o === 'bands') for (const y of [0.012, 0.948]) out.push(SH('band', 0, y, 1, 0.04, { color: a, name: 'Jalur songket' }));
    if (o === 'corners') for (const [x, y, r] of [[0.02, 0.04, 0], [0.48 - 0.06 / A * 3, 0.04, 90], [0.02, 0.96 - 0.12, 270], [0.48 - 0.06 / A * 3, 0.84, 180]]) {
      out.push(SH('corner', x, y, (0.06 / A) * 3, 0.12, { color: a, stroke: 0.003, rotate: r, name: 'Bucu emas' }));
      out.push(SH('corner', x + 0.5, y, (0.06 / A) * 3, 0.12, { color: a, stroke: 0.003, rotate: r, name: 'Bucu emas' }));
    }
    if (o === 'circles') {
      out.push(SH('circle', 0.015, 0.62, 0.11, 0.33, { color: a, fill: true, opacity: 0.35, name: 'Bulatan' }));
      out.push(SH('circle', 0.88, 0.04, 0.09, 0.27, { color: a, fill: true, opacity: 0.3, name: 'Bulatan' }));
    }
    if (o === 'block') out.push(SH('rect', 0.5, 0, 0.13, 1, { color: a, fill: true, opacity: 0.9, name: 'Blok warna' }));
    if (o === 'underline') out.push(SH('line', 0.17, 0.62, 0.16, 0.004, { color: ink, opacity: 0.5, name: 'Garis' }));
  }
  return out;
}
