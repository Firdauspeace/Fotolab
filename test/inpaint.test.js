import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rasterStrokes, removeStrokes, findSpots } from '../public/js/core/inpaint.js';

const img = (W, H, f) => { const d = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d.set([...f(x, y), 255], (y * W + x) * 4); return { width: W, height: H, data: d }; };
const at = (im, x, y) => [...im.data.slice((y * im.width + x) * 4, (y * im.width + x) * 4 + 3)];

test('a stroke becomes a filled capsule in the mask', () => {
  const m = rasterStrokes(100, 50, [{ pts: [[0.2, 0.5], [0.6, 0.5]], r: 0.03 }]);
  assert.equal(m[25 * 100 + 40], 1); assert.equal(m[25 * 100 + 5], 0); assert.equal(m[5 * 100 + 40], 0);
});
test('a red thing on a smooth gradient is gone and the gap matches its surroundings', () => {
  const im = img(120, 90, (x, y) => (Math.hypot(x - 60, y - 45) < 7 ? [230, 20, 20] : [60 + x, 80, 140 - y / 2]));
  removeStrokes(im, [{ pts: [[0.5, 0.5]], r: 9 / 120 }]);
  const [r, g, b] = at(im, 60, 45);
  assert.ok(Math.abs(r - 120) < 18 && Math.abs(g - 80) < 12 && Math.abs(b - 117) < 12, `${r},${g},${b}`);
});
test('texture is rebuilt, not smeared: stripes continue through the hole', () => {
  const stripe = (x, y) => ((x >> 2) % 2 ? [200, 200, 200] : [40, 40, 40]);
  const im = img(96, 64, (x, y) => (Math.hypot(x - 48, y - 32) < 6 ? [255, 0, 0] : stripe(x, y)));
  removeStrokes(im, [{ pts: [[0.5, 0.5]], r: 8 / 96 }]);
  let bad = 0, n = 0;
  for (let y = 27; y <= 37; y++) for (let x = 43; x <= 53; x++) { const v = at(im, x, y)[0]; n++; if (v > 70 && v < 170) bad++; }
  assert.ok(bad / n < 0.25, `blurry ${bad}/${n}`);
  const cols = new Set(); for (let x = 43; x <= 53; x++) cols.add(at(im, x, 32)[0] > 120);
  assert.equal(cols.size, 2, 'both stripe colours in the rebuilt area');
});
test('spots: dust dots on a wall are found, a line is not, faces are skipped', () => {
  const dots = [[30, 30], [80, 50], [150, 100]];
  const im = img(200, 150, (x, y) => (dots.some(([a, b]) => Math.hypot(x - a, y - b) < 2) ? [40, 40, 40] : y === 120 && x > 20 && x < 180 ? [20, 20, 20] : [180, 175, 170]));
  const s = findSpots(im, { sensitivity: 60, skip: [{ x: 0.7, y: 0.6, w: 0.1, h: 0.1 }] });
  assert.equal(s.length, 2, JSON.stringify(s));
  assert.ok(s.every(p => p.y < 0.6), 'line ignored');
});
