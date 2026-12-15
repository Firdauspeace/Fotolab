import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colourLut, hasMix, hasGrading, clarity, texture, dehaze, grain, postVignette } from '../public/js/core/effects.js';
import { applyLut } from '../public/js/core/lut.js';
import { makeImg } from './helpers.js';

const at = (img, x, y) => [...img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 3)];
const dev = img => { let s = 0, s2 = 0, n = 0; for (let i = 0; i < img.data.length; i += 4) { s += img.data[i]; s2 += img.data[i] ** 2; n++; } return Math.sqrt(s2 / n - (s / n) ** 2); };
const spread = img => { let lo = 255, hi = 0; for (let i = 0; i < img.data.length; i += 4) { lo = Math.min(lo, img.data[i]); hi = Math.max(hi, img.data[i]); } return hi - lo; };

test('colour mixer: blue saturation -100 greys blues only; grading tints shadows', () => {
  assert.equal(colourLut({}), null);
  assert.ok(hasMix({ hsl: { sat: { Blue: -100 } } })); assert.ok(!hasMix({ hsl: { sat: {} } }));
  const lut = colourLut({ hsl: { sat: { Blue: -100 } } });
  const img = { width: 2, height: 1, data: Uint8ClampedArray.from([40, 80, 220, 255, 220, 60, 40, 255]) };
  applyLut(img, lut);
  const [r, g, b] = at(img, 0, 0); assert.ok(Math.max(r, g, b) - Math.min(r, g, b) < 40, `blue greyed: ${[r, g, b]}`);
  assert.ok(img.data[4] > img.data[6] + 120, 'red kept');
  assert.ok(hasGrading({ grading: { shadowSat: 50 } }));
  const g2 = { width: 1, height: 1, data: Uint8ClampedArray.from([40, 40, 40, 255]) };
  applyLut(g2, colourLut({ grading: { shadowHue: 240, shadowSat: 100 } }));
  assert.ok(g2.data[2] > g2.data[0] + 5, `shadows go blue: ${[...g2.data]}`);
});

test('clarity and texture raise local contrast; negative softens', () => {
  const stripes = () => makeImg(60, 60, x => (Math.floor(x / 6) % 2 ? [150, 150, 150] : [110, 110, 110]));
  const a = stripes(); texture(a, 100); assert.ok(spread(a) > 40 + 5);
  const b = stripes(); clarity(b, 100); assert.ok(spread(b) > 40 + 5);
  const c = stripes(); texture(c, -100); assert.ok(dev(c) < dev(stripes()));
  const z = stripes(), before = z.data.slice(); clarity(z, 0); texture(z, 0); assert.deepEqual(z.data, before);
});

test('dehaze adds contrast to a hazy picture; negative adds haze', () => {
  const hazy = () => makeImg(40, 40, x => (x < 20 ? [170, 175, 180] : [200, 205, 210]));
  const a = hazy(); dehaze(a, 80); assert.ok(at(a, 5, 5)[0] < 160, `${at(a, 5, 5)}`);
  const b = hazy(); dehaze(b, -80); assert.ok(at(b, 5, 5)[0] > 175);
});

test('grain adds noise (same each time), vignette darkens corners not the centre', () => {
  const flat = () => makeImg(50, 50, [128, 128, 128]);
  const a = flat(); grain(a, 60, 20, 7); assert.ok(spread(a) > 10);
  const b = flat(); grain(b, 60, 20, 7); assert.deepEqual(a.data, b.data);
  const v = flat(); postVignette(v, -100);
  assert.deepEqual(at(v, 25, 25), [128, 128, 128]); assert.ok(at(v, 0, 0)[0] < 60);
  const l = flat(); postVignette(l, 100); assert.ok(at(l, 0, 0)[0] > 200);
});
