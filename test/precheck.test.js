import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toneStats, faceCut, checkFlags, FLAG_TEXT } from '../public/js/core/precheck.js';

const img = (n, f) => { const d = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) { const [r, g, b] = f(i); d.set([r, g, b, 255], i * 4); } return { width: n, height: 1, data: d }; };
const face = (x0, y0, x1, y1) => ({ oval: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });

test('toneStats: median brightness and burnt share', () => {
  const s = toneStats(img(100, i => (i < 10 ? [255, 255, 255] : [40, 40, 40])));
  assert.ok(Math.abs(s.median - 40 / 255) < 0.01);
  assert.ok(Math.abs(s.burnt - 0.1) < 0.001);
});

test('faceCut: a face only partly inside the crop', () => {
  assert.equal(faceCut([face(0.4, 0.1, 0.6, 0.4)], null), false);
  assert.equal(faceCut([face(0.4, 0.1, 0.6, 0.4)], { x: 0, y: 0, w: 1, h: 0.5 }), false, 'fully inside');
  assert.equal(faceCut([face(0.4, 0.1, 0.6, 0.4)], { x: 0, y: 0.25, w: 1, h: 0.75 }), true, 'forehead cut');
  assert.equal(faceCut([face(0.05, 0.1, 0.15, 0.3)], { x: 0.5, y: 0, w: 0.5, h: 1 }), false, 'face left out entirely is not a cut');
  assert.equal(faceCut([], { x: 0, y: 0, w: 0.5, h: 1 }), false);
});

test('checkFlags lists every problem in order', () => {
  assert.deepEqual(checkFlags({ stats: { median: 0.5, burnt: 0 }, edited: true }), []);
  assert.deepEqual(checkFlags({ stats: { median: 0.1, burnt: 0.05 }, edited: false, faceCut: true, upscale: true }), ['gelap', 'terbakar', 'muka', 'belum', 'kecil']);
  assert.equal(FLAG_TEXT.terbakar, 'Highlight terbakar');
  assert.deepEqual(checkFlags({ stats: { median: 0.5, burnt: 0.05 }, base: { burnt: 0.045 }, edited: true }), [], 'already burnt in camera');
  assert.deepEqual(checkFlags({ stats: { median: 0.5, burnt: 0.08 }, base: { burnt: 0.01 }, edited: true }), ['terbakar']);
});
