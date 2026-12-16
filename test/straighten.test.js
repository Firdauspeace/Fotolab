import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoStraighten } from '../public/js/core/straighten.js';

// a wall with horizontal lines and a door frame, leaning by `deg` (clockwise on screen when positive)
function leaning(deg, W = 400, H = 300) {
  const d = new Uint8ClampedArray(W * H * 4), r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = x - W / 2, Y = y - H / 2, u = X * c + Y * s, v = -X * s + Y * c; // un-rotate the sample point
    const dist = Math.min(Math.abs(((v % 40) + 40) % 40 - 20), Math.abs(u - 60)); // soft edges, like a real photo
    const k = Math.round(200 - 160 * Math.min(1, Math.max(0, 2.5 - dist))); d.set([k, k, k, 255], (y * W + x) * 4);
  }
  return { width: W, height: H, data: d };
}
test('a photo leaning 3° clockwise is turned back 3°', () => {
  assert.ok(Math.abs(autoStraighten(leaning(3)) + 3) <= 0.3, String(autoStraighten(leaning(3))));
});
test('leaning the other way, and a small lean', () => {
  assert.ok(Math.abs(autoStraighten(leaning(-5.5)) - 5.5) <= 0.3);
  assert.ok(Math.abs(autoStraighten(leaning(1.2)) + 1.2) <= 0.3);
});
test('already straight, or nothing straight: 0', () => {
  assert.equal(autoStraighten(leaning(0)), 0);
  const W = 200, H = 150, d = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) { const k = 128 + Math.round(60 * Math.sin(i * 12.9898) * Math.cos(i * 0.31)); d.set([k, k, k, 255], i * 4); }
  assert.equal(autoStraighten({ width: W, height: H, data: d }), 0);
});
