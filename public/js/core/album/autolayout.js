// Many layouts for the photos of one spread (↑ / ↓ in the Album tab), best fitting first. Pure.
// A layout: {id, slots: [{x, y, w, h, kind: 'photo'}]} in fractions of the spread (spine at x = 0.5); A = spread W / H.
const comps = (m, maxPart = 3, maxParts = 3) => { // ways to write m as an ordered sum of parts 1..maxPart
  const out = [];
  const go = (left, acc) => { if (!left) { out.push(acc); return; } if (acc.length >= maxParts) return; for (let p = 1; p <= Math.min(maxPart, left); p++) go(left - p, [...acc, p]); };
  go(m, []); return out;
};
const cell = (x, y, w, h) => ({ x, y, w, h, kind: 'photo' });
// rows of photos: parts = photos per row, all rows the same height
function rows(b, parts, gx, gy) {
  const h = (b.h - gy * (parts.length - 1)) / parts.length, out = [];
  parts.forEach((n, r) => { const w = (b.w - gx * (n - 1)) / n; for (let c = 0; c < n; c++) out.push(cell(b.x + c * (w + gx), b.y + r * (h + gy), w, h)); });
  return out;
}
function cols(b, parts, gx, gy) {
  const w = (b.w - gx * (parts.length - 1)) / parts.length, out = [];
  parts.forEach((n, c) => { const h = (b.h - gy * (n - 1)) / n; for (let r = 0; r < n; r++) out.push(cell(b.x + c * (w + gx), b.y + r * (h + gy), w, h)); });
  return out;
}
// one big photo and the others in a strip beside / above / below it
function hero(b, m, gx, gy, side, f) {
  if (m < 2) return null;
  const k = m - 1, out = [];
  if (side === 'L' || side === 'R') {
    const bw = b.w * f - gx / 2, sw = b.w - bw - gx, sx = side === 'L' ? b.x + bw + gx : b.x, hx = side === 'L' ? b.x : b.x + sw + gx;
    out.push(cell(hx, b.y, bw, b.h));
    const h = (b.h - gy * (k - 1)) / k; for (let i = 0; i < k; i++) out.push(cell(sx, b.y + i * (h + gy), sw, h));
  } else {
    const bh = b.h * f - gy / 2, sh = b.h - bh - gy, sy = side === 'T' ? b.y + bh + gy : b.y, hy = side === 'T' ? b.y : b.y + sh + gy;
    out.push(cell(b.x, hy, b.w, bh));
    const w = (b.w - gx * (k - 1)) / k; for (let i = 0; i < k; i++) out.push(cell(b.x + i * (w + gx), sy, w, sh));
  }
  return out;
}
function pageLayouts(b, m, gx, gy) {
  if (!m) return [[]];
  const out = [];
  if (m === 1) { out.push([cell(b.x, b.y, b.w, b.h)]); out.push([cell(b.x + b.w * 0.12, b.y + b.h * 0.1, b.w * 0.76, b.h * 0.8)]); return out; }
  for (const p of comps(m)) { out.push(rows(b, p, gx, gy)); if (p.length > 1) out.push(cols(b, p, gx, gy)); }
  for (const side of ['L', 'R', 'T', 'B']) for (const f of [0.62, 0.7]) { const h = hero(b, m, gx, gy, side, f); if (h && m - 1 <= 4) out.push(h); }
  return out;
}

// cost: how far each photo would have to be cropped (photos and slots paired by shape), plus a nudge against tiny slots
function cost(slots, aspects, A) {
  const sa = slots.map(s => (s.w * A) / s.h).sort((a, b) => a - b), pa = [...aspects].sort((a, b) => a - b);
  let c = 0; for (let i = 0; i < sa.length; i++) c += Math.abs(Math.log(sa[i] / pa[i]));
  const areas = slots.map(s => s.w * s.h), small = Math.min(...areas) / Math.max(...areas);
  return c / slots.length + (small < 0.12 ? 0.4 : 0);
}

const SPACINGS = [{ id: 'm', m: 0.06, g: 0.018 }, { id: 'l', m: 0.1, g: 0.03 }, { id: 't', m: 0.035, g: 0.01 }, { id: 'b', m: 0, g: 0.006 }];

// aspects: the photos' width / height, in order. -> up to `max` layouts, best first, no two alike
export function autoLayouts(aspects, A, max = 100) {
  const n = aspects.length; if (!n) return [];
  const all = [];
  for (const sp of SPACINGS) {
    const mx = sp.m / A, my = sp.m, gx = sp.g / A, gy = sp.g, inner = sp.m ? 0.02 / A : sp.g / A / 2; // inner: room either side of the fold
    const L = { x: mx, y: my, w: 0.5 - mx - inner, h: 1 - 2 * my }, R = { x: 0.5 + inner, y: my, w: 0.5 - mx - inner, h: 1 - 2 * my };
    if (n === 1) { // the one photo across the whole spread, or on one page
      all.push({ slots: [cell(mx, my, 1 - 2 * mx, 1 - 2 * my)], sp: sp.id, kind: 'span' });
    }
    for (let k = 0; k <= n; k++) {
      if (k > 9 || n - k > 9) continue;
      const left = pageLayouts(L, k, gx, gy), right = pageLayouts(R, n - k, gx, gy);
      const lim = (list, m) => (m <= 1 ? list : list.slice(0, 12));
      for (const a of lim(left, k)) for (const b of lim(right, n - k)) {
        const slots = [...a, ...b]; if (slots.length !== n) continue;
        const balance = Math.abs(k - (n - k)) * 0.08 + (k && n - k ? 0 : 0.35);
        all.push({ slots, sp: sp.id, balance });
      }
    }
  }
  const key = l => l.slots.map(s => [s.x, s.y, s.w, s.h].map(v => v.toFixed(3)).join(',')).join(';');
  const seen = new Set(), scored = all.map(l => ({ ...l, cost: cost(l.slots, aspects, A) + (l.balance || 0) + (l.sp === 'm' ? 0 : l.sp === 'b' ? 0.06 : 0.03) }))
    .sort((a, b) => a.cost - b.cost);
  const out = [];
  for (const l of scored) { const k = key(l); if (seen.has(k)) continue; seen.add(k); out.push({ id: `auto-${out.length + 1}`, slots: l.slots }); if (out.length >= max) break; }
  return out;
}
