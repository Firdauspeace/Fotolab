// Content-aware remove, no AI: the painted area is rebuilt from the texture around it (multi-scale PatchMatch,
// like "content-aware fill"), not copied from one spot. Pure: works on {width, height, data} RGBA.
// A stroke: {pts: [[x, y], ...], r}: points in 0..1 of the photo, r a fraction of the width.

import { fillPoly } from './retouch.js';

const PATCH = 3; // half size: 7 x 7 patches

// strokes -> hole mask (1 = rebuild), slightly widened so no fringe of the old thing is left
export function rasterStrokes(W, H, strokes) {
  const m = new Uint8Array(W * H);
  const dot = (cx, cy, r) => {
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(W - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(H - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) m[y * W + x] = 1;
  };
  for (const s of strokes || []) {
    if (s.lasso) {
      fillPoly(s.pts.map(([x, y]) => [x * W, y * H]), W, H, i => { m[i] = 1; });
      continue;
    }
    const r = Math.max(1.5, s.r * W) + 1.5, pts = s.pts || [];
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i]; dot(x * W, y * H, r);
      if (i) { // fill between points
        const [px, py] = pts[i - 1], dx = (x - px) * W, dy = (y - py) * H, n = Math.ceil(Math.hypot(dx, dy) / Math.max(1, r / 2));
        for (let t = 1; t < n; t++) dot(px * W + (dx * t) / n, py * H + (dy * t) / n, r);
      }
    }
  }
  return m;
}

// connected areas of the mask, as boxes
function areas(m, W, H) {
  const seen = new Uint8Array(W * H), out = [], stack = [];
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || seen[i]) continue;
    let x0 = W, y0 = H, x1 = 0, y1 = 0; seen[i] = 1; stack.push(i);
    while (stack.length) {
      const j = stack.pop(), x = j % W, y = (j / W) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const k of [j - 1, j + 1, j - W, j + W]) if (k >= 0 && k < m.length && m[k] && !seen[k] && Math.abs((k % W) - x) <= 1) { seen[k] = 1; stack.push(k); }
    }
    out.push({ x0, y0, x1, y1 });
  }
  return out;
}

// one level: rgb Float32 (3 per px), hole Uint8, w x h
function down(img, hole, w, h) {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), o = new Float32Array(W * H * 3), oh = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, n = 0, holes = 0;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const sx = Math.min(w - 1, x * 2 + dx), sy = Math.min(h - 1, y * 2 + dy), i = sy * w + sx;
      if (hole[i]) { holes++; continue; }
      r += img[i * 3]; g += img[i * 3 + 1]; b += img[i * 3 + 2]; n++;
    }
    const j = y * W + x;
    if (holes) oh[j] = 1;
    if (n) { o[j * 3] = r / n; o[j * 3 + 1] = g / n; o[j * 3 + 2] = b / n; }
  }
  return { img: o, hole: oh, w: W, h: H };
}

// first guess at the smallest level: grow the edge colours inwards
function onion(img, hole, w, h) {
  const left = hole.slice();
  let todo = true;
  while (todo) {
    todo = false;
    const next = [];
    for (let i = 0; i < left.length; i++) {
      if (!left[i]) continue;
      const x = i % w, y = (i / w) | 0; let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const j = Y * w + X; if (left[j]) continue;
        r += img[j * 3]; g += img[j * 3 + 1]; b += img[j * 3 + 2]; n++;
      }
      if (n) next.push([i, r / n, g / n, b / n]);
    }
    for (const [i, r, g, b] of next) { img[i * 3] = r; img[i * 3 + 1] = g; img[i * 3 + 2] = b; left[i] = 0; todo = true; }
  }
}

function solveLevel(L, prevNnf, rand, iters) {
  const { img, hole, w, h } = L, P = PATCH;
  // valid sources: patch fully inside and with no hole pixel
  const holeSum = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += hole[y * w + x]; holeSum[(y + 1) * (w + 1) + x + 1] = holeSum[y * (w + 1) + x + 1] + row; } }
  const holesIn = (x0, y0, x1, y1) => holeSum[(y1 + 1) * (w + 1) + x1 + 1] - holeSum[y0 * (w + 1) + x1 + 1] - holeSum[(y1 + 1) * (w + 1) + x0] + holeSum[y0 * (w + 1) + x0];
  const valid = new Uint8Array(w * h), sources = [];
  for (let y = P; y < h - P; y++) for (let x = P; x < w - P; x++) if (!holesIn(x - P, y - P, x + P, y + P)) { valid[y * w + x] = 1; sources.push(y * w + x); }
  const targets = []; for (let i = 0; i < hole.length; i++) if (hole[i]) targets.push(i);
  if (!sources.length || !targets.length) return null;
  const dist = (p, q, cut) => {
    const px = p % w, py = (p / w) | 0, qx = q % w, qy = (q / w) | 0; let d = 0, n = 0;
    for (let dy = -P; dy <= P; dy++) {
      const Y = py + dy; if (Y < 0 || Y >= h) continue;
      for (let dx = -P; dx <= P; dx++) {
        const X = px + dx; if (X < 0 || X >= w) continue;
        const a = (Y * w + X) * 3, b = ((qy + dy) * w + qx + dx) * 3;
        const e0 = img[a] - img[b], e1 = img[a + 1] - img[b + 1], e2 = img[a + 2] - img[b + 2];
        d += e0 * e0 + e1 * e1 + e2 * e2; n++;
        if (d > cut * n) return Infinity;
      }
    }
    return d / Math.max(1, n);
  };
  const nnf = new Int32Array(w * h).fill(-1), nd = new Float32Array(w * h).fill(Infinity);
  for (const p of targets) {
    let q = prevNnf ? prevNnf(p) : -1;
    if (q < 0 || !valid[q]) q = sources[(rand() * sources.length) | 0];
    nnf[p] = q; nd[p] = dist(p, q, Infinity);
  }
  const R = Math.max(w, h);
  for (let it = 0; it < iters; it++) {
    const fwd = it % 2 === 0, step = fwd ? 1 : -1;
    for (let t = 0; t < targets.length; t++) {
      const p = targets[fwd ? t : targets.length - 1 - t], px = p % w, py = (p / w) | 0;
      // propagation: a neighbour's match, shifted by one
      for (const [nx, ny] of [[px - step, py], [px, py - step]]) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const nq = nnf[ny * w + nx]; if (nq < 0) continue;
        const q = nq + (px - nx) + (py - ny) * w; if (q < 0 || q >= valid.length || !valid[q] || Math.abs((q % w) - (nq % w)) > 1) continue;
        const d = dist(p, q, nd[p]); if (d < nd[p]) { nd[p] = d; nnf[p] = q; }
      }
      // random search around the current match, smaller and smaller
      const bq = nnf[p], bx = bq % w, by = (bq / w) | 0;
      for (let r = R; r >= 1; r >>= 1) {
        const x = Math.round(bx + (rand() * 2 - 1) * r), y = Math.round(by + (rand() * 2 - 1) * r);
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const q = y * w + x; if (!valid[q]) continue;
        const d = dist(p, q, nd[p]); if (d < nd[p]) { nd[p] = d; nnf[p] = q; }
      }
    }
    // voting: every hole pixel becomes the average of what the patches covering it say
    const acc = new Float32Array(targets.length * 4);
    for (let t = 0; t < targets.length; t++) {
      const p = targets[t], px = p % w, py = (p / w) | 0;
      for (let dy = -P; dy <= P; dy++) for (let dx = -P; dx <= P; dx++) {
        const X = px + dx, Y = py + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const c = Y * w + X; if (!hole[c] || nnf[c] < 0) continue;
        const q = nnf[c] - dx - dy * w, wgt = 1 / (1 + nd[c] / 300);
        acc[t * 4] += img[q * 3] * wgt; acc[t * 4 + 1] += img[q * 3 + 1] * wgt; acc[t * 4 + 2] += img[q * 3 + 2] * wgt; acc[t * 4 + 3] += wgt;
      }
    }
    for (let t = 0; t < targets.length; t++) {
      const s = acc[t * 4 + 3]; if (!s) continue;
      const p = targets[t]; img[p * 3] = acc[t * 4] / s; img[p * 3 + 1] = acc[t * 4 + 1] / s; img[p * 3 + 2] = acc[t * 4 + 2] / s;
    }
  }
  return nnf;
}

// rebuild one area (box) of the image; other holes in the box are rebuilt too
function fillBox(imgData, mask, box, seed) {
  const { width: W, height: H, data: d } = imgData;
  const bw = box.x1 - box.x0 + 1, bh = box.y1 - box.y0 + 1, m = Math.max(20, Math.round(Math.max(bw, bh) * 1.2));
  const x0 = Math.max(0, box.x0 - m), y0 = Math.max(0, box.y0 - m), x1 = Math.min(W - 1, box.x1 + m), y1 = Math.min(H - 1, box.y1 + m);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, img = new Float32Array(w * h * 3), hole = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, s = (y + y0) * W + x + x0;
    hole[i] = mask[s]; img[i * 3] = d[s * 4]; img[i * 3 + 1] = d[s * 4 + 1]; img[i * 3 + 2] = d[s * 4 + 2];
  }
  let state = seed >>> 0 || 1;
  const rand = () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 4294967296; };
  const levels = [{ img, hole, w, h }];
  while (levels.length < 6) {
    const L = levels.at(-1); if (Math.min(L.w, L.h) < 4 * PATCH + 8) break;
    const D = down(L.img, L.hole, L.w, L.h);
    let any = false; for (const v of D.hole) if (v) { any = true; break; }
    if (!any) break;
    levels.push(D);
  }
  const top = levels.at(-1); onion(top.img, top.hole, top.w, top.h);
  let nnf = null, nw = 0;
  for (let l = levels.length - 1; l >= 0; l--) {
    const L = levels[l];
    if (l < levels.length - 1) { // start from the level above, scaled up
      const U = levels[l + 1];
      for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
        const i = y * L.w + x; if (!L.hole[i]) continue;
        const j = Math.min(U.h - 1, y >> 1) * U.w + Math.min(U.w - 1, x >> 1);
        L.img[i * 3] = U.img[j * 3]; L.img[i * 3 + 1] = U.img[j * 3 + 1]; L.img[i * 3 + 2] = U.img[j * 3 + 2];
      }
    }
    const prev = nnf, pw = nw, ph = levels[l + 1]?.h;
    const from = prev ? p => {
      const x = p % L.w, y = (p / L.w) | 0, j = Math.min(ph - 1, y >> 1) * pw + Math.min(pw - 1, x >> 1), q = prev[j];
      if (q < 0) return -1;
      const qx = (q % pw) * 2 + (x & 1), qy = ((q / pw) | 0) * 2 + (y & 1);
      return qx < L.w && qy < L.h ? qy * L.w + qx : -1;
    } : null;
    nnf = solveLevel(L, from, rand, l === 0 ? 4 : 6) || nnf; nw = L.w;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!hole[i]) continue;
    const s = ((y + y0) * W + x + x0) * 4;
    d[s] = img[i * 3]; d[s + 1] = img[i * 3 + 1]; d[s + 2] = img[i * 3 + 2];
    mask[(y + y0) * W + x + x0] = 0;
  }
}

export function inpaint(imgData, mask) {
  const { width: W, height: H } = imgData;
  const list = areas(mask, W, H);
  list.forEach((b, i) => fillBox(imgData, mask, b, 1234567 + i * 7919));
}

export function removeStrokes(imgData, strokes) {
  if (!strokes?.length) return;
  inpaint(imgData, rasterStrokes(imgData.width, imgData.height, strokes));
}

// Small spots (dust, specks) on smooth areas: much darker or lighter than what is around them, and small.
// -> [{x, y, r}] in 0..1 (r a fraction of the width). skip: boxes {x, y, w, h} (faces) left alone.
export function findSpots(imgData, { sensitivity = 50, skip = [] } = {}) {
  const { width: W, height: H, data: d } = imgData, n = W * H, L = new Float32Array(n);
  for (let i = 0; i < n; i++) L[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  const R0 = Math.max(3, Math.round(Math.max(W, H) / 220)), out = [];
  for (const R of [R0, R0 * 2]) { // two sizes: specks, and bigger spots
    for (const sp of spotsAt(R)) if (!out.some(o => Math.hypot((o.x - sp.x) * W, (o.y - sp.y) * H) < (o.r + sp.r) * W)) out.push(sp);
    if (out.length >= 300) break;
  }
  return out.slice(0, 300);
  function spotsAt(R) {
  const blur = (src, r) => { // box blur, both ways
    const t = new Float32Array(n), o = new Float32Array(n);
    for (let y = 0; y < H; y++) { let s = 0, c = 0; for (let x = -r; x < W + r; x++) { const a = x + r, b = x - r - 1; if (a < W && a >= 0) { s += src[y * W + a]; c++; } if (b >= 0 && b < W) { s -= src[y * W + b]; c--; } if (x >= 0 && x < W) t[y * W + x] = s / c; } }
    for (let x = 0; x < W; x++) { let s = 0, c = 0; for (let y = -r; y < H + r; y++) { const a = y + r, b = y - r - 1; if (a < H && a >= 0) { s += t[a * W + x]; c++; } if (b >= 0 && b < H) { s -= t[b * W + x]; c--; } if (y >= 0 && y < H) o[y * W + x] = s / c; } }
    return o;
  };
  const B = blur(L, R * 2), diff = new Float32Array(n); for (let i = 0; i < n; i++) diff[i] = L[i] - B[i];
  const sq = new Float32Array(n); for (let i = 0; i < n; i++) sq[i] = diff[i] * diff[i];
  const tex = blur(sq, R * 4); // how busy the surroundings are
  const k = 4.5 - (sensitivity / 100) * 2.5, hit = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const s = Math.sqrt(tex[i]) + 1.5; if (Math.abs(diff[i]) > k * s && Math.abs(diff[i]) > 6) hit[i] = 1; }
  const found = [], maxA = (R * 2.2) ** 2 * Math.PI;
  for (const b of areas(hit, W, H)) {
    const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
    if (bw * bh > maxA * 1.6 || bw > bh * 3 || bh > bw * 3) continue; // lines and big things are not spots
    if (bw < 2 && bh < 2 && sensitivity < 70) continue;
    const cx = (b.x0 + b.x1 + 1) / 2 / W, cy = (b.y0 + b.y1 + 1) / 2 / H;
    if (skip.some(s => cx >= s.x && cx <= s.x + s.w && cy >= s.y && cy <= s.y + s.h)) continue;
    found.push({ x: cx, y: cy, r: (Math.max(bw, bh) / 2 + 2) / W });
    if (found.length >= 300) break;
  }
  return found;
  }
}
