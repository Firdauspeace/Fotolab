import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SIZES, spreadPx, pageRects, pageAspect } from '../public/js/core/album/geometry.js';
import { TEMPLATES } from '../public/js/core/album/layout.js';

const s1236 = SIZES.find(s => s.id === '12x36');

test('12x36 at 300 DPI with 3 mm bleed is 10871x3671', () => {
  const sp = spreadPx(s1236);
  assert.equal(sp.W, 10871); assert.equal(sp.H, 3671);
  assert.deepEqual(SIZES.map(s => s.id), ['12x36', '12x30', '10x30', '8x24']);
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
