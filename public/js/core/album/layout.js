// Page templates (slots normalised in the page's content box) and album packing.
const T = (id, slots) => ({ id, n: slots.length, slots: slots.map(([x, y, w, h]) => ({ x, y, w, h })) });

export const HERO = { id: 'hero', n: 1, bleed: true, slots: [{ x: 0, y: 0, w: 1, h: 1 }] };
export const BLANK = { id: 'blank', n: 0, slots: [] };
export const TEMPLATES = [
  T('1', [[0, 0, 1, 1]]),
  T('1p', [[0.28, 0, 0.44, 1]]),
  T('2v', [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]]),
  T('2h', [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]]),
  T('2s', [[0, 0.12, 0.5, 0.76], [0.5, 0.12, 0.5, 0.76]]),
  T('3a', [[0, 0, 0.6, 1], [0.6, 0, 0.4, 0.5], [0.6, 0.5, 0.4, 0.5]]),
  T('3b', [[0, 0, 1, 0.55], [0, 0.55, 0.5, 0.45], [0.5, 0.55, 0.5, 0.45]]),
  T('3v', [[0, 0, 1 / 3, 1], [1 / 3, 0, 1 / 3, 1], [2 / 3, 0, 1 / 3, 1]]),
  T('3c', [[0, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0, 0.5, 1]]),
  T('4', [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]]),
  T('4r', [[0, 0, 0.25, 1], [0.25, 0, 0.25, 1], [0.5, 0, 0.25, 1], [0.75, 0, 0.25, 1]]),
];
const ALL = new Map([...TEMPLATES, HERO, BLANK].map(t => [t.id, t]));
export const tplById = id => ALL.get(id) ?? BLANK;
export const templatesFor = n => TEMPLATES.filter(t => t.n === n);

// How badly the photos (in order) fit the template's slots on a page of this aspect.
export function fitCost(tpl, aspects, pageAspect) {
  return tpl.slots.reduce((c, s, i) => c + Math.abs(Math.log((s.w * pageAspect) / s.h / aspects[i])), 0);
}

export function pickTemplate(aspects, pageAspect) {
  let best = null, cost = Infinity;
  for (const t of templatesFor(aspects.length)) {
    const c = fitCost(t, aspects, pageAspect);
    if (c < cost - 1e-9) { best = t; cost = c; }
  }
  return best;
}

const chunk = r => (r <= 3 ? r : r === 4 ? 2 : r >= 8 ? 4 : 3);

// moments: [{id, aspect, score}][] in time order. Returns {spreads: [{pages: [Page, Page]}]}.
export function buildAlbum(moments, pageAspect) {
  const pages = [];
  for (const m of moments) {
    if (!m.length) continue;
    const hero = m.reduce((b, x) => (x.score > b.score ? x : b));
    pages.push({ tpl: hero.aspect >= 1 ? 'hero' : '1p', photos: [hero.id] }); // a portrait opener stays whole
    const rest = m.filter(x => x !== hero);
    for (let i = 0; i < rest.length;) {
      const group = rest.slice(i, i + chunk(rest.length - i));
      pages.push({ tpl: pickTemplate(group.map(g => g.aspect), pageAspect).id, photos: group.map(g => g.id) });
      i += group.length;
    }
  }
  const spreads = [];
  for (let i = 0; i < pages.length; i += 2) {
    spreads.push({ pages: [pages[i], pages[i + 1] ?? { tpl: 'blank', photos: [] }] });
  }
  return { spreads };
}

// Templates usable for a page with these photos, current one first (for "Tukar layout").
export function nextTemplate(page, aspects, pageAspect) {
  if (page.tpl === 'hero' || page.tpl === 'blank') return page.tpl;
  const opts = templatesFor(page.photos.length)
    .map(t => ({ t, c: fitCost(t, aspects, pageAspect) }))
    .sort((a, b) => a.c - b.c).map(o => o.t.id);
  return opts[(opts.indexOf(page.tpl) + 1) % opts.length];
}
