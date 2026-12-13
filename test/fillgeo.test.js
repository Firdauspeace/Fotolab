import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maskBounds, cropBox, featherMask, compositePatch } from '../public/js/core/fillgeo.js';
import { makeImg, px } from './helpers.js';

const circleMask = (w, h, cx, cy, r) => {
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) m[y * w + x] = 1;
  return m;
};

test('maskBounds finds the box, null when empty', () => {
  assert.deepEqual(maskBounds(circleMask(100, 80, 50, 40, 10), 100, 80), { x: 40, y: 30, w: 21, h: 21 });
  assert.equal(maskBounds(new Uint8Array(100), 10, 10), null);
});

test('cropBox at the image edge stays inside and contains the mask', () => {
  const b = { x: 180, y: 140, w: 20, h: 20 };
  const c = cropBox(b, 200, 160);
  assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= 200 && c.y + c.h <= 160, JSON.stringify(c));
  assert.ok(c.x <= b.x && c.y <= b.y && c.x + c.w >= b.x + b.w && c.y + c.h >= b.y + b.h);
  assert.equal(c.scale, 1);
});

test('cropBox scales big crops down to maxSide', () => {
  const c = cropBox({ x: 1000, y: 1000, w: 2000, h: 1500 }, 6000, 4000, 0.35, 1024);
  assert.ok(Math.abs(Math.max(c.w, c.h) * c.scale - 1024) < 1);
});

test('feather keeps the painted area solid and fades outside', () => {
  const m = circleMask(100, 100, 50, 50, 20);
  const f = featherMask(m, 100, 100, 4);
  assert.ok(f[50 * 100 + 50] >= 0.98);
  assert.ok(f[50 * 100 + 72] > 0 && f[50 * 100 + 72] < 0.98);
  assert.equal(f[0], 0);
});

test('composite only changes pixels where feather > 0', () => {
  const img = makeImg(100, 100, [10, 20, 30]);
  const before = Uint8ClampedArray.from(img.data);
  const f = featherMask(circleMask(100, 100, 50, 50, 15), 100, 100, 3);
  const box = { x: 20, y: 20, w: 60, h: 60 };
  compositePatch(img, makeImg(60, 60, [255, 0, 0]), box, f);
  assert.deepEqual(px(img, 50, 50), [255, 0, 0, 255]);
  for (let i = 0; i < f.length; i++) if (f[i] === 0) for (let c = 0; c < 4; c++) assert.equal(img.data[i * 4 + c], before[i * 4 + c]);
});
