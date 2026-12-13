import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCube, identityLut, buildLut, applyLut } from '../public/js/core/lut.js';
import { makeImg, rng, px } from './helpers.js';

const INVERT_CUBE = `TITLE "invert"
# comment
LUT_3D_SIZE 2
1 1 1
0 1 1
1 0 1
0 0 1
1 1 0
0 1 0
1 0 0
0 0 0
`;

test('identity LUT leaves image unchanged', () => {
  const r = rng(7);
  const img = makeImg(8, 8, () => [r() * 255, r() * 255, r() * 255]);
  const before = Array.from(img.data);
  applyLut(img, identityLut(33));
  img.data.forEach((v, i) => assert.ok(Math.abs(v - before[i]) <= 1, `idx ${i}: ${v} vs ${before[i]}`));
});

test('parseCube invert maps colours to their inverse', () => {
  const lut = parseCube(INVERT_CUBE);
  assert.equal(lut.size, 2);
  const img = makeImg(1, 1, [255, 0, 128]);
  applyLut(img, lut);
  const [r, g, b, a] = px(img, 0, 0);
  assert.equal(r, 0); assert.equal(g, 255); assert.ok(Math.abs(b - 127) <= 1); assert.equal(a, 255);
});

test('amount blends with original', () => {
  const img = makeImg(1, 1, [255, 255, 255]);
  applyLut(img, parseCube(INVERT_CUBE), 0.5);
  assert.ok(Math.abs(px(img, 0, 0)[0] - 128) <= 1);
});

test('buildLut applies a function', () => {
  const lut = buildLut((r, g, b) => [g, r, b], 5);
  const img = makeImg(1, 1, [200, 50, 10]);
  applyLut(img, lut);
  assert.deepEqual(px(img, 0, 0).slice(0, 3), [50, 200, 10]);
});

test('rejects 1D LUT and wrong row count', () => {
  assert.throws(() => parseCube('LUT_1D_SIZE 16\n0 0 0\n'), /tak sah/);
  assert.throws(() => parseCube('LUT_3D_SIZE 2\n0 0 0\n'), /tak sah/);
  assert.throws(() => parseCube('hello'), /tak sah/);
});
