// Skin retouch: mask from face polygons x skin tone, then guided-filter smoothing with optional fine detail.

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

function bounds(poly) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}
const scalePoly = (poly, sx, sy = sx) => {
  const b = bounds(poly);
  return poly.map(([x, y]) => [b.cx + (x - b.cx) * sx, b.cy + (y - b.cy) * sy]);
};

// Scanline fill: calls set(index) for each pixel centre inside poly.
export function fillPoly(poly, w, h, set) {
  const b = bounds(poly);
  const ys = Math.max(0, Math.floor(b.y0)), ye = Math.min(h - 1, Math.ceil(b.y1));
  for (let y = ys; y <= ye; y++) {
    const py = y + 0.5, xs = [];
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > py) !== (yj > py)) xs.push(xi + ((py - yi) / (yj - yi)) * (xj - xi));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(0, Math.ceil(xs[k] - 0.5)), xb = Math.min(w - 1, Math.floor(xs[k + 1] - 0.5));
      for (let x = xa; x <= xb; x++) set(y * w + x);
    }
  }
}

// Separable box blur (in place), radius r, on a Float32Array w*h.
export function boxBlur(a, w, h, r) {
  r = Math.max(1, Math.round(r));
  const tmp = new Float32Array(a.length), n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const o = y * w; let s = 0;
    for (let x = -r; x <= r; x++) s += a[o + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[o + x] = s / n;
      s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      a[y * w + x] = s / n;
      s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return a;
}

const ramp = (v, lo, hi, soft) => Math.min(clamp01((v - lo + soft) / soft), clamp01((hi + soft - v) / soft));
export function skinScore(r, g, b, range = 50) {
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  const extra = (range - 50) * 0.25;
  return ramp(cb, 77 - extra, 127 + extra, 8) * ramp(cr, 133 - extra, 173 + extra, 8);
}

export function faceRadius(faces) {
  if (!faces.length) return 2;
  const ws = faces.map(f => bounds(f.oval).w).sort((a, b) => a - b);
  return Math.max(2, Math.round(ws[Math.floor(ws.length / 2)] * 0.03));
}

// a face outline grown or shrunk about its centre (the 'Saiz kawasan' slider)
export const scaleFace = (f, k) => (k === 1 ? f : { ...f, oval: scalePoly(f.oval, k) });

export function skinMask(img, faces, settings = {}, bodyMask, allFaces = faces, indices = []) {
  const { width: w, height: h, data } = img;
  const mask = new Float32Array(w * h);
  if (!faces.length) return mask;
  let blur = 1;
  for (const f of faces) {
    const b = bounds(f.oval);
    blur = Math.max(blur, b.w * 0.015);
    fillPoly(scalePoly(f.oval, 1.15), w, h, i => { mask[i] = 1; });
    // neck band under the chin
    fillPoly([[b.x0, b.cy], [b.x1, b.cy], [b.x1, b.y1 + b.h * 0.5], [b.x0, b.y1 + b.h * 0.5]], w, h, i => { mask[i] = 1; });
    const dil = b.w * 0.03;
    for (const ex of f.exclude) {
      const eb = bounds(ex);
      fillPoly(scalePoly(ex, 1 + (2 * dil) / Math.max(1, eb.w), 1 + (2 * dil) / Math.max(1, eb.h)), w, h, i => { mask[i] = -1; });
    }
  }
  if (settings.body && bodyMask) {
    const boxes = allFaces.map(f => bounds(f.oval));
    const selected = new Set(indices);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (mask[i] !== 0) continue;
      const confidence = bodyMask.data[Math.floor(y * bodyMask.h / h) * bodyMask.w + Math.floor(x * bodyMask.w / w)];
      if (confidence < 0.35) continue;
      let nearest = -1, best = Infinity;
      for (let j = 0; j < boxes.length; j++) {
        const b = boxes[j];
        const distance = (x - b.cx) ** 2 + (y - b.cy) ** 2;
        if (distance < best) { best = distance; nearest = j; }
      }
      if (selected.has(nearest)) mask[i] = clamp01((confidence - 0.35) / 0.4) * settings.body / 100;
    }
  }
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] > 0) mask[i] *= skinScore(data[i * 4], data[i * 4 + 1], data[i * 4 + 2], settings.skinRange);
    else mask[i] = 0;
  }
  return boxBlur(mask, w, h, blur);
}

export function smoothSkin(img, mask, { smooth = 50, detail = 50, radius = 4 } = {}) {
  const { width: W, height: H, data } = img;
  const amt = clamp01(smooth / 100);
  if (amt === 0) return;
  // work only inside the mask's bounding box (+ margin) for speed on full-res photos
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mask[y * W + x] > 0) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return;
  const m = Math.ceil(radius * 2) + 2;
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(W - 1, x1 + m); y1 = Math.min(H - 1, y1 + m);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, n = w * h;
  const eps = (0.02 + amt * 0.08) ** 2, fineR = Math.max(1, radius / 12), det = clamp01(detail / 100);
  const I = new Float32Array(n), II = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n), G = new Float32Array(n);
  for (let c = 0; c < 3; c++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = data[((y + y0) * W + x + x0) * 4 + c] / 255;
      I[y * w + x] = v; II[y * w + x] = v * v;
    }
    const meanI = boxBlur(Float32Array.from(I), w, h, radius);
    boxBlur(II, w, h, radius);
    for (let i = 0; i < n; i++) {
      const varI = II[i] - meanI[i] * meanI[i];
      A[i] = varI / (varI + eps); B[i] = meanI[i] - A[i] * meanI[i];
    }
    boxBlur(A, w, h, radius); boxBlur(B, w, h, radius);
    G.set(I);
    if (det) for (let k = 0; k < 3; k++) boxBlur(G, w, h, fineR);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, gi = (y + y0) * W + x + x0, k = mask[gi] * amt;
      if (k > 0) {
        const out = A[i] * I[i] + B[i] + (det ? (I[i] - G[i]) * det : 0);
        data[gi * 4 + c] = (I[i] + (out - I[i]) * k) * 255;
      }
    }
  }
}

// ---- per person: settings, shine, blemishes ----
const KEYS = ['smooth', 'detail', 'shine', 'blemish', 'area'];
const DEF = { smooth: 0, detail: 50, shine: 0, blemish: 0, area: 100 }; // area: size of the retouched face region, %
// retouch: {smooth, detail, shine, blemish, people: [override | {on:false} | null per face]} -> settings for face i, or null
export function personSettings(r, i) {
  if (!r) return null;
  const p = r.people?.[i];
  if (p?.on === false) return null;
  const s = Object.fromEntries(KEYS.map(k => [k, p?.[k] ?? r[k] ?? DEF[k]]));
  for (const k of ['fine', 'medium', 'large', 'warm', 'cool', 'skinRange', 'body']) {
    const value = p?.[k] ?? r[k];
    if (value != null) s[k] = value;
  }
  return active(s) ? s : null;
}
const active = s => ['smooth', 'shine', 'blemish', 'fine', 'medium', 'large', 'warm', 'cool'].some(k => !!s[k]);
export const hasRetouch = r => !!r && (active(r) || !!r.people?.some(p => p && p.on !== false && active(p)));

// Split luminance into three bands. Limit contrast at high-contrast boundaries.
export function skinFinish(img, mask, s, radius) {
  const temperature = ((s.warm || 0) - (s.cool || 0)) * 0.18;
  const detail = s.fine || s.medium || s.large;
  if (!detail && !temperature) return;
  const b = maskBox(mask, img.width, img.height, Math.ceil(radius * 2));
  if (!b) return;
  const { w, h } = b, d = img.data;
  const pixel = i => (Math.floor(i / w) + b.y0) * img.width + i % w + b.x0;
  let bands;
  if (detail) {
    const light = new Float32Array(w * h);
    for (let i = 0; i < light.length; i++) {
      const q = pixel(i) * 4;
      light[i] = 0.299 * d[q] + 0.587 * d[q + 1] + 0.114 * d[q + 2];
    }
    bands = [light, ...[radius / 8, radius / 2, radius * 2].map(r => boxBlur(light.slice(), w, h, r))];
  }
  for (let i = 0; i < w * h; i++) {
    const index = pixel(i), weight = mask[index];
    if (!weight) continue;
    let shift = 0;
    if (bands) {
      const [a, b1, c, base] = bands;
      shift = ((a[i] - b1[i]) * (s.fine || 0) + (b1[i] - c[i]) * (s.medium || 0) + (c[i] - base[i]) * (s.large || 0)) / 100;
      shift = 22 * Math.tanh(shift / 22);
    }
    const q = index * 4;
    d[q] += weight * (shift + temperature);
    d[q + 1] += weight * shift;
    d[q + 2] += weight * (shift - temperature);
  }
}
// faces with identical settings are done in one pass: [{settings, faces: [index]}]
export function retouchGroups(r, n) {
  const groups = new Map();
  for (let i = 0; i < n; i++) {
    const s = personSettings(r, i); if (!s) continue;
    const k = JSON.stringify(s);
    if (!groups.has(k)) groups.set(k, { settings: s, faces: [] });
    groups.get(k).faces.push(i);
  }
  return [...groups.values()];
}

function maskBox(mask, W, H, margin) {
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mask[y * W + x] > 0) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - margin); y0 = Math.max(0, y0 - margin); x1 = Math.min(W - 1, x1 + margin); y1 = Math.min(H - 1, y1 + margin);
  return { x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
// channels of the box as floats 0..1, plus blurred copies at the given radii
function channels(img, b, radii) {
  const { width: W, data } = img, n = b.w * b.h;
  const ch = [0, 1, 2].map(c => { const a = new Float32Array(n); for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) a[y * b.w + x] = data[((y + b.y0) * W + x + b.x0) * 4 + c] / 255; return a; });
  return { ch, blur: radii.map(r => ch.map(a => boxBlur(Float32Array.from(a), b.w, b.h, r))) };
}
const lum = (c, i) => 0.299 * c[0][i] + 0.587 * c[1][i] + 0.114 * c[2][i];

// Kurangkan kilat: bright, flat hot spots on skin are pulled to the skin colour around them.
export function reduceShine(img, mask, amount = 50, radius = 4) {
  const amt = clamp01(amount / 100); if (!amt) return;
  const R = Math.max(2, Math.round(radius * 3)), b = maskBox(mask, img.width, img.height, R + 2); if (!b) return;
  const { ch, blur: [bl] } = channels(img, b, [R]);
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const i = y * b.w + x, gi = (y + b.y0) * img.width + x + b.x0, m = mask[gi]; if (m <= 0) continue;
    const L = lum(ch, i), hot = clamp01((L - lum(bl, i) - 0.04) / 0.1) * clamp01((L - 0.5) / 0.2), k = hot * amt * m;
    if (k > 0) for (let c = 0; c < 3; c++) img.data[gi * 4 + c] = (ch[c][i] + (bl[c][i] - ch[c][i]) * k) * 255;
  }
}

// Jerawat sementara: small spots darker or redder than the skin around them are lifted to it; texture stays.
export function healBlemish(img, mask, amount = 50, radius = 4) {
  const amt = clamp01(amount / 100); if (!amt) return;
  const r1 = Math.max(1, Math.round(radius / 4)), r2 = Math.max(r1 + 1, Math.round(radius * 2));
  const b = maskBox(mask, img.width, img.height, r2 + 2); if (!b) return;
  const { blur: [s, l] } = channels(img, b, [r1, r2]);
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const i = y * b.w + x, gi = (y + b.y0) * img.width + x + b.x0, m = mask[gi]; if (m <= 0) continue;
    const dark = lum(l, i) - lum(s, i), red = (s[0][i] - s[1][i]) - (l[0][i] - l[1][i]);
    const k = Math.min(1, clamp01((dark - 0.02) / 0.06) + clamp01((red - 0.03) / 0.08)) * amt * m;
    if (k > 0) for (let c = 0; c < 3; c++) img.data[gi * 4 + c] += (l[c][i] - s[c][i]) * k * 255;
  }
}
