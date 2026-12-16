import { test } from 'node:test';
import assert from 'node:assert/strict';
import { neutralWb, autoWb, autoTone } from '../public/js/core/develop-auto.js';

const fill = (n, f) => { const d = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) d.set([...f(i), 255], i * 4); return d; };

test('a grey sample needs no change; a blue one needs warming, a green one magenta', () => {
  assert.deepEqual(neutralWb(128, 128, 128), { temp: 0, tint: 0 });
  assert.ok(neutralWb(110, 128, 160).temp > 0, 'bluish -> warmer');
  assert.ok(neutralWb(160, 128, 110).temp < 0, 'reddish -> cooler');
  assert.ok(neutralWb(120, 150, 120).tint > 0, 'greenish -> magenta');
});
test('the correction from neutralWb really makes the colour grey', () => {
  const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = [110, 135, 170], { temp, tint } = neutralWb(r, g, b), t = temp / 100, k = tint / 100;
  const R = lin(r) * 2 ** (0.35 * t), B = lin(b) * 2 ** (-0.35 * t), G = lin(g) * 2 ** (-0.25 * k);
  assert.ok(Math.abs(Math.log2(R / B)) < 0.02 && Math.abs(Math.log2(G / Math.sqrt(R * B))) < 0.02);
});
test('auto WB: a blue-cast picture gets warmer, a strong red object alone is ignored', () => {
  assert.ok(autoWb(fill(400, () => [100, 120, 160])).temp > 20);
  assert.deepEqual(autoWb(fill(400, () => [220, 30, 30])), { temp: 0, tint: 0 });
});
test('auto tone brightens a dark picture and darkens a bright one', () => {
  const dark = autoTone(fill(1000, i => { const v = 10 + (i % 60); return [v, v, v]; }));
  const bright = autoTone(fill(1000, i => { const v = 190 + (i % 60); return [v, v, v]; }));
  assert.ok(dark.exposure > 0.5, `dark ${dark.exposure}`);
  assert.ok(bright.exposure < 0, `bright ${bright.exposure}`);
  for (const k of ['contrast', 'highlights', 'shadows', 'whites', 'blacks']) assert.ok(Number.isFinite(dark[k]) && Number.isFinite(bright[k]), k);
});
