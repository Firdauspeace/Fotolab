// Auto Straighten: how much a photo leans, from its strong straight edges (walls, door frames, the horizon).
// Pure. img: {width, height, data} RGBA. -> degrees for recipe.rotate that makes those edges level / upright,
// or 0 when nothing in the photo is clearly straight.
// How: edge points are projected across each trial angle; at the true lean the straight lines stack up into
// sharp peaks (the projection is "sharpest"). Horizontal and vertical lines both vote.
export function autoStraighten(img, { max = 10 } = {}) {
  const { width: W, height: H, data: d } = img;
  let g = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  for (let pass = 0; pass < 2; pass++) { // soften: pixel stair-steps of a tilted line would read as level
    const t = g.slice();
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; g[i] = (t[i - W - 1] + 2 * t[i - W] + t[i - W + 1] + 2 * t[i - 1] + 4 * t[i] + 2 * t[i + 1] + t[i + W - 1] + 2 * t[i + W] + t[i + W + 1]) / 16; }
  }
  const hx = [], hy = [], hw = [], vx = [], vy = [], vw = [];
  const tan = Math.tan(((max + 2) * Math.PI) / 180);
  for (let y = 2; y < H - 2; y += 1) for (let x = 2; x < W - 2; x += 1) {
    const i = y * W + x;
    const gx = g[i - W + 1] + 2 * g[i + 1] + g[i + W + 1] - g[i - W - 1] - 2 * g[i - 1] - g[i + W - 1];
    const gy = g[i + W - 1] + 2 * g[i + W] + g[i + W + 1] - g[i - W - 1] - 2 * g[i - W] - g[i - W + 1];
    const m = Math.hypot(gx, gy); if (m < 30) continue;
    if (Math.abs(gx) <= Math.abs(gy) * tan) { hx.push(x); hy.push(y); hw.push(m); } // a near-level edge
    else if (Math.abs(gy) <= Math.abs(gx) * tan) { vx.push(x); vy.push(y); vw.push(m); } // a near-upright edge
  }
  if (hx.length + vx.length < 80) return 0;
  const D = Math.ceil(Math.hypot(W, H)) + 4;
  const sharp = (xs, ys, ws, deg, upright) => {
    if (!xs.length) return 0;
    const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), bins = new Float64Array(2 * D);
    for (let k = 0; k < xs.length; k++) {
      const p = upright ? xs[k] * c + ys[k] * s : ys[k] * c - xs[k] * s; // across the line direction
      const b = p + D, i0 = Math.floor(b), f = b - i0;
      bins[i0] += ws[k] * (1 - f); bins[i0 + 1] += ws[k] * f;
    }
    let sum = 0; for (const v of bins) sum += v * v;
    return sum;
  };
  const score = deg => sharp(hx, hy, hw, deg, false) + sharp(vx, vy, vw, deg, true);
  let best = 0, bestS = -1;
  const all = [];
  for (let a = -max; a <= max + 1e-9; a += 0.5) { const s = score(a); all.push(s); if (s > bestS) { bestS = s; best = a; } }
  for (let a = best - 0.5; a <= best + 0.5 + 1e-9; a += 0.05) { const s = score(a); if (s > bestS) { bestS = s; best = a; } }
  const median = all.sort((x, y) => x - y)[Math.floor(all.length / 2)];
  if (bestS < median * 1.15) return 0; // nothing clearly straight
  const rot = Math.round(-best * 10) / 10;
  return Math.abs(rot) < 0.1 ? 0 : rot;
}
