// Storyboard: the album as one row of photos split into spreads. Moving photos, splitting and joining spreads, and
// the other layouts a spread can take (↑ / ↓ in the Album tab). Pure.
import { templatesFor, fitCost, tplById } from './layout.js';
import { designPhotos } from './design.js';

export const spreadPhotos = sp => (sp?.design ? designPhotos(sp.design) : (sp?.pages ?? []).flatMap(p => p.photos ?? []));
export const storyOf = album => (album?.spreads ?? []).map(spreadPhotos);

const without = (story, ids) => { const s = new Set(ids); return story.map(list => list.filter(id => !s.has(id))); };

// put photos (from anywhere in the album, or new ones) into spread `si` at position `at`
export function insertPhotos(story, ids, si, at) {
  const before = story[si] ?? [];
  const shift = before.slice(0, at).filter(id => ids.includes(id)).length; // the moved ones before the spot
  const out = without(story, ids);
  if (si >= out.length) out.push([]);
  const list = out[si];
  list.splice(Math.max(0, Math.min(list.length, at - shift)), 0, ...ids.filter((id, i) => ids.indexOf(id) === i));
  return out;
}
export const removePhotos = (story, ids) => without(story, ids);
// a new spread starting at `at` within spread `si`
export function splitAt(story, si, at) {
  const list = story[si]; if (!list || at <= 0 || at >= list.length) return story;
  const out = story.map(l => [...l]); out.splice(si, 1, list.slice(0, at), list.slice(at));
  return out;
}
// spread `si` and the next one become one
export function joinNext(story, si) {
  if (si < 0 || si >= story.length - 1) return story;
  const out = story.map(l => [...l]); out.splice(si, 2, [...story[si], ...story[si + 1]]);
  return out;
}
// which spreads changed (by index into the new story), compared with the old one
export const changed = (oldStory, story) => story.map((l, i) => l.join() !== (oldStory[i] ?? []).join());

// ---- Kemas: the ways a spread of n photos can be laid out on two pages, best fit first ----
// items: [{id, aspect}] in order; A = page aspect. -> [{pages: [Page, Page]}]
export function kemasOptions(items, A) {
  const n = items.length, out = [];
  if (!n) return [{ pages: [{ tpl: 'blank', photos: [] }, { tpl: 'blank', photos: [] }] }];
  if (n > 8) return [];
  const pageOpts = group => {
    if (!group.length) return [{ tpl: 'blank', photos: [], cost: 0 }];
    const ids = group.map(g => g.id), asp = group.map(g => g.aspect);
    const list = templatesFor(group.length).map(t => ({ tpl: t.id, photos: ids, cost: fitCost(t, asp, A) }));
    if (group.length === 1) list.unshift({ tpl: asp[0] >= 1 ? 'hero' : '1p', photos: ids, cost: asp[0] >= 1 ? 0.2 : 0.3 });
    return list;
  };
  for (let k = Math.max(0, n - 4); k <= Math.min(4, n); k++) {
    const left = pageOpts(items.slice(0, k)), right = pageOpts(items.slice(k));
    for (const a of left) for (const b of right) {
      if (!a.photos.length && !b.photos.length) continue;
      const balance = Math.abs(a.photos.length - b.photos.length) * 0.35 + (a.photos.length && b.photos.length ? 0 : 0.6);
      out.push({ cost: a.cost + b.cost + balance, pages: [{ tpl: a.tpl, photos: a.photos }, { tpl: b.tpl, photos: b.photos }] });
    }
  }
  return out.sort((x, y) => x.cost - y.cost).map(({ pages }) => ({ pages }));
}
// the option after (dir 1) or before (dir -1) the current pages of a Kemas spread
export function nextKemas(spread, items, A, dir = 1) {
  const opts = kemasOptions(items, A); if (!opts.length) return null;
  const key = p => p.map(pg => `${pg.tpl}:${pg.photos.join()}`).join('|');
  const i = opts.findIndex(o => key(o.pages) === key(spread.pages ?? []));
  return opts[((i < 0 ? -dir : i) + dir + opts.length) % opts.length];
}
export const isTpl = id => tplById(id).id === id;
