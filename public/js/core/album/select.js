// Picking which photos go in the album: burst collapse and time-based moments.

const grey = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

// Variance of the Laplacian on luminance: higher = sharper.
export function sharpness(img) {
  const { width: w, height: h, data } = img;
  const g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = grey(data, i * 4);
  let sum = 0, sum2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
    sum += l; sum2 += l * l; n++;
  }
  if (!n) return 0;
  const m = sum / n;
  return sum2 / n - m * m;
}

// 32x32 greyscale thumbnail (area average) for similarity checks.
export function signature(img) {
  const { width: w, height: h, data } = img, out = new Uint8Array(1024), raw = new Float32Array(1024);
  for (let by = 0; by < 32; by++) for (let bx = 0; bx < 32; bx++) {
    const x0 = Math.floor((bx * w) / 32), x1 = Math.max(x0 + 1, Math.floor(((bx + 1) * w) / 32));
    const y0 = Math.floor((by * h) / 32), y1 = Math.max(y0 + 1, Math.floor(((by + 1) * h) / 32));
    let s = 0, n = 0;
    for (let y = y0; y < y1 && y < h; y++) for (let x = x0; x < x1 && x < w; x++) { s += grey(data, (y * w + x) * 4); n++; }
    raw[by * 32 + bx] = n ? s / n : 0;
  }
  // 3x3 smoothing so focus differences between burst frames don't read as a different picture
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const yy = y + dy, xx = x + dx;
      if (yy >= 0 && yy < 32 && xx >= 0 && xx < 32) { s += raw[yy * 32 + xx]; n++; }
    }
    out[y * 32 + x] = s / n;
  }
  return out;
}

const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
const byTime = items => [...items].sort((a, b) => a.time - b.time || String(a.id).localeCompare(String(b.id)));

// Runs of similar photos taken close together (by camera time). Items without time or sig stand alone.
export function burstGroups(items, windowMs = 3000, maxDiff = 12) {
  const out = [];
  for (const it of byTime(items.filter(i => i.time != null))) {
    const run = out[out.length - 1], last = run?.[run.length - 1];
    if (last && it.time - last.time <= windowMs && it.sig && last.sig && diff(it.sig, last.sig) < maxDiff) run.push(it);
    else out.push([it]);
  }
  return out.concat(items.filter(i => i.time == null).map(i => [i]));
}

export function collapseBursts(items, windowMs = 3000, maxDiff = 12) {
  return burstGroups(items, windowMs, maxDiff).map(run => run.reduce((best, x) => (x.sharp > best.sharp ? x : best)));
}

export function groupMoments(items, gapMs = 20 * 60_000) {
  const out = [];
  for (const it of byTime(items)) {
    const cur = out[out.length - 1];
    if (cur && it.time - cur[cur.length - 1].time <= gapMs) cur.push(it); else out.push([it]);
  }
  return out;
}
