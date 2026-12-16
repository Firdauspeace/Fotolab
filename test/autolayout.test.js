import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoLayouts } from '../public/js/core/album/autolayout.js';

const A = 3; // a 10x30 spread
test('about 100 different layouts for a handful of photos, every photo placed, nothing off the spread', () => {
  for (const asp of [[1.5, 1.5, 0.67, 1.5], [1.5, 0.67, 0.67, 1.5, 1.5, 0.67], [1.5, 1.5]]) {
    const L = autoLayouts(asp, A);
    assert.ok(L.length >= (asp.length > 2 ? 90 : 40), `${asp.length} photos: ${L.length}`);
    for (const l of L) {
      assert.equal(l.slots.length, asp.length);
      for (const s of l.slots) assert.ok(s.x >= -1e-9 && s.y >= -1e-9 && s.x + s.w <= 1 + 1e-9 && s.y + s.h <= 1 + 1e-9 && s.w > 0.02 && s.h > 0.05);
      // no slot crosses the fold unless it is the only photo
      if (asp.length > 1) for (const s of l.slots) assert.ok(s.x + s.w <= 0.5 + 1e-6 || s.x >= 0.5 - 1e-6, 'fold');
    }
    assert.equal(new Set(L.map(l => JSON.stringify(l.slots))).size, L.length, 'all different');
  }
});
test('the best layout suits the photos: two portraits get tall slots', () => {
  const [best] = autoLayouts([0.67, 0.67], A);
  for (const s of best.slots) assert.ok((s.w * A) / s.h < 1, 'portrait slot');
});
test('one photo: across the spread or one page', () => {
  const L = autoLayouts([1.5], A);
  assert.ok(L.some(l => l.slots[0].w > 0.8));
  assert.ok(L.some(l => l.slots[0].w < 0.5));
});
