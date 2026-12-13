import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BLENDS, withBase, addLayer, moveLayer, layerBox, toLocal, coverScale, layersKey, copyToPhoto } from '../public/js/core/layers.js';

const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m}: ${a} vs ${b}`);

test('blend modes map to canvas operations', () => {
  assert.deepEqual(BLENDS.map(b => b.id), ['normal', 'multiply', 'screen', 'overlay', 'soft-light']);
  assert.equal(BLENDS[0].op, 'source-over');
});

test('first layer adds the base under it; order is bottom to top', () => {
  const r = { layers: undefined };
  addLayer(r, { id: 'a', kind: 'text' });
  assert.deepEqual(r.layers.map(l => l.id), ['base', 'a']);
  addLayer(r, { id: 'b', kind: 'image' });
  assert.deepEqual(r.layers.map(l => l.id), ['base', 'a', 'b']);
  assert.deepEqual(withBase([{ id: 'x' }]).map(l => l.id), ['base', 'x']);
});

test('move up/down stays inside the stack; base can move too', () => {
  const r = { layers: [{ id: 'base', kind: 'base' }, { id: 'a' }, { id: 'b' }] };
  moveLayer(r, 'b', 1); assert.deepEqual(r.layers.map(l => l.id), ['base', 'a', 'b']);
  moveLayer(r, 'b', -1); assert.deepEqual(r.layers.map(l => l.id), ['base', 'b', 'a']);
  moveLayer(r, 'b', -1); assert.deepEqual(r.layers.map(l => l.id), ['b', 'base', 'a'], 'a background goes under the photo');
  moveLayer(r, 'b', -1); assert.deepEqual(r.layers.map(l => l.id), ['b', 'base', 'a']);
});

test('layer box: centre in fractions, width = scale x shorter side', () => {
  const b = layerBox({ x: 0.5, y: 0.25, scale: 0.5, rotate: 30 }, 2000, 1000, 2);
  near(b.cx, 1000, 'cx'); near(b.cy, 250, 'cy'); near(b.w, 500, 'w'); near(b.h, 250, 'h'); near(b.rad, Math.PI / 6, 'rad');
});

test('toLocal undoes position and rotation: corners map to 0..1', () => {
  const l = { x: 0.5, y: 0.5, scale: 0.4, rotate: 90 };
  const b = layerBox(l, 1000, 1000, 2);  // 400 x 200, turned 90 deg
  const p = toLocal(b, 500, 500); near(p.u, 0.5, 'u'); near(p.v, 0.5, 'v');
  const q = toLocal(b, 500 + 0, 500 + 200); // 200 px down = +x in layer space after a 90 deg turn
  near(q.u, 1, 'u right edge'); near(q.v, 0.5, 'v');
  assert.equal(toLocal(b, 0, 0).inside, false);
  assert.equal(toLocal(b, 510, 520).inside, true);
});

test('cover scale fills the whole output', () => {
  near(coverScale(2000, 1000, 1), 2, 'square image on 2:1 needs width 2000 = 2 x 1000');
  near(coverScale(1000, 2000, 2), 4, 'a 2:1 image on a portrait output must be 4000 wide to reach 2000 high');
});

test('key changes when a layer or its mask changes', () => {
  const blob = { size: 10, [Symbol.toStringTag]: 'Blob' };
  const a = layersKey([{ id: 'x', opacity: 1, mask: null, rev: 0 }]);
  assert.notEqual(layersKey([{ id: 'x', opacity: 0.5, mask: null, rev: 0 }]), a);
  assert.notEqual(layersKey([{ id: 'x', opacity: 1, mask: null, rev: 1 }]), a);
  assert.equal(layersKey(undefined), '');
  assert.doesNotThrow(() => layersKey([{ id: 'x', blob }]));
});

test('copy to another photo replaces the earlier copy of the same group', () => {
  const src = { id: 'L1', kind: 'image', x: 0.9, y: 0.9, scale: 0.2 };
  const r = { layers: [{ id: 'base', kind: 'base' }, { id: 'old', group: 'L1', kind: 'image' }, { id: 't', kind: 'text' }] };
  copyToPhoto(r, src);
  assert.equal(r.layers.filter(l => l.group === 'L1').length, 1);
  const c = r.layers.at(-1);
  assert.equal(c.group, 'L1'); assert.notEqual(c.id, 'L1'); assert.equal(c.x, 0.9);
  const empty = {}; copyToPhoto(empty, src);
  assert.deepEqual(empty.layers.map(l => l.kind), ['base', 'image']);
});
