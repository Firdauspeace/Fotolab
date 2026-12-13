import { test } from 'node:test';
import assert from 'node:assert/strict';
import { developToLut } from '../public/js/core/develop.js';
import { curveTable } from '../public/js/core/curve.js';
import { identityLut, applyLut } from '../public/js/core/lut.js';
import { defaultSettings } from '../public/js/core/xmp.js';
import { makeImg, px } from './helpers.js';

const run = (settings, rgb) => {
  const img = makeImg(1, 1, rgb);
  applyLut(img, developToLut({ ...defaultSettings(), ...settings }));
  return px(img, 0, 0).slice(0, 3);
};

test('default settings give identity', () => {
  const a = developToLut(defaultSettings()).data, b = identityLut(33).data;
  for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i] - b[i]) < 1 / 255, `i=${i} ${a[i]} vs ${b[i]}`);
});

test('exposure +1 brightens mid grey', () => {
  assert.ok(run({ exposure: 1 }, [128, 128, 128])[0] > 0.68 * 255);
});

test('contrast +50 darkens shadows and brightens highlights', () => {
  assert.ok(run({ contrast: 50 }, [64, 64, 64])[0] < 62);
  assert.ok(run({ contrast: 50 }, [191, 191, 191])[0] > 193);
});

test('saturation -100 makes grey', () => {
  const [r, g, b] = run({ saturation: -100 }, [200, 80, 40]);
  assert.ok(Math.abs(r - g) <= 2 && Math.abs(g - b) <= 2, `${r},${g},${b}`);
});

test('temperature + makes image warmer', () => {
  const [r, , b] = run({ temperature: 50 }, [128, 128, 128]);
  assert.ok(r > b + 10);
});

test('orange hue shift does not move pure blue', () => {
  assert.deepEqual(run({ hue: { ...defaultSettings().hue, Orange: 100 } }, [0, 0, 255]), [0, 0, 255]);
});

test('orange saturation -100 desaturates orange', () => {
  const [r, g, b] = run({ sat: { ...defaultSettings().sat, Orange: -100 } }, [230, 130, 30]);
  assert.ok(r - b < 100, `${r},${g},${b}`);
});

test('shadows +100 lifts dark tones more than bright', () => {
  const dark = run({ shadows: 100 }, [40, 40, 40])[0] - 40;
  const bright = run({ shadows: 100 }, [220, 220, 220])[0] - 220;
  assert.ok(dark > 8 && dark > bright * 3, `${dark} ${bright}`);
});

test('curveTable passes through points and is monotone', () => {
  const t = curveTable([[0, 0], [128, 64], [255, 255]]);
  assert.ok(Math.abs(t[128] - 64 / 255) < 0.005);
  for (let i = 1; i < 256; i++) assert.ok(t[i] >= t[i - 1]);
  assert.equal(t[0], 0); assert.equal(t[255], 1);
});
