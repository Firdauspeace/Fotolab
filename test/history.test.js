import { test } from 'node:test';
import assert from 'node:assert/strict';
import { History, recipeKey } from '../public/js/core/history.js';

test('push, undo, redo; a new change after undo drops the redo branch', () => {
  const h = new History({ a: 1 }, recipeKey);
  assert.equal(h.canUndo, false);
  assert.equal(h.push({ a: 1 }), false, 'no change, no entry');
  h.push({ a: 2 }); h.push({ a: 3 });
  assert.deepEqual(h.undo(), { a: 2 });
  assert.deepEqual(h.undo(), { a: 1 });
  assert.equal(h.undo(), null);
  assert.deepEqual(h.redo(), { a: 2 });
  h.push({ a: 9 });
  assert.equal(h.canRedo, false);
  assert.deepEqual(h.undo(), { a: 2 });
});

test('keeps at most 100 steps', () => {
  const h = new History({ a: 0 }, recipeKey);
  for (let i = 1; i <= 150; i++) h.push({ a: i });
  let n = 0; while (h.undo()) n++;
  assert.equal(n, 99);
});

test('key ignores detected faces and tells different blobs apart', () => {
  assert.equal(recipeKey({ a: 1, faces: [1] }), recipeKey({ a: 1, faces: [2] }));
  const b1 = new Blob(['x']), b2 = new Blob(['y']);
  assert.notEqual(recipeKey({ m: b1 }), recipeKey({ m: b2 }), 'same size, different blob');
  assert.equal(recipeKey({ m: b1 }), recipeKey({ m: b1 }));
});

test('go jumps to any step and keeps the rest for redo', async () => {
  const { History } = await import('../public/js/core/history.js');
  const h = new History({ a: 0 }); h.push({ a: 1 }); h.push({ a: 2 });
  assert.deepEqual(h.go(0), { a: 0 }); assert.ok(h.canRedo);
  assert.deepEqual(h.go(2), { a: 2 }); assert.equal(h.go(5), null);
  assert.equal(h.steps.length, 3);
});
