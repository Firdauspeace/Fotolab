// Free collage for one spread: photos at their own shape, varied sizes, loose placement and a slight tilt.
// Many random layouts are tried and scored with layout rules; the best one wins.
// Coordinates: fractions of the spread's trim box (x across both pages, spine at x = 0.5). A = trim width / height.
// Item: {id, x, y, w, h, rotate} — x, y = top-left of the unrotated photo, rotate in degrees about its centre.

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Axis-aligned box of the rotated photo: {x0, y0, x1, y1}.
export function itemBox(it, A) {
  const r = ((it.rotate || 0) * Math.PI) / 180, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
  const wa = it.w * A, h = it.h;                       // in height units
  const hx = (c * wa + s * h) / 2 / A, hy = (s * wa + c * h) / 2;
  const cx = it.x + it.w / 2, cy = it.y + it.h / 2;
  return { x0: cx - hx, y0: cy - hy, x1: cx + hx, y1: cy + hy };
}

const MX = 0.03, MY = 0.07;                             // outer margin (x is a fraction of the much wider spread)
const POWER = [[1 / 3, 0.4], [2 / 3, 0.4], [1 / 3, 0.6], [2 / 3, 0.6], [1 / 6, 0.5], [5 / 6, 0.5]];
const sizeOf = (area, aspect, A) => { const w = Math.sqrt((area * aspect) / A); return { w, h: (w * A) / aspect }; };
const inter = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const boxArea = b => (b.x1 - b.x0) * (b.y1 - b.y0);

function candidate(ps, A, r) {
  const n = ps.length, k = Math.min(1, 4 / (n + 1)), placed = [];
  const items = ps.map((p, i) => {
    const area = i === 0 ? (n === 1 ? 0.45 + r() * 0.15 : (0.2 + r() * 0.14) * Math.max(0.75, k))
      : i === 1 ? (0.08 + r() * 0.07) * k * 1.3 : (0.05 + r() * 0.06) * k * 1.3;
    let { w, h } = sizeOf(area, p.aspect, A);
    const fit = Math.min(1, (1 - 2 * MY) / h, (0.5 - MX) / w);   // never taller than the page, never wider than one page
    w *= fit; h *= fit;
    let cx, cy;
    if (i === 0 && n > 1) { const [px, py] = POWER[Math.floor(r() * 4)]; cx = px + (r() - 0.5) * 0.08; cy = py + (r() - 0.5) * 0.1; }
    else if (n === 1) { cx = r() < 0.5 ? 0.25 : 0.75; cy = 0.5; }
    const tilt = i === 0 ? (r() < 0.6 ? 0 : (r() < 0.5 ? -1 : 1) * (0.5 + r() * 1.5)) : (r() < 0.35 ? 0 : (r() < 0.5 ? -1 : 1) * (1.5 + r() * 3.5));
    const it = { id: p.id, w, h, rotate: Math.round(tilt * 10) / 10 };
    if (cx == null) { // a few spots, keep the one that crowds the photos already placed the least
      let bestSpot = null, least = Infinity;
      for (let t = 0; t < 24; t++) {
        const x = MX + w / 2 + r() * Math.max(0, 1 - 2 * MX - w), y = MY + h / 2 + r() * Math.max(0, 1 - 2 * MY - h);
        const bx = itemBox({ ...it, x: x - w / 2, y: y - h / 2 }, A);
        const crowd = placed.reduce((s, q) => s + inter(bx, q), 0);
        if (crowd < least) { least = crowd; bestSpot = [x, y]; }
      }
      [cx, cy] = bestSpot;
    }
    it.x = cx - w / 2; it.y = cy - h / 2;
    placed.push(itemBox(it, A));
    return it;
  });
  // bigger photos underneath, smaller ones on top
  return [items[0], ...items.slice(1).sort((a, b) => b.w * b.h - a.w * a.h)];
}

function cost(items, ps, A) {
  const byId = new Map(ps.map(p => [p.id, p])), boxes = items.map(it => itemBox(it, A));
  let c = 0;
  // inside the margins
  for (const b of boxes) c += 60 * (Math.max(0, MX - b.x0) + Math.max(0, b.x1 - 1 + MX)) + 30 * (Math.max(0, MY - b.y0) + Math.max(0, b.y1 - 1 + MY));
  // overlaps: a little is fine (collage feel), a lot is not; never over a face
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const o = inter(boxes[i], boxes[j]) / Math.min(boxArea(boxes[i]), boxArea(boxes[j]));
      if (o > 0.1) c += (o - 0.1) * 40;
      for (const f of byId.get(items[i].id).faces ?? []) {
        const fb = { x0: items[i].x + f.x * items[i].w, y0: items[i].y + f.y * items[i].h };
        fb.x1 = fb.x0 + f.w * items[i].w; fb.y1 = fb.y0 + f.h * items[i].h;
        c += 25 * inter(fb, boxes[j]) / Math.max(1e-9, boxArea(fb));
      }
    }
  }
  // the fold: no face on it, no photo barely crossing it
  items.forEach((it, i) => {
    const b = boxes[i];
    if (b.x0 < 0.5 && b.x1 > 0.5) {
      const part = Math.min(0.5 - b.x0, b.x1 - 0.5) / (b.x1 - b.x0);
      c += part < 0.3 ? 1.5 : 0.6;
      for (const f of byId.get(it.id).faces ?? []) {
        const fx0 = it.x + f.x * it.w, fx1 = fx0 + f.w * it.w;
        if (fx0 < 0.5 && fx1 > 0.5) c += 15;
      }
    }
  });
  // visual balance and both pages in use
  const areas = items.map(it => it.w * it.h), W = areas.reduce((a, b) => a + b, 0);
  const cx = items.reduce((s, it, i) => s + areas[i] * (it.x + it.w / 2), 0) / W;
  const cy = items.reduce((s, it, i) => s + areas[i] * (it.y + it.h / 2), 0) / W;
  c += 6 * Math.abs(cx - 0.5) + 3 * Math.abs(cy - 0.5);
  if (items.length > 1) {
    const left = items.reduce((s, it, i) => s + (it.x + it.w / 2 < 0.5 ? areas[i] : 0), 0) / W;
    c += 3 * Math.abs(left - 0.5) + (left === 0 || left === 1 ? 5 : 0);
  }
  // how much of the spread is covered: airy, not crammed, not empty
  const cover = W;
  c += 5 * (Math.max(0, 0.38 - cover) + Math.max(0, cover - 0.62));
  // the main photo on a power point, and clearly the biggest
  if (items.length > 1) {
    const h = items[0], hx = h.x + h.w / 2, hy = h.y + h.h / 2;
    c += 2 * Math.min(...POWER.slice(0, 4).map(([px, py]) => Math.hypot(px - hx, (py - hy) / A)));
    const second = Math.max(...areas.slice(1));
    if (areas[0] < second * 1.6) c += 3;
  }
  return c;
}

// photos: [{id, aspect, score, faces: [{x, y, w, h}] (normalised to the photo)}]; A = spread trim aspect.
export function collage(photos, A, { seed = 1, tries = 700 } = {}) {
  if (!photos.length) return [];
  const ps = [...photos].sort((a, b) => b.score - a.score);
  const r = rng(seed);
  let best = null, bestCost = Infinity;
  for (let t = 0; t < tries; t++) {
    const items = candidate(ps, A, r), c = cost(items, ps, A);
    if (c < bestCost) { best = items; bestCost = c; }
  }
  return best;
}
