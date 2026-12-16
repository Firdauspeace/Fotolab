import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeTiff, pngMeta, sharpenFor } from '../public/js/core/filewrite.js';
import { outSize, outNames } from '../public/js/core/export-opts.js';

const img = (W, H, f) => { const d = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) d.set([...f(i % W, (i / W) | 0), 255], i * 4); return { width: W, height: H, data: d }; };

test('TIFF: header, size, DPI, artist and pixels where the tags say', () => {
  const t = writeTiff(img(3, 2, (x, y) => [x * 50, y * 100, 7]), { dpi: 300, artist: 'Firdaus', copyright: '© 2026', icc: new Uint8Array(20).fill(9) });
  const dv = new DataView(t.buffer), ifd = dv.getUint32(4, true), n = dv.getUint16(ifd, true), tags = {};
  assert.deepEqual([...t.slice(0, 4)], [0x49, 0x49, 42, 0]);
  for (let i = 0; i < n; i++) { const p = ifd + 2 + i * 12; tags[dv.getUint16(p, true)] = { type: dv.getUint16(p + 2, true), count: dv.getUint32(p + 4, true), v: dv.getUint32(p + 8, true) }; }
  assert.equal(tags[256].v, 3); assert.equal(tags[257].v, 2); assert.equal(tags[277].v & 0xffff, 3);
  const off = tags[273].v; assert.deepEqual([...t.slice(off, off + 6)], [0, 0, 7, 50, 0, 7]);
  assert.equal(dv.getUint32(tags[282].v, true), 300);
  assert.equal(new TextDecoder().decode(t.slice(tags[315].v, tags[315].v + tags[315].count - 1)), 'Firdaus');
  assert.equal(tags[34675].count, 20);
  const keys = Object.keys(tags).map(Number); assert.deepEqual(keys, [...keys].sort((a, b) => a - b), 'tags in order');
});
test('PNG: pHYs and text chunks go right after the header', () => {
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, ...new Array(17).fill(0), 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);
  const out = pngMeta(png, { dpi: 300, copyright: 'FotoLab' }), s = new TextDecoder('latin1').decode(out);
  assert.equal(s.indexOf('pHYs'), 33 + 4); assert.ok(s.includes('Copyright\0FotoLab')); assert.ok(s.endsWith(new TextDecoder('latin1').decode(png.slice(33))));
  const dv = new DataView(out.buffer); assert.equal(dv.getUint32(41), Math.round(300 / 0.0254));
});
test('output sharpening makes an edge crisper, more for High', () => {
  const edge = () => img(20, 4, x => (x < 10 ? [100, 100, 100] : [150, 150, 150]));
  const a = sharpenFor(edge(), 'screen', 'low'), b = sharpenFor(edge(), 'screen', 'high');
  const at = (m, x) => m.data[(1 * 20 + x) * 4];
  assert.ok(at(a, 9) < 100 && at(a, 10) > 150, 'overshoot at the edge');
  assert.ok(at(b, 9) < at(a, 9) && at(b, 10) > at(a, 10), 'stronger for high');
  assert.equal(at(a, 2), 100, 'flat areas untouched');
});
test('sizes: short edge, megapixels, enlarge when allowed; file extension by format', () => {
  assert.deepEqual([outSize(6000, 4000, { size: 'short', short: 1080 }).w, outSize(6000, 4000, { size: 'short', short: 1080 }).h], [1620, 1080]);
  const mp = outSize(6000, 4000, { size: 'mp', mp: 6 }); assert.ok(Math.abs(mp.w * mp.h - 6e6) < 6e4);
  assert.equal(outSize(1000, 800, { size: 'long', long: 2000 }).upscale, true);
  const big = outSize(1000, 800, { size: 'long', long: 2000, enlarge: true }); assert.deepEqual([big.w, big.h, big.enlarged], [2000, 1600, true]);
  assert.deepEqual(outNames(['a.CR3', 'b.jpg'], { naming: 'keep', suffix: '', format: 'tiff' }), ['a.tif', 'b.tif']);
});
