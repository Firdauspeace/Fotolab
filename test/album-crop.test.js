import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smartCrop, faceBoxes } from '../public/js/core/album/crop.js';

const inside = c => c.x >= -1e-9 && c.y >= -1e-9 && c.x + c.w <= 1 + 1e-9 && c.y + c.h <= 1 + 1e-9;
const contains = (c, f) => f.x >= c.x - 1e-9 && f.y >= c.y - 1e-9 && f.x + f.w <= c.x + c.w + 1e-9 && f.y + f.h <= c.y + c.h + 1e-9;
const aspectOf = (c, imgAspect) => (c.w * imgAspect) / c.h;

test('no faces: centred, maximal, right aspect', () => {
  const c = smartCrop(1.5, [], 1);
  assert.ok(Math.abs(aspectOf(c, 1.5) - 1) < 1e-6);
  assert.ok(Math.abs(c.h - 1) < 1e-9 && Math.abs(c.x - (1 - c.w) / 2) < 1e-9);
});

test('face near the left edge stays in the crop and the crop stays in the image', () => {
  const face = { x: 0.02, y: 0.3, w: 0.1, h: 0.15 };
  const c = smartCrop(1.5, [face], 0.66);
  assert.ok(inside(c)); assert.ok(contains(c, face));
  assert.equal(c.x, 0);
});

test('face goes on the upper third when there is room', () => {
  const face = { x: 0.45, y: 0.45, w: 0.1, h: 0.1 };
  const c = smartCrop(0.66, [face], 1.5); // portrait image into wide slot: vertical room
  const fy = (face.y + face.h / 2 - c.y) / c.h;
  assert.ok(Math.abs(fy - 1 / 3) < 0.02, `face at ${fy}`);
});

test('wide group into a portrait slot keeps the largest face', () => {
  const faces = [{ x: 0.05, y: 0.4, w: 0.08, h: 0.12 }, { x: 0.45, y: 0.38, w: 0.14, h: 0.2 }, { x: 0.85, y: 0.4, w: 0.08, h: 0.12 }];
  const c = smartCrop(1.5, faces, 0.66);
  assert.ok(inside(c)); assert.ok(contains(c, faces[1]));
});

test('aspect matches for several slots', () => {
  for (const s of [0.66, 1, 1.5, 3]) for (const ia of [0.66, 1.5]) assert.ok(Math.abs(aspectOf(smartCrop(ia, [], s), ia) - s) < 1e-6);
});

test('faceBoxes turns stored face polygons into boxes', () => {
  assert.deepEqual(faceBoxes([{ oval: [[0.1, 0.2], [0.3, 0.2], [0.3, 0.5], [0.1, 0.5]], exclude: [] }]), [{ x: 0.1, y: 0.2, w: 0.19999999999999998, h: 0.5 - 0.2 }]);
  assert.deepEqual(faceBoxes(null), []);
});

test('adjustedCrop: zoom shrinks around the chosen centre, stays inside, keeps the slot aspect', async () => {
  const { adjustedCrop } = await import('../public/js/core/album/crop.js');
  const c = adjustedCrop(1.5, 1, { cx: 0.5, cy: 0.5, z: 2 });
  assert.ok(Math.abs(c.w - 1 / 3) < 1e-9 && Math.abs(c.h - 0.5) < 1e-9, JSON.stringify(c));
  assert.ok(Math.abs((c.w * 1.5) / c.h - 1) < 1e-9);
  const e = adjustedCrop(1.5, 1, { cx: 0.99, cy: 0.01, z: 1 });
  assert.ok(Math.abs(e.x + e.w - 1) < 1e-9 && e.y === 0, JSON.stringify(e));
});

test('adjustedCrop: a broken centre (NaN / null, e.g. from an old save) falls back to the middle', async () => {
  const { adjustedCrop } = await import('../public/js/core/album/crop.js');
  for (const bad of [NaN, null, undefined]) {
    const c = adjustedCrop(1.5, 1, { cx: bad, cy: bad, z: bad });
    assert.ok([c.x, c.y, c.w, c.h].every(Number.isFinite), JSON.stringify(c));
    assert.ok(Math.abs(c.x + c.w / 2 - 0.5) < 1e-9);
  }
});
