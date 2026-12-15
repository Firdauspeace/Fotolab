import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isEdited } from '../public/js/core/edited.js';
import { EXPORT_PRESETS, outSize, outNames, DEFAULT_EXPORT } from '../public/js/core/export-opts.js';

test('isEdited: only a real change counts', () => {
  const base = { presetId: null, amount: 1, retouch: null, faces: [{}], fills: [] };
  assert.equal(isEdited(base), false);
  assert.equal(isEdited({ ...base, develop: null, layers: [{ kind: 'base', id: 'base' }], retouch: { smooth: 0, detail: 50 } }), false);
  for (const r of [{ presetId: 'x' }, { develop: { exposure: 0.1 } }, { retouch: { smooth: 30 } }, { fills: [{}] }, { frame: { x: 0, y: 0, w: 0.5, h: 1 } },
    { rotate: 1 }, { layers: [{ kind: 'text' }] }, { layers: [{ kind: 'base', mask: 'm' }] }, { adjustments: { light: 5 } }]) {
    assert.equal(isEdited({ ...base, ...r }), true, JSON.stringify(r));
  }
  assert.equal(isEdited(undefined), false);
});

test('export presets by use', () => {
  assert.deepEqual(EXPORT_PRESETS.map(p => p.id), ['client', 'whatsapp', 'facebook', 'instagram', 'print', 'custom']);
  const wa = EXPORT_PRESETS.find(p => p.id === 'whatsapp');
  assert.deepEqual([wa.size, wa.long, wa.quality, wa.dpi], ['long', 2048, 80, 72]);
  assert.equal(DEFAULT_EXPORT.preset, 'client');
});

test('outSize: full, long edge, print inches x DPI; never upscales but reports it', () => {
  assert.deepEqual(outSize(6000, 4000, { size: 'full' }), { maxSide: 0, w: 6000, h: 4000, upscale: false });
  assert.deepEqual(outSize(6000, 4000, { size: 'long', long: 2048 }), { maxSide: 2048, w: 2048, h: 1365, upscale: false });
  assert.deepEqual(outSize(1000, 1500, { size: 'long', long: 2048 }), { maxSide: 0, w: 1000, h: 1500, upscale: true });
  assert.deepEqual(outSize(6000, 4000, { size: 'print', inches: 10, dpi: 300 }), { maxSide: 3000, w: 3000, h: 2000, upscale: false });
  assert.equal(outSize(2400, 1600, { size: 'print', inches: 12, dpi: 300 }).upscale, true);
});

test('outNames: keep names with a suffix, or a numbered series, no duplicates', () => {
  assert.deepEqual(outNames(['IMG_1.CR3', 'IMG_2.jpg'], { naming: 'keep', suffix: '_fotolab' }), ['IMG_1_fotolab.jpg', 'IMG_2_fotolab.jpg']);
  assert.deepEqual(outNames(['a.jpg', 'a.png'], { naming: 'keep', suffix: '' }), ['a.jpg', 'a_2.jpg']);
  assert.deepEqual(outNames(['x', 'y', 'z'], { naming: 'seq', prefix: 'Aisyah & Hakim', start: 1 }), ['Aisyah & Hakim_001.jpg', 'Aisyah & Hakim_002.jpg', 'Aisyah & Hakim_003.jpg']);
  assert.deepEqual(outNames(['x'], { naming: 'seq', prefix: 'a/b:c*?', start: 7 }), ['a_b_c___007.jpg']);
  assert.deepEqual(outNames(['x'], { naming: 'seq', prefix: '', start: 1 }), ['FotoLab_001.jpg']);
});
