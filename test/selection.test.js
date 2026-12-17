import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quickSelection, selectionBox } from '../public/js/core/selection.js';
import { maskAlpha } from '../public/js/core/mask.js';

function image(width, height, pixel) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    data.set(pixel(x, y), (y * width + x) * 4);
  }
  return { width, height, data };
}

test('object drag is normalized and clamped in either direction', () => {
  const a = { x: 1.2, y: 0.75 }, b = { x: 0.25, y: -0.1 };
  const box = { x: 0.25, y: 0, w: 0.75, h: 0.75 };
  assert.deepEqual(selectionBox(a, b), box);
  assert.deepEqual(selectionBox(b, a), box);
  assert.deepEqual(selectionBox(b, b), { x: 0.25, y: 0, w: 0, h: 0 });
});

test('quick selection follows an edge and stays near the stroke', () => {
  const img = image(24, 20, x => x < 10 ? [170, 35, 35, 255] : [30, 175, 175, 255]);
  const alpha = quickSelection(img, [{ x: 8 / 24, y: 0.5 }], 3);
  const at = (x, y) => alpha[y * img.width + x];
  assert.equal(at(9, 10), 1);
  assert.equal(at(10, 10), 0);
  assert.equal(at(8, 0), 0);
});

test('a sparse drag is interpolated, avoids transparent pixels and clamps at the image edge', () => {
  const img = image(24, 10, (x, y) => [70, 80, 90, y === 3 ? 0 : 255]);
  const alpha = quickSelection(img, [{ x: -1, y: 0.4 }, { x: 1.5, y: 0.4 }], 1);
  assert.ok(alpha.slice(4 * 24, 5 * 24).every(v => v === 1));
  assert.ok(alpha.slice(3 * 24, 4 * 24).every(v => v === 0));
  assert.ok(quickSelection(img, [], 2).every(v => v === 0));
});

test('object and quick selection pictures compose with existing mask parts in stroke order', () => {
  const img = image(3, 1, () => [0, 0, 0, 255]);
  const parts = [
    { type: 'selectObject', mode: 'add' },
    { type: 'quickSelection', mode: 'subtract' },
    { type: 'brush', mode: 'add' },
    { type: 'quickSelection', mode: 'add' },
  ];
  const pics = [[1, 1, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]].map(a => Float32Array.from(a));
  assert.deepEqual([...maskAlpha({ parts }, img, pics)], [1, 0, 1]);
  pics[3][1] = 0.5;
  assert.deepEqual([...maskAlpha({ parts }, img, pics)], [1, 0.5, 1]);
});
