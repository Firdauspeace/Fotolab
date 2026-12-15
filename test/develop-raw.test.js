import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVELOP_DEFAULTS, isDefaultDevelop, developLinear, developImageData, sharpenNoise } from '../public/js/core/develop-raw.js';

const img = (w, h, fill) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const [r, g, b] = fill(i % w, Math.floor(i / w)); data.set([r, g, b, 255], i * 4); }
  return { width: w, height: h, data };
};
const D = o => ({ ...DEVELOP_DEFAULTS, ...o });
const toLin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const lin = (...vals) => Float32Array.from(vals);

test('defaults are all zero and detected', () => {
  assert.ok(Object.values(DEVELOP_DEFAULTS).every(v => v === 0 || v === null));
  assert.ok(Object.keys(DEVELOP_DEFAULTS).length >= 26);
  assert.ok(isDefaultDevelop({ hsl: { sat: { Blue: 0 } } }), 'all-zero mixer is no edit');
  assert.ok(!isDefaultDevelop({ hsl: { sat: { Blue: -20 } } }));
  assert.ok(isDefaultDevelop(undefined));
  assert.ok(isDefaultDevelop({}));
  assert.ok(isDefaultDevelop(D()));
  assert.ok(!isDefaultDevelop(D({ exposure: 0.5 })));
});

test('8-bit image at defaults is an exact identity', () => {
  const a = img(16, 16, (x, y) => [x * 16, y * 16, (x * y) % 256]);
  const before = a.data.slice();
  developImageData(a, D());
  assert.deepEqual(a.data, before);
});

test('+1 EV doubles linear light', () => {
  const g = toLin(0.3);
  const base = developLinear(lin(g, g, g), 1, D(), { base: 'image' });
  const up = developLinear(lin(g, g, g), 1, D({ exposure: 1 }), { base: 'image' });
  assert.ok(Math.abs(base[0] - 77) <= 1, `base ${base[0]}`);
  const expect = Math.round(255 * (1.055 * (2 * g) ** (1 / 2.4) - 0.055));
  assert.ok(Math.abs(up[0] - expect) <= 2, `${up[0]} vs ${expect}`);
  assert.equal(up[3], 255);
});

test('Temp warms (R/B up), Tint magenta lowers green', () => {
  const g = 0.2;
  const warm = developLinear(lin(g, g, g), 1, D({ temp: 50 }), { base: 'image' });
  assert.ok(warm[0] > warm[2] + 10);
  const mag = developLinear(lin(g, g, g), 1, D({ tint: 60 }), { base: 'image' });
  assert.ok(mag[1] < mag[0] && mag[1] < mag[2]);
});

test('Highlights -100 recovers clipped light, default clips', () => {
  const px = lin(1.6, 1.4, 1.2);
  const def = developLinear(px, 1, D(), { base: 'image' });
  assert.deepEqual([def[0], def[1], def[2]], [255, 255, 255]);
  const rec = developLinear(px, 1, D({ highlights: -100 }), { base: 'image' });
  assert.ok(Math.min(rec[0], rec[1], rec[2]) < 255);
  assert.ok(rec[0] > rec[2], 'keeps the colour order');
});

test('Blacks -50 darkens shadows, Whites +50 brightens light tones', () => {
  const s = toLin(0.15), w = toLin(0.8);
  const sd = developLinear(lin(s, s, s), 1, D({ blacks: -50 }), { base: 'image' })[0];
  assert.ok(sd < Math.round(0.15 * 255) - 2, `${sd}`);
  const wd = developLinear(lin(w, w, w), 1, D({ whites: 50 }), { base: 'image' })[0];
  assert.ok(wd > Math.round(0.8 * 255) + 2, `${wd}`);
  const sh = developLinear(lin(s, s, s), 1, D({ shadows: 60 }), { base: 'image' })[0];
  assert.ok(sh > Math.round(0.15 * 255) + 2, `${sh}`);
});

test('Saturation -100 gives grey; Vibrance lifts a dull colour more than a vivid one', () => {
  const o = developLinear(lin(0.5, 0.2, 0.05), 1, D({ saturation: -100 }), { base: 'image' });
  assert.ok(Math.abs(o[0] - o[1]) <= 1 && Math.abs(o[1] - o[2]) <= 1);
  const spread = p => Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2]);
  const dull = lin(0.22, 0.2, 0.18), vivid = lin(0.5, 0.05, 0.02);
  const gainDull = spread(developLinear(dull, 1, D({ vibrance: 80 }), { base: 'image' })) / spread(developLinear(dull, 1, D(), { base: 'image' }));
  const gainVivid = spread(developLinear(vivid, 1, D({ vibrance: 80 }), { base: 'image' })) / spread(developLinear(vivid, 1, D(), { base: 'image' }));
  assert.ok(gainDull > gainVivid);
});

test('output stays monotonic in luminance under strong settings', () => {
  const n = 400, src = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) src.fill((i / n) ** 2 * 3, i * 3, i * 3 + 3);
  for (const d of [D(), D({ shadows: 100, highlights: -100, contrast: 100 }), D({ shadows: -100, highlights: 100, blacks: 100, whites: -100, contrast: -100 }), D({ exposure: -2, whites: 100, blacks: -100 })]) {
    for (const base of ['image', 'raw']) {
      const out = developLinear(src, n, d, { base });
      for (let i = 1; i < n; i++) assert.ok(out[i * 4] >= out[(i - 1) * 4], `${JSON.stringify(d)} ${base} at ${i}`);
    }
  }
});

test('raw base curve adds a little contrast', () => {
  const lo = toLin(0.25), hi = toLin(0.75);
  const img2 = developLinear(lin(lo, lo, lo, hi, hi, hi), 2, D(), { base: 'image' });
  const raw = developLinear(lin(lo, lo, lo, hi, hi, hi), 2, D(), { base: 'raw' });
  assert.ok(raw[4] - raw[0] > img2[4] - img2[0]);
});

test('sharpen raises edge contrast, noise lowers grain, zeros do nothing', () => {
  const edge = () => img(20, 20, x => (x < 10 ? [80, 80, 80] : [170, 170, 170]));
  const a = edge(), before = a.data.slice();
  sharpenNoise(a, { sharpen: 0, noise: 0 }, 1);
  assert.deepEqual(a.data, before);
  sharpenNoise(a, { sharpen: 100, noise: 0 }, 1);
  const row = 10 * 20 * 4;
  assert.ok(a.data[row + 9 * 4] < 80 && a.data[row + 10 * 4] > 170, `${a.data[row + 9 * 4]} ${a.data[row + 10 * 4]}`);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const noisy = img(32, 32, () => { const v = 128 + (rnd() - 0.5) * 60; return [v + (rnd() - 0.5) * 40, v, v - (rnd() - 0.5) * 40]; });
  const varOf = d => { let s = 0, s2 = 0, n = 0; for (let i = 0; i < d.length; i += 4) { const v = d[i] - d[i + 2]; s += v; s2 += v * v; n++; } return s2 / n - (s / n) ** 2; };
  const v0 = varOf(noisy.data);
  sharpenNoise(noisy, { sharpen: 0, noise: 100 }, 1);
  assert.ok(varOf(noisy.data) < v0 * 0.5);
});

test('downscaleLinear averages blocks into a Float32 image', async () => {
  const { downscaleLinear } = await import('../public/js/core/develop-raw.js');
  const w = 4, h = 2, d = new Uint16Array(w * h * 3);
  for (let i = 0; i < w * h; i++) d.fill(i < 4 ? 65535 : 0, i * 3, i * 3 + 3); // top row white, bottom black
  const o = downscaleLinear(d, w, h, 2);
  assert.deepEqual([o.w, o.h], [2, 1]);
  assert.ok(o.data instanceof Float32Array);
  assert.ok(Math.abs(o.data[0] - 0.5) < 1e-6);
  const same = downscaleLinear(d, w, h, 0);
  assert.deepEqual([same.w, same.h], [4, 2]);
  assert.equal(same.data, d);
});
