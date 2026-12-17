import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rasterStrokes } from '../public/js/core/inpaint.js';
import { refineMatte, removeSpecks } from '../public/js/core/matte.js';
import { hasRetouch, personSettings, skinFinish, skinMask, skinScore } from '../public/js/core/retouch.js';
import { makeImg } from './helpers.js';

test('Remove lasso closes the polygon, respects concavity and scales at export', () => {
  const pts = [[0, 0], [1, 0], [1, 0.25], [0.5, 0.25], [0.5, 1], [0, 1]];
  for (const w of [16, 64]) {
    const mask = rasterStrokes(w, 12, [{ pts, lasso: true, r: 0 }]);
    assert.equal(mask.reduce((a, b) => a + b), w * 7.5);
    assert.equal(mask[11 * w + w - 1], 0);
  }
});

test('matte cleanup keeps separate subjects and does not join across row boundaries', () => {
  const alpha = Float32Array.from([
    1, 1, 0, 0, 0, 1,
    1, 1, 0, 0, 0, 0,
    0, 0, 0, 1, 1, 1,
    0, 0, 0, 1, 1, 1,
  ]);
  removeSpecks(alpha, 6);
  assert.equal(alpha[5], 0);
  assert.equal(alpha[0], 1);
  assert.equal(alpha[15], 1);
});

test('matte keeps contrast along a sharp edge and smooths noise in flat areas', () => {
  const img = makeImg(40, 20, x => x < 20 ? [20, 20, 20] : [240, 240, 240]);
  const alpha = Float32Array.from({ length: 800 }, (_, i) => i % 40 < 20 ? 1 : 0);
  alpha[205] = 0;
  const out = refineMatte(img, alpha);
  assert.ok(out[205] > 0.9);
  assert.ok(out[219] > 0.95 && out[220] < 0.05);
  assert.equal(alpha[205], 0);
});

test('each detail band works independently with zero smoothing and honours per-face overrides', () => {
  for (const key of ['fine', 'medium', 'large']) {
    const r = { people: [{ [key]: -80 }, { on: false }] };
    assert.equal(hasRetouch(r), true);
    assert.equal(personSettings(r, 1), null);
    const img = makeImg(40, 40, (x, y) => x === y ? [120, 80, 60] : [200, 150, 120]);
    skinFinish(img, new Float32Array(1600).fill(1), personSettings(r, 0), 6);
    assert.ok(img.data[4 * 820] > 120);
  }
});

test('skin range and body confidence gate warmth, cooling reverses the tint', () => {
  assert.ok(skinScore(145, 140, 135, 100) > skinScore(145, 140, 135, 0));
  const img = makeImg(40, 40, () => [200, 150, 120]);
  const faces = [{ oval: [[12, 2], [18, 2], [18, 10], [12, 10]], exclude: [] }];
  const body = { w: 2, h: 2, data: [0, 0, 0, 1] };
  const mask = skinMask(img, faces, { body: 100 }, body, faces, [0]);
  skinFinish(img, mask, { warm: 100 }, 4);
  assert.equal(img.data[4 * 1230], 218);
  assert.equal(img.data[4 * 1210], 200);
  skinFinish(img, mask, { cool: 100 }, 4);
  assert.equal(img.data[4 * 1230], 200);
});
