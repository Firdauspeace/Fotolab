import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEffect, newEffect, effects } from '../public/js/core/effect-brush.js';
import { isEdited } from '../public/js/core/edited.js';

function scene() {
  const width = 160, height = 140;
  const data = new Uint8ClampedArray(width*height*4);
  const alpha = new Float32Array(width*height);
  for (let i=0; i<alpha.length; i++) {
    const selected = Math.abs(i%width-80) < 6 && Math.abs(Math.floor(i/width)-70) < 17;
    if (selected) alpha[i] = 1;
    data.set(selected ? [240,210,175,255] : [0,0,0,255], i*4);
  }
  return { img: { data, width, height }, alpha };
}

for (const kind of ['halation','motion']) test(kind + ' produces 30 distinct renders on a painted subject', () => {
  const renders = new Set();
  assert.equal(effects[kind].length, 30);
  effects[kind].forEach((preset, index) => {
    const { img, alpha } = scene();
    applyEffect(img, alpha, newEffect(kind,index));
    assert.equal(img.data[0], 0);
    assert.ok(img.data.every((n,i) => i%4 !== 3 || n === 255));
    renders.add(Buffer.from(img.data).toString('base64'));
  });
  assert.equal(renders.size,30);
});

test('a painted velocity trail follows the angle and preserves the leading edge', () => {
  for (const angle of [0,180]) {
    const { img, alpha } = scene();
    const fx = { ...newEffect('motion'), angle, tint:100, color:'#0000ff' };
    applyEffect(img, alpha, fx);
    const pixel = x => img.data.slice((70*160+x)*4,(70*160+x)*4+3);
    assert.ok(pixel(angle ? 65 : 95)[2] > 40);
    assert.equal(pixel(angle ? 65 : 95)[0],0);
    assert.deepEqual([...pixel(angle ? 85 : 75)], [240,210,175]);
  }
});

test('halation responds to highlights, colour and strength and never lights unpainted sources', () => {
  const amount = strength => {
    const { img, alpha } = scene();
    applyEffect(img, alpha, { ...newEffect('halation'), strength, color:'#ff0000' });
    const k = (70*160+86)*4;
    assert.equal(img.data[k+1],0);
    return img.data[k];
  };
  assert.equal(amount(0),0);
  assert.ok(amount(80) > amount(20));
  const { img, alpha } = scene(), original = img.data.slice();
  applyEffect(img, alpha.fill(0), newEffect('halation'));
  assert.deepEqual(img.data, original);
});

test('only a visible painted effect changes library edit status', () => {
  const m = { effect:newEffect('motion'), parts:[] };
  const recipe = { masks:[m] };
  assert.equal(isEdited(recipe),false);
  m.parts.push({type:'brush', png:new Blob()});
  assert.equal(isEdited(recipe),true);
  m.hidden = true;
  assert.equal(isEdited(recipe),false);
});
