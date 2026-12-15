// Spot removal without AI: each spot is filled from a nearby patch, colour-matched at the edge, soft-edged. Pure.
// spot: {x, y, r (fractions of width / height / width), sx, sy (source centre)}
const ringStats = (d, W, H, cx, cy, r) => {
  const s = [0, 0, 0]; let n = 0;
  for (let t = 0; t < 32; t++) {
    const a = (t / 32) * Math.PI * 2, x = Math.round(cx + Math.cos(a) * r * 1.15), y = Math.round(cy + Math.sin(a) * r * 1.15);
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const q = (y * W + x) * 4; s[0] += d[q]; s[1] += d[q + 1]; s[2] += d[q + 2]; n++;
  }
  return n ? s.map(v => v / n) : [0, 0, 0];
};

// best source nearby: the patch whose surroundings look most like the spot's surroundings
export function findSource(img, spot) {
  const { width: W, height: H, data: d } = img, r = Math.max(2, spot.r * W), cx = spot.x * W, cy = spot.y * H;
  const ring = (x0, y0) => { const out = []; for (let t = 0; t < 24; t++) { const a = (t / 24) * Math.PI * 2, x = Math.round(x0 + Math.cos(a) * r * 1.3), y = Math.round(y0 + Math.sin(a) * r * 1.3); if (x < 0 || y < 0 || x >= W || y >= H) return null; const q = (y * W + x) * 4; out.push(d[q], d[q + 1], d[q + 2]); } return out; };
  const target = ring(cx, cy);
  let best = null;
  for (const dist of [2.4, 3.2]) for (let t = 0; t < 12; t++) {
    const a = (t / 12) * Math.PI * 2, x = cx + Math.cos(a) * r * dist, y = cy + Math.sin(a) * r * dist;
    if (x - r < 0 || y - r < 0 || x + r >= W || y + r >= H) continue;
    const c = ring(x, y); if (!c) continue;
    let e = 0; if (target) for (let i = 0; i < c.length; i++) e += (c[i] - target[i]) ** 2;
    if (!best || e < best.e) best = { e, x, y };
  }
  return best ? { sx: best.x / W, sy: best.y / H } : { sx: Math.min(0.99, spot.x + spot.r * 3), sy: spot.y };
}

export function healSpots(img, spots) {
  const { width: W, height: H, data: d } = img;
  for (const s of spots || []) {
    const r = Math.max(1.5, s.r * W), tx = s.x * W, ty = s.y * H, sx = s.sx * W, sy = s.sy * H;
    const tm = ringStats(d, W, H, tx, ty, r), sm = ringStats(d, W, H, sx, sy, r), diff = tm.map((v, i) => v - sm[i]);
    const x0 = Math.max(0, Math.floor(tx - r)), x1 = Math.min(W - 1, Math.ceil(tx + r)), y0 = Math.max(0, Math.floor(ty - r)), y1 = Math.min(H - 1, Math.ceil(ty + r));
    const src = d.slice();
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dist = Math.hypot(x - tx, y - ty) / r; if (dist >= 1) continue;
      const a = dist < 0.6 ? 1 : 1 - (dist - 0.6) / 0.4;
      const px = Math.round(x - tx + sx), py = Math.round(y - ty + sy); if (px < 0 || py < 0 || px >= W || py >= H) continue;
      const q = (y * W + x) * 4, p = (py * W + px) * 4;
      for (let c = 0; c < 3; c++) d[q + c] += (src[p + c] + diff[c] - d[q + c]) * a;
    }
  }
}
