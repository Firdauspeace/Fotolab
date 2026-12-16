import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storyOf, insertPhotos, removePhotos, splitAt, joinNext, changed, kemasOptions, nextKemas } from '../public/js/core/album/story.js';

test('story of an album: Kemas pages and design spreads in order', () => {
  const album = { spreads: [{ pages: [{ tpl: '2v', photos: ['a', 'b'] }, { tpl: 'hero', photos: ['c'] }] }, { pages: [], design: { items: [{ kind: 'text' }, { kind: 'photo', photo: 'd' }, { kind: 'photo', photo: 'e' }] } }] };
  assert.deepEqual(storyOf(album), [['a', 'b', 'c'], ['d', 'e']]);
});
test('move photos: inside a spread, to another spread, new ones in', () => {
  const s = [['a', 'b', 'c'], ['d', 'e']];
  assert.deepEqual(insertPhotos(s, ['a'], 0, 3), [['b', 'c', 'a'], ['d', 'e']]);
  assert.deepEqual(insertPhotos(s, ['c'], 1, 1), [['a', 'b'], ['d', 'c', 'e']]);
  assert.deepEqual(insertPhotos(s, ['x', 'y'], 1, 0), [['a', 'b', 'c'], ['x', 'y', 'd', 'e']]);
  assert.deepEqual(insertPhotos(s, ['e'], 2, 0), [['a', 'b', 'c'], ['d'], ['e']], 'past the end: a new spread');
  assert.deepEqual(removePhotos(s, ['b', 'e']), [['a', 'c'], ['d']]);
});
test('split a spread and join it back; which spreads changed', () => {
  const s = [['a', 'b', 'c', 'd'], ['e']];
  const t = splitAt(s, 0, 1);
  assert.deepEqual(t, [['a'], ['b', 'c', 'd'], ['e']]);
  assert.deepEqual(joinNext(t, 0), s);
  assert.deepEqual(splitAt(s, 0, 0), s, 'nothing to split');
  assert.deepEqual(changed(s, t), [true, true, true]);
  assert.deepEqual(changed(s, s), [false, false]);
});
test('Kemas layouts: every option uses all photos in order, no page over 4, best fit first', () => {
  const items = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({ id, aspect: i % 2 ? 0.67 : 1.5 }));
  const opts = kemasOptions(items, 0.75);
  assert.ok(opts.length > 3);
  for (const o of opts) {
    assert.deepEqual(o.pages.flatMap(p => p.photos), ['a', 'b', 'c', 'd', 'e']);
    assert.ok(o.pages.every(p => p.photos.length <= 4));
  }
  assert.equal(kemasOptions(items.concat(items, items).map((x, i) => ({ ...x, id: x.id + i })), 0.75).length, 0, 'more than 8: not Kemas');
  // ↑ ↓ walk through the options and come back
  const sp = { pages: opts[0].pages };
  const up = nextKemas(sp, items, 0.75, 1), down = nextKemas({ pages: up.pages }, items, 0.75, -1);
  assert.notDeepEqual(up.pages, opts[0].pages); assert.deepEqual(down.pages, opts[0].pages);
});
