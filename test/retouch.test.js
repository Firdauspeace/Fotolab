import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skinMask, smoothSkin, faceRadius } from '../public/js/core/retouch.js';
import { makeImg, rng } from './helpers.js';

const SKIN = [224, 172, 140];
const square = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const face = { oval: square(50, 40, 150, 160), exclude: [square(70, 70, 90, 85)] };
const noisySkin = (seed = 3) => { const r = rng(seed); return makeImg(200, 200, () => SKIN.map(v => v + (r() - 0.5) * 40)); };
const std = (img, mask, inside) => {
  const v = [];
  for (let i = 0; i < img.width * img.height; i++) if ((mask[i] > 0.9) === inside && (inside || mask[i] === 0)) v.push(img.data[i * 4]);
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
};

test('no faces gives an all-zero mask', () => {
  const m = skinMask(noisySkin(), []);
  assert.equal(m.length, 200 * 200);
  assert.ok(m.every(v => v === 0));
});

test('mask covers face skin and skips eyes and far areas', () => {
  const m = skinMask(makeImg(200, 200, SKIN), [face]);
  assert.ok(m[100 * 200 + 100] > 0.8, 'centre');
  assert.ok(m[77 * 200 + 80] < 0.1, 'excluded eye');
  assert.equal(m[5 * 200 + 5], 0, 'far corner');
});

test('non-skin colours are not masked', () => {
  const m = skinMask(makeImg(200, 200, [40, 90, 200]), [face]);
  assert.ok(m[100 * 200 + 100] < 0.1);
});

test('smoothing reduces noise inside mask and leaves outside identical', () => {
  const img = noisySkin();
  const before = Uint8ClampedArray.from(img.data);
  const mask = skinMask(img, [face]);
  const sdBefore = std(img, mask, true);
  smoothSkin(img, mask, { smooth: 100, detail: 0, radius: faceRadius([face]) * 2 });
  assert.ok(std(img, mask, true) < sdBefore * 0.6, `${std(img, mask, true)} vs ${sdBefore}`);
  for (let i = 0; i < mask.length; i++) if (mask[i] === 0) for (let c = 0; c < 4; c++) assert.equal(img.data[i * 4 + c], before[i * 4 + c]);
});

test('detail keeps more texture than no detail', () => {
  const a = noisySkin(), b = noisySkin();
  const mask = skinMask(a, [face]);
  smoothSkin(a, mask, { smooth: 100, detail: 0, radius: 6 });
  smoothSkin(b, mask, { smooth: 100, detail: 100, radius: 6 });
  assert.ok(std(b, mask, true) > std(a, mask, true));
});

test('faceRadius is 3% of median face width, min 2', () => {
  assert.equal(faceRadius([face]), 3);
  assert.equal(faceRadius([{ oval: square(0, 0, 10, 10), exclude: [] }]), 2);
});
