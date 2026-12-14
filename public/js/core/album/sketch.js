// Reads a hand-drawn album layout (a photo of a sketch on paper): closed boxes / ovals become photo slots,
// long thin boxes become text lines. Optional outer box = the spread. Pure: works on a grayscale array.
// Result: {aspect (spread w/h), slots: [{x, y, w, h (fractions of the spread), kind: 'photo'|'text', shape: 'rect'|'oval'}]}

// Local background (paper brightness) by a box blur over an integral image, so shadows on the paper don't matter.
function background(g, W, H, r) {
  const I = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += g[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; } }
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(W, x + r + 1), y1 = Math.min(H, y + r + 1);
    out[y * W + x] = (I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  }
  return out;
}

export function readSketch({ data: g, width: W, height: H }) {
  const bg = background(g, W, H, Math.max(8, Math.round(Math.max(W, H) / 25)));
  const ink0 = new Uint8Array(W * H);
  for (let i = 0; i < g.length; i++) ink0[i] = g[i] < bg[i] * 0.72 ? 1 : 0;
  const ink = new Uint8Array(W * H); // close small gaps in the pen line
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!ink0[y * W + x]) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H) ink[Y * W + X] = 1; }
  }
  // label paper regions (4-connected); the one touching the border is the outside
  const lab = new Int32Array(W * H).fill(-1), regions = [], stack = [];
  for (let s = 0; s < W * H; s++) {
    if (ink[s] || lab[s] >= 0) continue;
    const id = regions.length, r = { n: 0, x0: W, y0: H, x1: 0, y1: 0, edge: false };
    lab[s] = id; stack.push(s);
    while (stack.length) {
      const p = stack.pop(), x = p % W, y = (p - x) / W;
      r.n++; if (x < r.x0) r.x0 = x; if (x > r.x1) r.x1 = x; if (y < r.y0) r.y0 = y; if (y > r.y1) r.y1 = y;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) r.edge = true;
      for (const q of [p - 1, p + 1, p - W, p + W]) {
        if (q < 0 || q >= W * H || (q === p - 1 && x === 0) || (q === p + 1 && x === W - 1)) continue;
        if (!ink[q] && lab[q] < 0) { lab[q] = id; stack.push(q); }
      }
    }
    regions.push(r);
  }
  const pad = 2; // interior of a box -> roughly the middle of its pen line
  let inside = regions.filter(r => !r.edge && r.n >= 0.002 * W * H)
    .map(r => ({ x0: r.x0 - pad, y0: r.y0 - pad, x1: r.x1 + 1 + pad, y1: r.y1 + 1 + pad, fill: r.n / ((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1)) }));
  // a box covering most of the paper is the spread itself
  let frame = { x0: 0, y0: 0, x1: W, y1: H };
  const big = inside.filter(b => (b.x1 - b.x0) * (b.y1 - b.y0) > 0.45 * W * H).sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0))[0];
  if (big && inside.length > 1) { frame = big; inside = inside.filter(b => b !== big); }
  const fw = frame.x1 - frame.x0, fh = frame.y1 - frame.y0;
  const slots = inside.map(b => {
    const s = { x: (b.x0 - frame.x0) / fw, y: (b.y0 - frame.y0) / fh, w: (b.x1 - b.x0) / fw, h: (b.y1 - b.y0) / fh };
    const px = (b.x1 - b.x0) / (b.y1 - b.y0);
    s.kind = s.h < 0.12 && px > 4 ? 'text' : 'photo';
    s.shape = s.kind === 'photo' && b.fill < 0.88 ? 'oval' : 'rect';
    return s;
  }).sort((a, b) => a.x - b.x || a.y - b.y);
  return { aspect: fw / fh, slots: tidy(slots) };
}

// Snap edges that are nearly in line, and make nearly-equal boxes in one row the same size.
export function tidy(slots, tol = 0.015) {
  const S = slots.map(s => ({ ...s }));
  const snap = (get, set) => {
    const v = S.flatMap((s, i) => get(s).map((val, k) => ({ i, k, val }))).sort((a, b) => a.val - b.val);
    for (let a = 0; a < v.length;) {
      let b = a + 1;
      while (b < v.length && v[b].val - v[b - 1].val < tol) b++;
      const mean = v.slice(a, b).reduce((t, e) => t + e.val, 0) / (b - a);
      for (let c = a; c < b; c++) set(S[v[c].i], v[c].k, mean);
      a = b;
    }
  };
  const edgesX = S.map(s => [s.x, s.x + s.w]), edgesY = S.map(s => [s.y, s.y + s.h]);
  snap(s => edgesX[S.indexOf(s)], (s, k, m) => { edgesX[S.indexOf(s)][k] = m; });
  snap(s => edgesY[S.indexOf(s)], (s, k, m) => { edgesY[S.indexOf(s)][k] = m; });
  S.forEach((s, i) => { s.x = edgesX[i][0]; s.w = edgesX[i][1] - s.x; s.y = edgesY[i][0]; s.h = edgesY[i][1] - s.y; });
  // rows: same top
  const rows = new Map();
  for (const s of S) { const k = s.y.toFixed(6); rows.set(k, [...(rows.get(k) ?? []), s]); }
  for (const row of rows.values()) {
    for (const key of ['w', 'h']) {
      const done = new Set();
      for (const s of row) {
        if (done.has(s)) continue;
        const group = row.filter(t => !done.has(t) && Math.abs(t[key] - s[key]) / Math.max(t[key], s[key]) < 0.05);
        const mean = group.reduce((a, t) => a + t[key], 0) / group.length;
        for (const t of group) { t[key] = mean; done.add(t); }
      }
    }
  }
  return S;
}
