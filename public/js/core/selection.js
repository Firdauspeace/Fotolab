const clamp = (v, max = 1) => Math.max(0, Math.min(max, v));

export function selectionBox(start, end) {
  const x = clamp(Math.min(start.x, end.x)), y = clamp(Math.min(start.y, end.y));
  return {
    x, y,
    w: clamp(Math.max(start.x, end.x)) - x,
    h: clamp(Math.max(start.y, end.y)) - y,
  };
}

function colorDistance(pixels, a, b) {
  const r = pixels[a * 4] - pixels[b * 4];
  const g = pixels[a * 4 + 1] - pixels[b * 4 + 1];
  const blue = pixels[a * 4 + 2] - pixels[b * 4 + 2];
  return 0.25 * r * r + 0.5 * g * g + 0.25 * blue * blue;
}

// Grow from the stroke into nearby, similar pixels. An edge test stops growth
// at strong boundaries and a seed-color test also stops slow color drift.
export function quickSelection({ width, height, data }, points, radius) {
  const size = width * height, alpha = new Float32Array(size);
  if (!points.length) return alpha;
  const reach = Math.max(1, radius * 2);
  const reachSquared = reach ** 2;
  const seeds = new Int32Array(size);
  const queue = new Int32Array(size);
  let tail = 0;
  const seed = (x, y) => {
    const i = Math.round(y) * width + Math.round(x);
    if (alpha[i] || !data[i * 4 + 3]) return;
    alpha[i] = 1;
    seeds[i] = i;
    queue[tail++] = i;
  };
  let last;
  for (const p of points) {
    const x = clamp(p.x * width, width - 1), y = clamp(p.y * height, height - 1);
    if (last) {
      const dx = x - last.x, dy = y - last.y;
      const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)));
      for (let j = 1; j < steps; j++) seed(last.x + dx * j / steps, last.y + dy * j / steps);
    }
    seed(x, y);
    last = { x, y };
  }

  for (let head = 0; head < tail; head++) {
    const i = queue[head], x = i % width, y = Math.floor(i / width);
    const origin = seeds[i], ox = origin % width, oy = Math.floor(origin / width);
    const visit = (nx, ny) => {
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) return;
      const j = ny * width + nx;
      if (alpha[j] || !data[j * 4 + 3] || (nx - ox) ** 2 + (ny - oy) ** 2 > reachSquared) return;
      if (colorDistance(data, i, j) > 24 ** 2 || colorDistance(data, origin, j) > 40 ** 2) return;
      alpha[j] = 1;
      seeds[j] = origin;
      queue[tail++] = j;
    };
    visit(x - 1, y);
    visit(x + 1, y);
    visit(x, y - 1);
    visit(x, y + 1);
  }
  return alpha;
}
