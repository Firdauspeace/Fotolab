import test from 'node:test';
import assert from 'node:assert/strict';
import { resizeCorner, rotation, snapCenter } from '../public/js/core/transform.js';
import { plainBase } from '../public/js/core/layers.js';

test('all four corners resize proportionally around the opposite rotated corner', () => {
  const b = { cx: 90, cy: 120, w: 100, h: 60, rad: Math.PI / 2 };
  for (const corner of ['nw','sw','ne','se']) {
    const dx = corner.includes('s') ? -60 : 60;
    const dy = corner.includes('e') ? 100 : -100;
    const r = resizeCorner(b, corner, dx, dy, .5, .02, 6);
    assert.ok(Math.abs(r.size - 1) < 1e-8);
    assert.ok(Math.abs(r.cx - dx/2 - b.cx) < 1e-8);
    assert.ok(Math.abs(r.cy - dy/2 - b.cy) < 1e-8);
    assert.equal(resizeCorner(b, corner, -2*dx, -2*dy, .5, .02, 6).size, .02);
  }
});

test('rotation wraps, Shift steps by 15 degrees and original transforms count as edits', () => {
  const b = { cx: 0, cy: 0, rad: Math.PI * .75 };
  assert.equal(rotation(b, { x: 1, y: 0 }, { x: 0, y: 1 }, false), -135);
  assert.equal(rotation(b, { x: 1, y: 0 }, { x: 1, y: .22 }, true), 150);
  assert.equal(plainBase({ kind:'base', scale:.7 }), false);
  assert.equal(plainBase({ kind:'base', rotate:15 }), false);
});

test('snap tolerance follows screen pixels and can be bypassed', () => {
  assert.deepEqual(snapCenter(.51, 500, true), { value:.5, snapped:true });
  assert.equal(snapCenter(.51, 1000, true).value, .51);
  assert.equal(snapCenter(.51, 500, false).value, .51);
});
