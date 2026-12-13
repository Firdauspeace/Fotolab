import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRaw, isImage, chooseImports } from '../public/js/core/rawfiles.js';

test('recognises camera RAW and normal images', () => {
  for (const n of ['a.CR3', 'b.cr2', 'c.NEF', 'd.arw', 'e.DNG', 'f.RAF', 'g.ORF', 'h.RW2', 'i.PEF', 'j.SRW']) assert.ok(isRaw(n), n);
  assert.ok(!isRaw('x.jpg'));
  assert.ok(isImage({ name: 'x.JPG', type: '' }) && isImage({ name: 'x', type: 'image/png' }) && isImage({ name: 'y.nef', type: '' }));
  assert.ok(!isImage({ name: 'notes.txt', type: 'text/plain' }));
});

test('RAW+JPEG pairs keep only the RAW; other files are counted as skipped', () => {
  const f = n => ({ name: n, type: '' });
  const { files, pairs, skipped } = chooseImports([f('IMG_1.CR3'), f('IMG_1.JPG'), f('IMG_2.jpg'), f('DSC_3.NEF'), f('notes.txt'), f('sub/IMG_1.jpg')]);
  assert.deepEqual(files.map(x => x.name).sort(), ['DSC_3.NEF', 'IMG_1.CR3', 'IMG_2.jpg'].sort());
  assert.equal(pairs, 2, 'both JPEGs named IMG_1 are dropped');
  assert.equal(skipped, 1);
});
