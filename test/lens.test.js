import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lensCorrect, fillScale, lensK, hasLens, orientedAspect } from '../public/js/core/lens.js';
import { makeImg } from './helpers.js';

const at = (img, x, y) => [...img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 3)];

test('zero settings change nothing', () => {
  const img = makeImg(40, 30, (x, y) => [x * 6, y * 8, 100]);
  assert.deepEqual(lensCorrect(img, {}).data, img.data);
  assert.ok(!hasLens({ distortion: 0, vignette: 0 })); assert.ok(hasLens({ vignette: 10 }));
});

test('vignette lightens the corners, not the centre', () => {
  const img = makeImg(41, 41, [100, 100, 100]);
  const out = lensCorrect(img, { vignette: 100 });
  assert.deepEqual(at(out, 20, 20), [100, 100, 100]);
  assert.ok(at(out, 0, 0)[0] > 125, `${at(out, 0, 0)}`);
  assert.ok(at(lensCorrect(img, { vignette: -100 }), 0, 0)[0] < 80);
});

test('distortion: centre stays, corners still filled, barrel fix pulls edges in', () => {
  // a grid of vertical lines; barrel correction zooms in a little to keep the corners filled
  const img = makeImg(81, 61, x => (x % 10 === 0 ? [0, 0, 0] : [255, 255, 255]));
  const out = lensCorrect(img, { distortion: 100 });
  assert.deepEqual(at(out, 40, 30), at(img, 40, 30));
  for (const [x, y] of [[0, 0], [80, 0], [0, 60], [80, 60]]) assert.notEqual(out.data[(y * 81 + x) * 4 + 3], 0);
  assert.ok(fillScale(lensK(100)) < 1 && fillScale(lensK(-50)) === 1);
  const s = fillScale(lensK(100)); assert.ok(Math.abs(s * (1 + lensK(100) * s * s) - 1) < 1e-9);
});

test('orientedAspect swaps for 90 and 270', () => {
  assert.equal(orientedAspect(1.5, 90), 1 / 1.5);
  assert.equal(orientedAspect(1.5, 180), 1.5);
  assert.equal(orientedAspect(1.5, undefined), 1.5);
});
