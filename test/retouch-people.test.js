import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reduceShine, healBlemish, personSettings, retouchGroups, hasRetouch } from '../public/js/core/retouch.js';
import { renderPixels } from '../public/js/core/render.js';
import { makeImg } from './helpers.js';

const SKIN = [200, 150, 120];
const full = (w, h) => new Float32Array(w * h).fill(1);
const at = (img, x, y) => [...img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 3)];

test('reduceShine pulls a shiny spot on skin towards the skin around it', () => {
  const img = makeImg(80, 80, (x, y) => ((x - 40) ** 2 + (y - 40) ** 2 < 36 ? [250, 240, 232] : SKIN));
  const untouched = at(img, 10, 10);
  reduceShine(img, full(80, 80), 80, 4);
  const c = at(img, 40, 40);
  assert.ok(c[0] < 235 && c[2] < 215, `shine reduced: ${c}`);
  assert.deepEqual(at(img, 10, 10), untouched, 'plain skin unchanged');
  const zero = makeImg(80, 80, (x, y) => ((x - 40) ** 2 + (y - 40) ** 2 < 36 ? [250, 240, 232] : SKIN));
  const before = zero.data.slice(); reduceShine(zero, full(80, 80), 0, 4);
  assert.deepEqual(zero.data, before);
});

test('healBlemish lifts a small dark red spot and leaves smooth skin alone', () => {
  const img = makeImg(80, 80, (x, y) => ((x - 40) ** 2 + (y - 40) ** 2 < 5 ? [150, 80, 70] : SKIN));
  healBlemish(img, full(80, 80), 100, 4);
  const c = at(img, 40, 40);
  assert.ok(c[1] > 120, `spot healed: ${c}`);
  assert.deepEqual(at(img, 10, 10), SKIN);
});

test('personSettings: per-face overrides, off, and the shared values', () => {
  const r = { smooth: 40, detail: 60, shine: 0, blemish: 0, people: [null, { on: false }, { smooth: 10, shine: 50 }] };
  assert.deepEqual(personSettings(r, 0), { smooth: 40, detail: 60, shine: 0, blemish: 0, area: 100 });
  assert.equal(personSettings(r, 1), null);
  assert.deepEqual(personSettings(r, 2), { smooth: 10, detail: 60, shine: 50, blemish: 0, area: 100 });
  assert.equal(personSettings({ smooth: 10, area: 140 }, 0).area, 140);
  assert.equal(personSettings({ smooth: 0, detail: 50 }, 0), null, 'nothing to do');
  assert.ok(hasRetouch(r)); assert.ok(!hasRetouch({ smooth: 0 })); assert.ok(!hasRetouch(null));
  assert.ok(hasRetouch({ smooth: 0, people: [{ blemish: 30 }] }));
});

test('retouchGroups: faces with the same settings share one pass', () => {
  const r = { smooth: 40, detail: 50, people: [null, null, { smooth: 10 }, { on: false }] };
  const g = retouchGroups(r, 4);
  assert.equal(g.length, 2);
  assert.deepEqual(g.map(x => x.faces), [[0, 1], [2]]);
});

test('renderPixels retouches only the chosen face', () => {
  const sq = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const faces = [{ oval: sq(0.05, 0.1, 0.45, 0.9), exclude: [] }, { oval: sq(0.55, 0.1, 0.95, 0.9), exclude: [] }];
  const spot = (x, y) => ((x - 25) ** 2 + (y - 50) ** 2 < 5 || (x - 75) ** 2 + (y - 50) ** 2 < 5 ? [150, 80, 70] : SKIN);
  const img = makeImg(100, 100, spot);
  renderPixels(img, { retouch: { smooth: 0, detail: 50, blemish: 100, people: [{ on: false }, null] }, faces });
  assert.ok(at(img, 25, 50)[1] < 100, 'face 1 left as it was');
  assert.ok(at(img, 75, 50)[1] > 120, 'face 2 healed');
});
