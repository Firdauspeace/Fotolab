import { test } from 'node:test';
import assert from 'node:assert/strict';
import { belongsTo, folderTree, importPath, remapFolder } from '../public/js/core/photo-folders.js';

test('nested folders have distinct boundaries and include descendants', () => {
  assert.deepEqual(folderTree(['A/B/C', 'AB', 'A/B', 'A/D']), ['A', 'A/B', 'A/B/C', 'A/D', 'AB']);
  assert.ok(belongsTo('A/B/C', 'A'));
  assert.ok(!belongsTo('AB', 'A'));
  assert.ok(belongsTo(undefined, '__none'));
  assert.ok(!belongsTo('A/B', '__none'));
  assert.ok(belongsTo('A/B', null));
});

test('rename preserves child paths and import respects the destination', () => {
  assert.equal(remapFolder('Akad/A/B', 'Akad', 'Nikah'), 'Nikah/A/B');
  assert.equal(remapFolder('Akad2', 'Akad', 'Nikah'), 'Akad2');
  assert.equal(importPath('Majlis', 'Root/A/B/photo.jpg'), 'Majlis/A/B');
  assert.equal(importPath('Majlis', 'Root/photo.jpg'), 'Majlis');
  assert.equal(importPath(null, ''), '');
});
