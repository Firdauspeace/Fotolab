import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseXmp } from '../public/js/core/xmp.js';

const sample = readFileSync(new URL('./fixtures/sample.xmp', import.meta.url), 'utf8');

test('reads attribute and element values', () => {
  const { name, settings } = parseXmp(sample);
  assert.equal(name, 'Warm Wedding');
  assert.equal(settings.exposure, 0.5);
  assert.equal(settings.contrast, 20);
  assert.equal(settings.hue.Orange, -10);
  assert.equal(settings.saturation, -5);
  assert.equal(settings.sat.Red, 0);
});

test('reads tone curve points', () => {
  const { settings } = parseXmp(sample);
  assert.deepEqual(settings.curve, [[0, 20], [128, 120], [255, 255]]);
  assert.deepEqual(settings.curveR, [[0, 0], [255, 255]]);
});

test('absolute Kelvin becomes relative temperature', () => {
  assert.equal(parseXmp(sample).settings.temperature, 20);
});

test('lists unsupported look-changing keys only', () => {
  const { unsupported } = parseXmp(sample);
  assert.ok(unsupported.includes('Clarity2012'));
  assert.ok(!unsupported.includes('Sharpness'), 'zero values are not reported');
  assert.ok(!unsupported.includes('Version'));
  assert.ok(!unsupported.includes('Name'));
});

test('invalid inputs throw', () => {
  assert.throws(() => parseXmp(''), /tak sah/);
  assert.throws(() => parseXmp('<x:xmpmeta></x:xmpmeta>'), /tak sah/);
});
