import test from 'node:test';
import assert from 'node:assert/strict';
import { saliency, modelInput, category } from '../public/js/core/rembg.js';
import { tidy, withBase } from '../public/js/core/layers.js';
import { isEdited } from '../public/js/core/edited.js';
import { verifyModel } from '../server/rembg.js';

test('U2NetP uses planar RGB scaled to peak colour, ignoring alpha', () => {
  const input = modelInput(Uint8Array.of(100, 0, 0, 255, 0, 50, 0, 255));
  assert.ok(Math.abs(input[0] - (1 - .485)/.229) < .00001);
  assert.ok(Math.abs(input[3] - (.5 - .456)/.224) < .00001);
  assert.ok(modelInput(new Uint8Array(4)).every(Number.isFinite));
  assert.equal(saliency(Float32Array.of(1,1)), null);
  assert.deepEqual([...saliency(Float32Array.of(2,3,4))], [0,.5,1]);
});

test('reject corrupt rembg model before caching it', () => {
  assert.throws(() => verifyModel('u2netp.onnx', Buffer.from('bad')), /Invalid/);
});

test('detected subject labels distinguish people, animals and other objects', () => {
  assert.equal(category({ person: true }), 'person');
  for (const label of ['cat','dog','horse','bird','cow']) assert.equal(category({ label }), 'animal');
  assert.equal(category({ label: 'cake' }), 'object');
});

test('moving or hiding the original survives tidying and marks the library photo edited', () => {
  for (const patch of [{ x: .6 }, { y: .2 }, { visible: false }, { opacity: .7 }]) {
    const recipe = { layers: withBase([]) };
    Object.assign(recipe.layers[0], patch);
    tidy(recipe);
    assert.ok(isEdited(recipe));
  }
  const plain = { layers: withBase([]) };
  tidy(plain);
  assert.equal(plain.layers, null);
});
