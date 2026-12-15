import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statsOf, matchStep, applyMatch } from '../public/js/core/match.js';
import { developImageData, DEVELOP_DEFAULTS } from '../public/js/core/develop-raw.js';

// a scene with a range of tones and some colour
const scene = () => {
  const w = 64, h = 48, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, v = 40 + (x / w) * 160;
    data[i] = v * (y < 24 ? 1.1 : 0.9); data[i + 1] = v; data[i + 2] = v * (y < 24 ? 0.85 : 1.05); data[i + 3] = 255;
  }
  return { width: w, height: h, data };
};
const D = o => ({ ...DEVELOP_DEFAULTS, ...o });
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test('same photo: nothing to change', () => {
  const s = statsOf(scene());
  const m = matchStep(s, s);
  near(m.exposure, 0, 1e-6, 'ev'); near(m.temp, 0, 1e-6, 'temp'); near(m.tint, 0, 1e-6, 'tint');
});

test('a darker photo gets about +1 EV', () => {
  const ref = scene(), dark = scene();
  developImageData(dark, D({ exposure: -1 }));
  const m = matchStep(statsOf(ref), statsOf(dark));
  near(m.exposure, 1, 0.15, 'ev');
  near(m.temp, 0, 3, 'temp');
});

test('a warm cast is undone with Temp, a magenta cast with Tint', () => {
  const ref = scene(), warm = scene();
  developImageData(warm, D({ temp: 30 }));
  const m = matchStep(statsOf(ref), statsOf(warm));
  near(m.temp, -30, 5, 'temp'); near(m.tint, 0, 6, 'tint');
  const mag = scene(); developImageData(mag, D({ tint: 40 }));
  const m2 = matchStep(statsOf(ref), statsOf(mag));
  near(m2.tint, -40, 8, 'tint');
});

test('skin tone is used when both photos have faces', () => {
  const face = [{ oval: [[0.4, 0.1], [0.6, 0.1], [0.6, 0.4], [0.4, 0.4]] }];
  const ref = scene(), tgt = scene();
  developImageData(tgt, D({ temp: -25 }));
  const s = statsOf(ref, face), t = statsOf(tgt, face);
  assert.ok(s.skin && t.skin);
  near(matchStep(s, t).temp, 25, 6, 'temp from skin');
  assert.equal(statsOf(ref).skin, null);
});

test('applyMatch adds to the develop and clamps to slider ranges', () => {
  assert.deepEqual(applyMatch(D({ exposure: 0.5, temp: 90 }), { exposure: 0.3, temp: 30, tint: -5 }),
    D({ exposure: 0.8, temp: 100, tint: -5 }));
  assert.equal(applyMatch(null, { exposure: 9, temp: 0, tint: 0 }).exposure, 5);
});
