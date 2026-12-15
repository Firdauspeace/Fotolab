import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIcc, srgbToAdobe, SRGB_TO_ADOBE } from '../public/js/core/print/icc.js';

const tagsOf = p => {
  const v = new DataView(p.buffer, p.byteOffset), n = v.getUint32(128), out = {};
  for (let i = 0; i < n; i++) { const e = 132 + i * 12; out[String.fromCharCode(...p.slice(e, e + 4))] = [v.getUint32(e + 4), v.getUint32(e + 8)]; }
  return out;
};

test('ICC profiles: header, tags inside the file, sRGB curve table and Adobe gamma', () => {
  for (const id of ['srgb', 'adobe']) {
    const p = buildIcc(id), v = new DataView(p.buffer);
    assert.equal(v.getUint32(0), p.length, 'size field');
    assert.equal(String.fromCharCode(...p.slice(36, 40)), 'acsp');
    assert.equal(String.fromCharCode(...p.slice(16, 20)), 'RGB ');
    const t = tagsOf(p);
    assert.deepEqual(Object.keys(t).sort(), ['bTRC', 'bXYZ', 'cprt', 'desc', 'gTRC', 'gXYZ', 'rTRC', 'rXYZ', 'wtpt']);
    for (const [o, n] of Object.values(t)) assert.ok(o >= 128 && o + n <= p.length && o % 4 === 0);
    const [co] = t.rTRC, count = v.getUint32(co + 8);
    assert.equal(count, id === 'srgb' ? 1024 : 1);
    if (id === 'adobe') assert.equal(v.getUint16(co + 12), 563);
  }
  assert.throws(() => buildIcc('cmyk'));
});

test('sRGB -> Adobe RGB: white and grey stay neutral, red loses saturation numbers', () => {
  const img = { data: Uint8ClampedArray.from([255, 255, 255, 255, 128, 128, 128, 255, 255, 0, 0, 255, 0, 0, 0, 255]) };
  srgbToAdobe(img);
  assert.deepEqual([...img.data.slice(0, 3)], [255, 255, 255]);
  assert.ok(Math.abs(img.data[4] - img.data[5]) <= 1 && Math.abs(img.data[5] - img.data[6]) <= 1);
  assert.ok(img.data[8] > 200 && img.data[8] < 225 && img.data[9] < 5, `red ${[...img.data.slice(8, 11)]}`);
  assert.deepEqual([...img.data.slice(12, 15)], [0, 0, 0]);
  for (const row of SRGB_TO_ADOBE) assert.ok(Math.abs(row.reduce((a, b) => a + b, 0) - 1) < 0.002, 'rows add to 1 (white maps to white)');
});
