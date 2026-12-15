// Culling rules: which photos look like rejects, and why. Pure, so it is tested in node.
import { burstGroups } from './album/select.js';

export const LABELS = { kabur: 'Kabur', mata: 'Mata tutup', berulang: 'Berulang' };
export const MIN_FACE = 0.01, BLUR_RATIO = 0.35, BLINK = 0.5;

const median = xs => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const hasFace = it => it.faceSharp != null && it.faceArea >= MIN_FACE;

// items: [{id, time|null, sharp, faceSharp|null, faceArea, blink:[l,r]|null, sig|null}] -> Map id -> labels[]
export function cullLabels(items) {
  const out = new Map(items.map(it => [it.id, []]));
  const faceMed = median(items.filter(hasFace).map(it => it.faceSharp));
  const wholeMed = median(items.filter(it => !hasFace(it)).map(it => it.sharp));
  for (const it of items) {
    const [v, m] = hasFace(it) ? [it.faceSharp, faceMed] : [it.sharp, wholeMed];
    if (m > 0 && v < BLUR_RATIO * m) out.get(it.id).push('kabur');
    if (it.blink && it.faceArea >= MIN_FACE && it.blink[0] > BLINK && it.blink[1] > BLINK) out.get(it.id).push('mata');
  }
  for (const run of burstGroups(items)) {
    if (run.length < 2) continue;
    const best = run.reduce((b, x) => (x.sharp > b.sharp ? x : b));
    for (const it of run) if (it !== best) out.get(it.id).push('berulang');
  }
  return out;
}

export const suggest = (labels, isProtected = false) => (labels.length && !isProtected ? 'reject' : 'keep');

// Photos to show side by side: the burst the current one belongs to, else it and its neighbours in the list.
export function compareSet(curId, items, list, max = 4) {
  const run = burstGroups(items).find(r => r.some(it => it.id === curId));
  if (run && run.length > 1) {
    const ids = run.map(it => it.id), i = ids.indexOf(curId), from = Math.max(0, Math.min(i - 1, ids.length - max));
    return ids.slice(from, from + max);
  }
  const i = list.indexOf(curId); if (i < 0) return [curId];
  const from = Math.max(0, Math.min(i, list.length - 2));
  return list.slice(from, from + Math.min(max, 2));
}

// "AI pilih terbaik": one per burst (the sharpest), nothing blurred or with closed eyes, then the best share by
// sharpness, faces and stars. Stars 4+ and protected photos are always in. items: [{id, time, sharp, faceSharp, faceArea,
// rating, protect, sig}], labels: Map id -> labels[]; share 0..1 (1 = every good one) -> Set of ids
export function bestPicks(items, labels, share = 1) {
  const must = new Set(items.filter(i => i.rating >= 4 || i.protect).map(i => i.id));
  const ok = items.filter(i => !(labels.get(i.id) ?? []).some(l => l === 'kabur' || l === 'mata' || l === 'berulang'));
  const top = Math.max(1e-9, ...items.map(i => i.faceSharp ?? i.sharp ?? 0));
  const score = i => (i.faceSharp ?? i.sharp ?? 0) / top + (i.faceArea >= MIN_FACE ? 0.5 : 0) + (i.rating || 0) * 0.4;
  const rest = ok.filter(i => !must.has(i.id)).sort((a, b) => score(b) - score(a));
  const keep = new Set([...must, ...rest.slice(0, rest.length ? Math.max(1, Math.round(rest.length * share)) : 0).map(i => i.id)]);
  return keep;
}
