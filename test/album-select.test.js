import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sharpness, signature, collapseBursts, groupMoments } from '../public/js/core/album/select.js';
import { boxBlur } from '../public/js/core/retouch.js';
import { makeImg, rng } from './helpers.js';

// 256 px with 32 px checks: like a 480 px thumbnail, where a little blur barely moves the 32x32 signature
const S = 256;
const pattern = seed => { const r = rng(seed); return makeImg(S, S, (x, y) => { const v = ((x >> 5) + (y >> 5)) % 2 ? 220 : 30; const n = r() * 10; return [v + n, v + n, v + n]; }); };
const blurred = img => {
  const out = { ...img, data: Uint8ClampedArray.from(img.data) };
  for (let c = 0; c < 3; c++) {
    const a = new Float32Array(S * S); for (let i = 0; i < a.length; i++) a[i] = out.data[i * 4 + c];
    boxBlur(a, S, S, 3); for (let i = 0; i < a.length; i++) out.data[i * 4 + c] = a[i];
  }
  return out;
};
const other = () => makeImg(S, S, (x, y) => [x, 255 - y, 128]);
const MIN = 60_000;

test('blurred image is less sharp', () => {
  const a = pattern(1);
  assert.ok(sharpness(blurred(a)) < sharpness(a) * 0.5);
});

test('signature is 32x32 grey', () => {
  const s = signature(pattern(1));
  assert.equal(s.length, 1024);
});

test('similar shots 1 s apart collapse to the sharpest', () => {
  const sharp = pattern(1), soft = blurred(pattern(2));
  const items = [
    { id: 'a', time: 0, sharp: sharpness(soft), sig: signature(soft) },
    { id: 'b', time: 1000, sharp: sharpness(sharp), sig: signature(sharp) },
    { id: 'c', time: 2000, sharp: sharpness(soft), sig: signature(soft) },
  ];
  assert.deepEqual(collapseBursts(items).map(i => i.id), ['b']);
});

test('similar shots far apart, or different shots close together, are all kept', () => {
  const s = signature(pattern(1)), o = signature(other());
  assert.equal(collapseBursts([{ id: 'a', time: 0, sharp: 1, sig: s }, { id: 'b', time: 10_000, sharp: 2, sig: s }]).length, 2);
  assert.equal(collapseBursts([{ id: 'a', time: 0, sharp: 1, sig: s }, { id: 'b', time: 1000, sharp: 2, sig: o }]).length, 2);
});

test('moments split on gaps over 20 minutes, input sorted by time', () => {
  const items = [{ id: 'c', time: 40 * MIN }, { id: 'a', time: 0 }, { id: 'b', time: 5 * MIN }, { id: 'd', time: 45 * MIN }];
  assert.deepEqual(groupMoments(items).map(m => m.map(i => i.id)), [['a', 'b'], ['c', 'd']]);
  assert.deepEqual(groupMoments([]), []);
});
