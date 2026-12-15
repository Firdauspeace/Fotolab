import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupPhotos, SORTS } from '../public/js/core/groups.js';

const T = (h, m, d = 12) => Date.UTC(2026, 11, d, h, m);
const list = [
  { id: 'a', added: 1, time: T(14, 0), meta: { make: 'NIKON CORPORATION', model: 'NIKON Z 6_2' }, source: { folder: 'Akad' } },
  { id: 'b', added: 2, time: T(14, 10), meta: { make: 'Canon', model: 'Canon EOS R6' }, source: { folder: 'Akad' } },
  { id: 'c', added: 3, time: T(15, 0), meta: { make: 'NIKON CORPORATION', model: 'NIKON Z 6_2' }, source: { folder: 'Sanding' } },
  { id: 'd', added: 4, time: T(10, 0, 13), meta: null, source: null },
  { id: 'e', added: 5, time: null, lastModified: null },
];

test('sort modes are listed with Malay labels', () => {
  assert.deepEqual(SORTS.map(s => s[0]), ['import', 'time', 'folder', 'camera', 'scene']);
});

test('import order: one group without a header', () => {
  const g = groupPhotos(list, 'import');
  assert.equal(g.length, 1);
  assert.equal(g[0].label, null);
  assert.deepEqual(g[0].ids, ['a', 'b', 'c', 'd', 'e']);
});

test('by time: one group per day, in order, undated last', () => {
  const g = groupPhotos(list, 'time');
  assert.deepEqual(g.map(x => x.ids), [['a', 'b', 'c'], ['d'], ['e']]);
  assert.equal(g[0].label, 'Sabtu, 12 Dis 2026');
  assert.equal(g[2].label, 'Tanpa maklumat');
});

test('by folder and by camera', () => {
  assert.deepEqual(groupPhotos(list, 'folder').map(x => [x.label, x.ids]), [['Akad', ['a', 'b']], ['Sanding', ['c']], ['Tanpa maklumat', ['d', 'e']]]);
  assert.deepEqual(groupPhotos(list, 'camera').map(x => [x.label, x.ids]), [['Canon EOS R6', ['b']], ['Nikon Z 6_2', ['a', 'c']], ['Tanpa maklumat', ['d', 'e']]]);
});

test('by scene: a gap over 20 minutes starts a new scene', () => {
  const g = groupPhotos(list, 'scene');
  assert.deepEqual(g.map(x => x.ids), [['a', 'b'], ['c'], ['d'], ['e']]);
  assert.equal(g[0].label, 'Babak 1 · 14:00–14:10');
  assert.equal(g[1].label, 'Babak 2 · 15:00');
  assert.equal(g[3].label, 'Tanpa maklumat');
});

test('empty list gives no groups', () => {
  assert.deepEqual(groupPhotos([], 'camera'), []);
});

test('search by name or by date taken', async () => {
  const { matchesSearch } = await import('../public/js/core/groups.js');
  const p = { name: 'IMG_0420.CR3', time: Date.UTC(2026, 11, 12, 14, 5) };
  for (const q of ['', 'img_04', 'cr3', '12 dis', '2026-12-12', '12/12/2026', 'sabtu', 'dis 2026 img']) assert.ok(matchesSearch(p, q), q);
  for (const q of ['IMG_05', '13 dis', 'ahad']) assert.ok(!matchesSearch(p, q), q);
  assert.ok(matchesSearch({ name: 'a.jpg', time: null }, 'a.jpg'));
  assert.ok(!matchesSearch({ name: 'a.jpg', time: null }, '2026'));
});
