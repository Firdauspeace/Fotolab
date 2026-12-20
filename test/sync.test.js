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
  assert.deepEqual(GROUPS.map(g => g.id), ['light', 'wb', 'color', 'mixer', 'effects', 'detail', 'lens', 'geometry', 'look', 'skin', 'brushfx', 'masks', 'spots', 'crop', 'layers']);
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

test('Halation / Motion Blur brushes, masks, spots, turn and flip are copied too', () => {
  const fx = { id: 'm1', parts: [{ type: 'brush', png: 'blob-a' }], effect: { kind: 'halation', strength: 60 } };
  const mk = { id: 'm2', parts: [{ type: 'radial', cx: .5, cy: .5, rx: .3, ry: .3 }], adjust: { exposure: .4 } };
  const src = { masks: [fx, mk], heals: [{ x: .1, y: .2 }], removes: [{ pts: [[1, 2]] }], orient: 90, flip: 'h', rotate: 2, develop: { lensBlur: 30 } };
  const snip = pickSettings(src, ['brushfx', 'masks', 'spots', 'crop', 'effects']);
  assert.equal(snip.brushfx.length, 1); assert.equal(snip.maskList.length, 1);
  assert.equal(snip.brushfx[0].parts[0].png, 'blob-a', 'picture blobs are shared');
  assert.notEqual(snip.brushfx[0], fx, 'but the mask itself is a copy');
  assert.equal(snip.develop.lensBlur, 30);
  const out = applySettings({ masks: [{ id: 'own', parts: [{ type: 'brush' }], adjust: { exposure: 1 } }], heals: [{ x: .9, y: .9 }] }, snip);
  assert.deepEqual(out.masks.map(m => m.id), ['own', 'm1', 'm2']);
  assert.deepEqual(out.heals, [{ x: .1, y: .2 }]); assert.equal(out.orient, 90); assert.equal(out.flip, 'h');
  const again = applySettings(out, snip);
  assert.deepEqual(again.masks.map(m => m.id).sort(), ['m1', 'm2', 'own'], 'pasting twice does not double');
});

test('copying crop to a photo turned differently drops what was drawn on the old picture', () => {
  const out = applySettings({ masks: [{ id: 'x', parts: [] }], heals: [{ x: 0, y: 0 }], fills: [{}] }, pickSettings({ orient: 90 }, ['crop']));
  assert.equal(out.masks, null); assert.equal(out.heals, null); assert.equal(out.fills, undefined);
});
