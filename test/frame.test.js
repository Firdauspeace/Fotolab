import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RATIOS, cropFrame, expandFrame, moveFrame, isExpand, frameAspect, mapFaces, framedSize } from '../public/js/core/frame.js';

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} vs ${b}`);
const face = (x, y, w, h) => ({ oval: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], exclude: [] });

test('ratios offered', () => {
  assert.deepEqual(RATIOS.map(r => r[0]), ['Asal', '1:1', '4:5', '2:3', '3:2', '16:9']);
  assert.equal(RATIOS[0][1], null);
});

test('crop 1:1 of a 3:2 photo is centred and full height', () => {
  const f = cropFrame(1.5, 1, []);
  near(f.w, 2 / 3, 'w'); near(f.h, 1, 'h'); near(f.x, 1 / 6, 'x'); near(f.y, 0, 'y');
  near(frameAspect(1.5, f), 1, 'aspect');
});

test('crop follows the face and keeps it inside', () => {
  const f = cropFrame(1.5, 1, [face(0.8, 0.3, 0.1, 0.15)]);
  assert.ok(f.x <= 0.8 && f.x + f.w >= 0.9, JSON.stringify(f));
  near(f.x + f.w, 1, 'clamped right');
});

test('size shrinks around the same centre, stays inside', () => {
  const a = cropFrame(1.5, 1, []), b = cropFrame(1.5, 1, [], 0.5);
  near(b.w, a.w / 2, 'w'); near(b.x + b.w / 2, a.x + a.w / 2, 'cx'); near(frameAspect(1.5, b), 1, 'aspect');
  const c = cropFrame(1.5, 1, [face(0.95, 0.9, 0.04, 0.08)], 0.4);
  assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= 1 + 1e-9 && c.y + c.h <= 1 + 1e-9);
});

test('expand a 3:2 photo to 2:3 adds space above and below', () => {
  const f = expandFrame(1.5, 2 / 3);
  near(f.w, 1, 'w'); near(f.h, 2.25, 'h'); near(f.y, -0.625, 'y centred'); near(f.x, 0, 'x');
  assert.equal(isExpand(f), true);
  near(frameAspect(1.5, f), 2 / 3, 'aspect');
  near(expandFrame(1.5, 2 / 3, 0).y, 0, 'photo at the top');
  near(expandFrame(1.5, 2 / 3, 1).y, -1.25, 'photo at the bottom');
});

test('expand to the same ratio needs nothing', () => {
  assert.deepEqual(expandFrame(1.5, 1.5), { x: 0, y: 0, w: 1, h: 1 });
  assert.equal(isExpand({ x: 0, y: 0, w: 1, h: 1 }), false);
});

test('moveFrame keeps a crop inside the photo and an expand around it', () => {
  const c = moveFrame(cropFrame(1.5, 1, []), 0.9, 0);
  near(c.x + c.w, 1, 'crop clamped');
  const e = moveFrame(expandFrame(1.5, 2 / 3), 0, 5);
  near(e.y, 0, 'expand clamped: photo top at frame top');
  const e2 = moveFrame(expandFrame(1.5, 2 / 3), 0, -5);
  near(e2.y, -1.25, 'photo bottom at frame bottom');
});

test('faces map into frame coordinates', () => {
  const [f] = mapFaces([face(0.5, 0.5, 0.1, 0.1)], { x: 0.25, y: 0.25, w: 0.5, h: 0.5 });
  near(f.oval[0][0], 0.5, 'x'); near(f.oval[2][0], 0.7, 'x2');
  assert.deepEqual(mapFaces(null, { x: 0, y: 0, w: 1, h: 1 }), []);
});

test('framedSize: pixel size of the output, limited by maxSide', () => {
  assert.deepEqual(framedSize(3000, 2000, null, 0), { w: 3000, h: 2000, s: 1 });
  assert.deepEqual(framedSize(3000, 2000, { x: 0, y: -0.625, w: 1, h: 2.25 }, 0), { w: 3000, h: 4500, s: 1 });
  const r = framedSize(3000, 2000, { x: 0, y: -0.625, w: 1, h: 2.25 }, 900);
  assert.deepEqual([r.w, r.h], [600, 900]); near(r.s, 0.2, 's');
});

test('blendOriginal: original pixels are exact away from expanded edges, feathered at them', async () => {
  const { blendOriginal } = await import('../public/js/core/frame.js');
  const mk = (w, h, v) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(v) });
  const out = mk(10, 20, 0), orig = mk(10, 10, 200);
  blendOriginal(out, orig, 0, 5, 4, { l: false, t: true, r: false, b: true });
  const at = (x, y) => out.data[(y * 10 + x) * 4];
  assert.equal(at(5, 0), 0, 'above the photo: AI');
  assert.equal(at(5, 10), 200, 'middle of the photo: exact original');
  assert.ok(at(5, 5) > 0 && at(5, 5) < 200, `top edge feathered: ${at(5, 5)}`);
  assert.equal(at(0, 10), 200, 'left edge not expanded: no feather');
});

test('rotateFill: scale so a rotated photo covers its own box', async () => {
  const { rotateFill } = await import('../public/js/core/frame.js');
  assert.equal(rotateFill(300, 200, 0), 1);
  const s = rotateFill(300, 200, 10), t = (10 * Math.PI) / 180;
  near(s, Math.max((300 * Math.cos(t) + 200 * Math.sin(t)) / 300, (300 * Math.sin(t) + 200 * Math.cos(t)) / 200), 's');
  near(rotateFill(300, 200, -10), s, 'symmetric');
});
