import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cullLabels, suggest, LABELS } from '../public/js/core/cull.js';
import { burstGroups } from '../public/js/core/album/select.js';

const sig = v => new Uint8Array(1024).fill(v);
const P = (id, o = {}) => ({ id, time: null, sharp: 100, faceSharp: null, faceArea: 0, blink: null, sig: null, ...o });
const labels = items => Object.fromEntries([...cullLabels(items)].map(([k, v]) => [k, v]));

test('uniform set flags nothing', () => {
  assert.deepEqual(labels([P('a'), P('b'), P('c')]), { a: [], b: [], c: [] });
});

test('one photo flags nothing', () => {
  assert.deepEqual(labels([P('a', { sharp: 1 })]), { a: [] });
});

test('photo at 20% of median is kabur, 50% is not', () => {
  const l = labels([P('a'), P('b'), P('c'), P('d', { sharp: 20 }), P('e', { sharp: 50 })]);
  assert.deepEqual(l.d, ['kabur']); assert.deepEqual(l.e, []);
});

test('face sharpness compared with face medians', () => {
  // faces are judged on the face only: a soft background does not make a sharp face kabur
  const f = (id, faceSharp, sharp = 100) => P(id, { faceSharp, faceArea: 0.05, sharp });
  const l = labels([f('a', 400, 10), f('b', 400), f('c', 400), f('d', 60), P('e'), P('f')]);
  assert.deepEqual(l.a, []); assert.deepEqual(l.d, ['kabur']); assert.deepEqual(l.e, []);
});

test('both eyes > 0.5 on a big face is mata, one eye or tiny face is not', () => {
  const l = labels([
    P('a', { faceArea: 0.05, faceSharp: 100, blink: [0.8, 0.7] }),
    P('b', { faceArea: 0.05, faceSharp: 100, blink: [0.8, 0.1] }),
    P('c', { faceArea: 0.005, blink: [0.9, 0.9] }),
  ]);
  assert.deepEqual(l.a, ['mata']); assert.deepEqual(l.b, []); assert.deepEqual(l.c, []);
});

test('burst: all but sharpest are berulang; null time never', () => {
  const l = labels([
    P('a', { time: 0, sig: sig(100), sharp: 90 }), P('b', { time: 1000, sig: sig(101), sharp: 100 }),
    P('c', { time: 2000, sig: sig(102), sharp: 95 }), P('d', { time: null, sig: null }), P('e', { time: null, sig: null }),
  ]);
  assert.deepEqual(l.a, ['berulang']); assert.deepEqual(l.b, []); assert.deepEqual(l.c, ['berulang']);
  assert.deepEqual(l.d, []); assert.deepEqual(l.e, []);
});

test('burstGroups splits on time and on a different picture', () => {
  const g = burstGroups([
    { id: 'a', time: 0, sig: sig(100) }, { id: 'b', time: 500, sig: sig(200) },
    { id: 'c', time: 9000, sig: sig(200) },
  ]);
  assert.deepEqual(g.map(x => x.map(i => i.id)), [['a'], ['b'], ['c']]);
});

test('suggest: any label -> reject', () => {
  assert.equal(suggest([]), 'keep'); assert.equal(suggest(['kabur']), 'reject');
  assert.equal(LABELS.mata, 'Mata tutup');
});

test('compareSet: the burst of the current photo, else it and the next ones', async () => {
  const { compareSet } = await import('../public/js/core/cull.js');
  const sig = [10, 10, 10, 10];
  const items = [
    { id: 'a', time: 1000, sig, sharp: 5 }, { id: 'b', time: 2000, sig, sharp: 9 }, { id: 'c', time: 2500, sig, sharp: 7 },
    { id: 'd', time: 60_000, sig, sharp: 4 }, { id: 'e', time: 120_000, sig, sharp: 4 },
  ];
  const list = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(compareSet('b', items, list), ['a', 'b', 'c']);
  assert.deepEqual(compareSet('d', items, list), ['d', 'e']);
  assert.deepEqual(compareSet('e', items, list), ['d', 'e'], 'last photo: with the one before');
  assert.deepEqual(compareSet('a', items, list, 2), ['a', 'b']);
  assert.deepEqual(compareSet('x', items, ['x']), ['x']);
});

test('suggest never rejects a protected photo', async () => {
  const { suggest } = await import('../public/js/core/cull.js');
  assert.equal(suggest(['kabur'], true), 'keep');
  assert.equal(suggest(['kabur']), 'reject');
});

test('bestPicks: no blur / closed eyes / repeats, best share, stars and protected always in', async () => {
  const { bestPicks } = await import('../public/js/core/cull.js');
  const items = [
    { id: 'a', sharp: 10 }, { id: 'b', sharp: 9, faceSharp: 9, faceArea: 0.05 }, { id: 'c', sharp: 2 },
    { id: 'd', sharp: 8 }, { id: 'e', sharp: 1, rating: 4 }, { id: 'f', sharp: 1, protect: true }, { id: 'g', sharp: 7 },
  ];
  const labels = new Map([['c', ['kabur']], ['d', ['berulang']], ['g', ['mata']]]);
  assert.deepEqual([...bestPicks(items, labels, 1)].sort(), ['a', 'b', 'e', 'f']);
  const half = bestPicks(items, labels, 0.25);
  assert.ok(half.has('b') && half.has('e') && half.has('f') && !half.has('c'));
  assert.equal(half.size, 3, 'one best + the two that must stay');
});
