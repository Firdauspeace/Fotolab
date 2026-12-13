import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderPixels, defaultRecipe } from '../public/js/core/render.js';
import { buildLut } from '../public/js/core/lut.js';
import { makeImg, rng, px } from './helpers.js';

const SKIN = [224, 172, 140];
const noisy = () => { const r = rng(5); return makeImg(200, 200, () => SKIN.map(v => v + (r() - 0.5) * 40)); };
const sq = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

test('default recipe leaves pixels identical', () => {
  const img = noisy(), before = Uint8ClampedArray.from(img.data);
  renderPixels(img, defaultRecipe(), {});
  assert.deepEqual(img.data, before);
});

test('LUT is applied with amount', () => {
  const img = makeImg(2, 2, [255, 255, 255]);
  renderPixels(img, { ...defaultRecipe(), presetId: 'inv', amount: 1 }, { lut: buildLut((r, g, b) => [1 - r, 1 - g, 1 - b], 9) });
  assert.deepEqual(px(img, 1, 1).slice(0, 3), [0, 0, 0]);
});

test('normalised faces are scaled to this image size', () => {
  const img = noisy(), before = Uint8ClampedArray.from(img.data);
  const faces = [{ oval: sq(0.25, 0.2, 0.75, 0.6), exclude: [] }];
  renderPixels(img, { ...defaultRecipe(), retouch: { smooth: 100, detail: 0 }, faces }, {});
  let changedInside = 0, changedOutside = 0;
  for (let y = 0; y < 200; y++) for (let x = 0; x < 200; x++) {
    const i = (y * 200 + x) * 4, changed = img.data[i] !== before[i];
    if (x > 60 && x < 140 && y > 50 && y < 110) changedInside += changed; else if (y < 20 || x < 20 || x > 180) changedOutside += changed;
  }
  assert.ok(changedInside > 1000, `inside ${changedInside}`);
  assert.equal(changedOutside, 0);
});

test('fills are pasted inside their box and mask only', () => {
  const img = makeImg(100, 100, [10, 10, 10]);
  const patch = makeImg(40, 40, [0, 255, 0]);
  const mask = new Uint8Array(40 * 40);
  for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) mask[y * 40 + x] = 255;
  renderPixels(img, defaultRecipe(), { fills: [{ box: { x: 30, y: 30, w: 40, h: 40 }, patch, mask }] });
  assert.deepEqual(px(img, 50, 50).slice(0, 3), [0, 255, 0]);
  assert.deepEqual(px(img, 32, 32).slice(0, 3), [10, 10, 10]);
  assert.deepEqual(px(img, 5, 5).slice(0, 3), [10, 10, 10]);
});
