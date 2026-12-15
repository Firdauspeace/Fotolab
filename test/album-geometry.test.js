import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SIZES, sizeById, spreadPx, pageRects, pageAspect } from '../public/js/core/album/geometry.js';
import { TEMPLATES } from '../public/js/core/album/layout.js';

const s1236 = sizeById('12x18');

test('12x36 at 300 DPI with 3 mm bleed is 10871x3671', () => {
  const sp = spreadPx(s1236);
  assert.equal(sp.W, 10871); assert.equal(sp.H, 3671);
});

test('no slot crosses the spine', () => {
  const sp = spreadPx(s1236), spine = sp.W / 2;
  for (const t of [...TEMPLATES.map(t => t.id), 'hero']) {
    for (const r of pageRects(sp, 'L', t)) assert.ok(r.x + r.w <= Math.ceil(spine), `L ${t}`);
    for (const r of pageRects(sp, 'R', t)) assert.ok(r.x >= Math.floor(spine), `R ${t}`);
  }
});

test('hero is full-bleed on its outer edges', () => {
  const sp = spreadPx(s1236);
  const [l] = pageRects(sp, 'L', 'hero'), [r] = pageRects(sp, 'R', 'hero');
  assert.deepEqual([l.x, l.y, l.h], [0, 0, sp.H]);
  assert.equal(r.x + r.w, sp.W);
});

test('normal pages keep the margin and a 45 px gutter', () => {
  const sp = spreadPx(s1236);
  const m = 0.4 * 300 + sp.bleed;
  const [a, b] = pageRects(sp, 'L', '2v');
  assert.ok(a.x >= m - 1 && a.y >= m - 1);
  assert.ok(Math.abs(b.x - (a.x + a.w) - 45) <= 1, `gutter ${b.x - (a.x + a.w)}`);
  assert.deepEqual(pageRects(sp, 'R', 'blank'), []);
});

test('pageAspect is the content box ratio', () => {
  assert.ok(Math.abs(pageAspect(s1236) - (17.2 / 11.2)) < 1e-9);
});

test('sizes are named by page (landscape); the spread is two pages wide', () => {
  const land = SIZES.filter(s => s.orient === 'landscape');
  assert.deepEqual(land.map(s => s.id), ['10x15', '10x18', '8x12', '12x18', '12x15']);
  assert.deepEqual(land.map(s => [s.w, s.h]), [[30, 10], [36, 10], [24, 8], [36, 12], [30, 12]]);
  assert.equal(SIZES[0].label, '10×15 inci (spread 10×30)');
  // portrait and square albums: page width x height
  assert.deepEqual(SIZES.filter(s => s.orient === 'portrait').map(s => [s.id, s.w, s.h, s.label]),
    [['10x8', 16, 10, '8×10 inci tegak (spread 16×10)'], ['12x8', 16, 12, '8×12 inci tegak (spread 16×12)'], ['15x10', 20, 15, '10×15 inci tegak (spread 20×15)']]);
  assert.deepEqual(SIZES.filter(s => s.orient === 'square').map(s => s.id), ['10x10', '12x12', '8x8']);
  assert.equal(spreadPx(sizeById('10x10'), 240, 5).dpi, 240);
  const sp = spreadPx(sizeById('10x15'));
  assert.equal(sp.W, 9071); assert.equal(sp.H, 3071);
});

test('albums saved with the old spread ids still open at the same size', () => {
  assert.equal(sizeById('12x36').id, '12x18');
  assert.equal(sizeById('12x30').id, '12x15');
  assert.equal(sizeById('10x30').id, '10x15');
  assert.equal(sizeById('8x24').id, '8x12');
  assert.equal(sizeById('nope'), SIZES[0]);
});

test('cover is one page plus bleed on every side', async () => {
  const { coverPx, pageBox } = await import('../public/js/core/album/geometry.js');
  const c = coverPx(sizeById('10x15'));
  assert.equal(c.W, 4571); assert.equal(c.H, 3071);
  // page trim boxes: cover is one page, a spread has two
  const sp = spreadPx(sizeById('10x15'));
  assert.deepEqual(pageBox(c, 'C'), { x: c.bleed, y: c.bleed, w: c.trimW, h: c.trimH });
  assert.deepEqual(pageBox(sp, 'R'), { x: sp.bleed + sp.trimW / 2, y: sp.bleed, w: sp.trimW / 2, h: sp.trimH });
});
