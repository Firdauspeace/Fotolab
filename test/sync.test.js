import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GROUPS, DEFAULT_GROUPS, pickSettings, applySettings, describeGroups } from '../public/js/core/sync.js';

const src = {
  presetId: 'p1', amount: 0.8, adjustments: null,
  develop: { exposure: 0.5, contrast: 10, highlights: -30, shadows: 20, whites: 0, blacks: 0, temp: 12, tint: -4, vibrance: 15, saturation: 0, sharpen: 30, noise: 10 },
  retouch: { smooth: 40, detail: 60 }, faces: [{ oval: [] }],
  frame: { x: 0.1, y: 0, w: 0.8, h: 1 }, rotate: 2,
  fills: [{ id: 'f' }],
  layers: [{ id: 'base', kind: 'base', mask: 'm' }, { id: 'logo', kind: 'image', x: 0.9 }],
};
const tgt = {
  presetId: null, amount: 1, develop: { exposure: -1, temp: 50, sharpen: 5 }, retouch: null, faces: null,
  frame: null, rotate: 0, fills: [{ id: 'mine' }], layers: [{ id: 'base', kind: 'base', mask: 'mine' }],
};

test('groups and defaults', () => {
  assert.deepEqual(GROUPS.map(g => g.id), ['light', 'wb', 'color', 'mixer', 'effects', 'detail', 'lens', 'geometry', 'look', 'skin', 'crop', 'layers']);
  assert.deepEqual(DEFAULT_GROUPS, ['light', 'wb', 'color', 'mixer', 'effects', 'detail', 'look']);
});

test('colour only: develop light+wb+color, preset; crop, layers, fills, faces untouched', () => {
  const snip = pickSettings(src, ['light', 'wb', 'color', 'look']);
  const out = applySettings(tgt, snip);
  assert.equal(out.develop.exposure, 0.5);
  assert.equal(out.develop.temp, 12);
  assert.equal(out.develop.vibrance, 15);
  assert.equal(out.develop.sharpen, 5, 'detail not ticked: target keeps its own');
  assert.equal(out.presetId, 'p1'); assert.equal(out.amount, 0.8);
  assert.equal(out.frame, null); assert.equal(out.rotate, 0);
  assert.deepEqual(out.fills, [{ id: 'mine' }]);
  assert.deepEqual(out.layers, tgt.layers);
  assert.equal(out.faces, null);
  assert.equal(tgt.develop.exposure, -1, 'input not mutated');
});

test('crop and layers copy, never an AI expansion or the base mask', () => {
  const out = applySettings(tgt, pickSettings(src, ['crop', 'layers', 'skin']));
  assert.deepEqual(out.frame, src.frame); assert.equal(out.rotate, 2);
  assert.deepEqual(out.layers.map(l => l.id), ['base', 'logo']);
  assert.equal(out.layers[0].mask, 'mine');
  assert.notEqual(out.layers[1], src.layers[1], 'layers are copies');
  assert.deepEqual(out.retouch, { smooth: 40, detail: 60 });
  const exp = pickSettings({ ...src, frame: { x: -0.2, y: 0, w: 1.4, h: 1 }, expand: { patchPng: 'x' } }, ['crop']);
  assert.equal(applySettings(tgt, exp).frame, null);
  assert.equal(applySettings(tgt, exp).expand, undefined);
});

test('a default develop on the source clears those sliders on the target', () => {
  const out = applySettings(tgt, pickSettings({ presetId: null, amount: 1 }, ['light', 'wb']));
  assert.equal(out.develop?.exposure ?? 0, 0);
  assert.equal(out.develop?.temp ?? 0, 0);
  assert.equal(out.develop.sharpen, 5);
});

test('describeGroups names ticked groups in Malay', () => {
  assert.equal(describeGroups(['light', 'look']), 'Cahaya, Preset warna');
});
