import test from 'node:test';
import assert from 'node:assert/strict';
import { changesFor, neighbour, quickValues, updatedRecipes } from '../public/js/core/quick-adjust.js';

test('batch adjusts visible targets only and undo restores absent fields', () => {
  const photos = new Map([['a', { recipe: {} }], ['b', { recipe: { develop: { contrast: 3, tint: 7 } } }], ['hidden', { recipe: {} }]]);
  const values = quickValues({ develop: { exposure: 1, temp: -20, tint: 9 } });
  const changes = changesFor(photos, ['a','b'], values);
  const next = updatedRecipes(photos, changes);
  assert.equal(next.size, 2);
  assert.deepEqual(next.get('b').develop, { exposure: 1, contrast: 0, temp: -20, tint: 7 });
  for (const [id, recipe] of next) photos.get(id).recipe = recipe;
  assert.equal(changesFor(photos, ['a','b'], values).size, 0);
  photos.get('b').recipe.develop.temp = 12;
  const previous = updatedRecipes(photos, changes, true);
  assert.deepEqual(previous.get('a'), {});
  assert.deepEqual(previous.get('b').develop, { contrast: 3, tint: 7, temp: 12 });
});

test('arrow selection follows rendered rows across gaps and short final rows', () => {
  const tiles = [0,0,0,150,150,250].map((offsetTop, i) => ({ offsetTop, offsetLeft: [0,50,100,0,50,0][i] }));
  assert.equal(neighbour(tiles, -1, 'ArrowRight'), tiles[0]);
  assert.equal(neighbour(tiles, 2, 'ArrowDown'), tiles[4]);
  assert.equal(neighbour(tiles, 4, 'ArrowUp'), tiles[1]);
  assert.equal(neighbour(tiles, 5, 'ArrowRight'), undefined);
  assert.equal(neighbour(tiles, 0, 'ArrowUp'), undefined);
});
