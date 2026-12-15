import { test } from 'node:test';
import assert from 'node:assert/strict';
import { duplicateSpread, removeSpread, moveSpread, addBlankSpread, usedPhotos, pickBest, perSpread, mergeLocked, respace, lookTheme } from '../public/js/core/album/spreads.js';
import { TEMPLATE_LIBRARY } from '../public/js/core/album/templates.js';
import { templateDesign } from '../public/js/core/album/design.js';

const design = ids => ({ style: 'free', bg: '#fff', items: ids.map((p, i) => ({ kind: 'photo', uid: 'u' + i + p, photo: p, x: 0.1 * i, y: 0, w: 0.1, h: 0.1 })) });
const album = () => ({ spreads: [{ pages: [{ tpl: '2v', photos: ['a', 'b'] }, { tpl: '1', photos: ['c'] }] }, { pages: [], design: design(['d', 'e']) }, { pages: [], design: design(['f']), locked: true }], cover: { photo: 'a' } });

test('used photos across Kemas and design spreads', () => {
  assert.deepEqual([...usedPhotos(album())].sort(), ['a', 'b', 'c', 'd', 'e', 'f']);
});

test('duplicate, remove, move, add a blank spread', () => {
  let a = duplicateSpread(album(), 1);
  assert.equal(a.spreads.length, 4);
  assert.notEqual(a.spreads[2].design.items[0].uid, a.spreads[1].design.items[0].uid, 'copy gets new layer ids');
  assert.equal(a.spreads[2].locked, undefined, 'a copy is not locked');
  a = removeSpread(album(), 0); assert.equal(a.spreads.length, 2); assert.equal(a.spreads[0].design.items[0].photo, 'd');
  a = moveSpread(album(), 0, 1); assert.equal(a.spreads[1].pages[0].photos[0], 'a');
  assert.equal(moveSpread(album(), 0, -1).spreads[0].pages[0].photos[0], 'a', 'no move past the start');
  a = addBlankSpread(album(), 0); assert.equal(a.spreads.length, 4); assert.deepEqual(a.spreads[1].design.items, []);
  assert.equal(album().spreads.length, 3, 'input untouched');
});

test('pickBest: stars, focus and faces win; five stars and protected always in; time order kept', () => {
  const items = [
    { id: 'a', time: 1, score: 1.0 }, { id: 'b', time: 2, score: 2.5 }, { id: 'c', time: 3, score: 0.2, rating: 5 },
    { id: 'd', time: 4, score: 2.0 }, { id: 'e', time: 5, score: 0.1, protect: true }, { id: 'f', time: 6, score: 1.5, rating: 2 },
  ];
  assert.deepEqual(pickBest(items, 0).map(i => i.id), ['a', 'b', 'c', 'd', 'e', 'f'], '0 = all');
  assert.deepEqual(pickBest(items, 4).map(i => i.id), ['b', 'c', 'e', 'f']);
  assert.deepEqual(pickBest(items, 1).map(i => i.id), ['c', 'e'], 'must-haves even above the number');
});

test('perSpread: photos per spread for a wanted number of spreads', () => {
  assert.equal(perSpread(40, 0), 4);
  assert.equal(perSpread(40, 10), 4);
  assert.equal(perSpread(40, 5), 8);
  assert.equal(perSpread(3, 10), 1);
});

test('mergeLocked: locked spreads stay where they were, the rest fill around them', () => {
  const locked = [{ i: 1, spread: { tag: 'L1', locked: true } }];
  assert.deepEqual(mergeLocked([{ tag: 'n1' }, { tag: 'n2' }, { tag: 'n3' }], locked).map(s => s.tag), ['n1', 'L1', 'n2', 'n3']);
  assert.deepEqual(mergeLocked([], [{ i: 3, spread: { tag: 'L' } }]).map(s => s.tag), ['L']);
});

test('respace: same template with more or less room, photos and crops kept', () => {
  const t = TEMPLATE_LIBRARY.find(x => x.layout === 'empat-halaman');
  const photos = ['p1', 'p2', 'p3', 'p4'].map((id, i) => ({ id, aspect: 1.5, score: i }));
  const d = templateDesign(t, photos, 3);
  d.items.find(i => i.kind === 'photo').adj = { cx: 0.4, cy: 0.5, z: 1.2 };
  const wide = respace(d, t, 2);
  const a = d.items.filter(i => i.kind === 'photo'), b = wide.items.filter(i => i.kind === 'photo');
  assert.deepEqual(b.map(i => i.photo), a.map(i => i.photo));
  assert.ok(b[0].x > a[0].x, 'bigger margin');
  assert.deepEqual(b[0].adj, { cx: 0.4, cy: 0.5, z: 1.2 });
  assert.equal(respace(design(['x']), null, 2).items[0].x, 0, 'no template: unchanged');
});

test('lookTheme: album look overrides the style', () => {
  const t = lookTheme({ style: 'klasik', colour: 1, frame: 'gold', pattern: 'dots', spacing: 'lapang', bg: '#101010' });
  assert.equal(t.bg, '#101010'); assert.equal(t.pattern.type, 'dots'); assert.equal(t.frame.color, '#c9a54e');
  assert.ok(t.gap > 0.03);
  assert.equal(lookTheme({ style: 'klasik', frame: 'none' }).frame.border, 0);
  assert.equal(lookTheme(null), null);
});
