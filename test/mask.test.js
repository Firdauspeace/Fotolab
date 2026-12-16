import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partAlpha, maskAlpha, applyMask } from '../public/js/core/mask.js';
import { healSpots, findSource } from '../public/js/core/heal.js';
import { lensBlur } from '../public/js/core/lensblur.js';
import { makeImg } from './helpers.js';

const img = makeImg(100, 50, x => (x < 50 ? [200, 30, 30] : [30, 30, 200]));
const A = (a, x, y) => a[y * 100 + x];

test('linear and radial parts', () => {
  const lin = partAlpha({ type: 'linear', x0: 0, y0: 0.5, x1: 1, y1: 0.5 }, img);
  assert.ok(A(lin, 0, 25) > 0.99 && A(lin, 99, 25) < 0.01 && A(lin, 50, 25) > 0.4 && A(lin, 50, 25) < 0.6);
  const rad = partAlpha({ type: 'radial', cx: 0.5, cy: 0.5, rx: 0.2, ry: 0.4, feather: 0.3 }, img);
  assert.ok(A(rad, 50, 25) > 0.99 && A(rad, 5, 5) === 0);
});

test('colour range picks the red half, luminance range the bright parts', () => {
  const c = partAlpha({ type: 'color', r: 200, g: 30, b: 30, range: 40 }, img);
  assert.ok(A(c, 10, 10) > 0.9 && A(c, 90, 10) < 0.05);
  const grad = makeImg(100, 1, x => [x * 2.55, x * 2.55, x * 2.55]);
  const l = partAlpha({ type: 'luminance', min: 60, max: 100, soft: 5 }, grad);
  assert.ok(l[90] > 0.99 && l[20] === 0);
});

test('add, subtract, intersect, invert and the picture parts', () => {
  const pic = new Float32Array(5000).fill(0); for (let y = 0; y < 50; y++) for (let x = 0; x < 20; x++) pic[y * 100 + x] = 1;
  const left = { type: 'linear', x0: 0, y0: 0.5, x1: 0.6, y1: 0.5 };
  const add = maskAlpha({ parts: [{ type: 'brush' }, { type: 'radial', cx: 0.9, cy: 0.5, rx: 0.05, ry: 0.1, feather: 0.1, mode: 'add' }] }, img, [pic]);
  assert.ok(A(add, 5, 5) === 1 && A(add, 90, 25) > 0.9 && A(add, 60, 25) === 0);
  const sub = maskAlpha({ parts: [left, { type: 'brush', mode: 'subtract' }] }, img, [null, pic]);
  assert.equal(A(sub, 5, 5), 0); assert.ok(A(sub, 30, 25) > 0.3);
  const inter = maskAlpha({ parts: [left, { type: 'color', r: 200, g: 30, b: 30, range: 40, mode: 'intersect' }] }, img);
  assert.ok(A(inter, 5, 25) > 0.9 && A(inter, 55, 25) < 0.01);
  const inv = maskAlpha({ parts: [{ type: 'brush' }], invert: true }, img, [pic]);
  assert.equal(A(inv, 5, 5), 0); assert.equal(A(inv, 50, 5), 1);
});

test('applyMask edits only through the mask', () => {
  const g = makeImg(20, 1, [100, 100, 100]), a = new Float32Array(20); a.fill(1, 0, 10);
  applyMask(g, a, { exposure: 1 });
  assert.ok(g.data[0] > 120); assert.equal(g.data[15 * 4], 100);
});

test('heal fills a dark dot from its surroundings; lens blur softens only the background', () => {
  const skin = makeImg(80, 80, (x, y) => ((x - 40) ** 2 + (y - 40) ** 2 < 9 ? [60, 30, 30] : [200, 160, 140]));
  const spot = { x: 0.5, y: 0.5, r: 0.06 }; Object.assign(spot, findSource(skin, spot));
  assert.ok(Math.hypot(spot.sx - 0.5, spot.sy - 0.5) > 0.1, 'source is somewhere else');
  healSpots(skin, [spot]);
  const q = (40 * 80 + 40) * 4; assert.ok(skin.data[q] > 180, `${skin.data.slice(q, q + 3)}`);
  const stripes = makeImg(60, 30, x => (x % 4 < 2 ? [0, 0, 0] : [255, 255, 255])), subj = new Float32Array(1800); for (let y = 0; y < 30; y++) for (let x = 0; x < 20; x++) subj[y * 60 + x] = 1;
  lensBlur(stripes, subj, 100);
  const p = (x, y) => stripes.data[(y * 60 + x) * 4];
  assert.ok(p(2, 15) > 240 || p(0, 15) < 15, 'subject stays sharp');
  assert.ok(Math.abs(p(50, 15) - 128) < 50, 'background blurred');
});

test('sky: the blue top that touches the upper edge, not a blue shirt below a building', async () => {
  const { skyAlpha } = await import('../public/js/core/mask.js');
  const scene = makeImg(60, 60, (x, y) => (y < 25 ? [110, 160, 230] : y < 40 ? [90, 70, 60] : x > 20 && x < 40 ? [60, 90, 220] : [90, 70, 60]));
  const a = skyAlpha(scene);
  assert.equal(a[10 * 60 + 30], 1); assert.equal(a[30 * 60 + 30], 0); assert.equal(a[50 * 60 + 30], 0, 'blue shirt is not sky');
});

test('objects: a box around a red ball keeps the ball, a click grows over the ball only', async () => {
  const { refineBox, regionGrow } = await import('../public/js/core/mask.js');
  const scene = makeImg(80, 60, (x, y) => ((x - 40) ** 2 + (y - 30) ** 2 < 144 ? [210, 40, 40] : x < 20 ? [40, 120, 40] : [200, 200, 190]));
  const a = refineBox(scene, { x: 0.3, y: 0.2, w: 0.4, h: 0.6 });
  assert.equal(a[30 * 80 + 40], 1, 'centre of the ball');
  assert.equal(a[30 * 80 + 30], 1, 'edge of the ball');
  assert.equal(a[12 * 80 + 26], 0, 'background in the box');
  assert.equal(a[30 * 80 + 5], 0, 'outside the box');
  const g = regionGrow(scene, 0.5, 0.5, 20);
  assert.equal(g[30 * 80 + 45], 1); assert.equal(g[5 * 80 + 60], 0); assert.equal(g[30 * 80 + 5], 0);
});
