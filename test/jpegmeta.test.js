import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setJpegMeta, readDpi } from '../public/js/core/jpegmeta.js';
import { readExif } from '../public/js/core/exif.js';

const face = new Uint8Array(readFileSync(new URL('./fixtures/face.jpg', import.meta.url)));
const ab = u8 => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
const meta = { make: 'Canon', model: 'Canon EOS R6', lens: 'RF24-70mm F2.8 L IS USM', iso: 1600, shutter: 1 / 160, aperture: 2.8, focal: 50, time: Date.UTC(2026, 11, 12, 20, 15, 3) };

test('DPI goes into the JFIF header', () => {
  const out = setJpegMeta(face, { dpi: 300 });
  assert.equal(readDpi(out), 300);
  assert.equal(out[0], 0xff); assert.equal(out[1], 0xd8);
  assert.equal(readDpi(setJpegMeta(face, { dpi: 72 })), 72);
});

test('camera EXIF is written and reads back', () => {
  const out = setJpegMeta(face, { dpi: 240, exif: meta });
  assert.deepEqual(readExif(ab(out)), meta);
  assert.equal(readDpi(out), 240);
});

test('without EXIF no camera info is left; image data is kept intact', () => {
  const withExif = setJpegMeta(face, { dpi: 300, exif: meta });
  const out = setJpegMeta(withExif, { dpi: 300, exif: null });
  assert.equal(readExif(ab(out)).model, null);
  const sos = b => { for (let i = 0; i < b.length - 1; i++) if (b[i] === 0xff && b[i + 1] === 0xda) return i; return -1; };
  assert.deepEqual(out.slice(sos(out)), face.slice(sos(face)));
});

test('partial metadata: only what is known', () => {
  const out = setJpegMeta(face, { dpi: 300, exif: { make: 'SONY', model: 'ILCE-7M4', iso: null, shutter: 2.5 } });
  const m = readExif(ab(out));
  assert.equal(m.model, 'ILCE-7M4'); assert.equal(m.shutter, 2.5); assert.equal(m.iso, null); assert.equal(m.lens, null);
});

test('an ICC profile goes in as APP2 and reads back', async () => {
  const { buildIcc } = await import('../public/js/core/print/icc.js');
  const { readIcc } = await import('../public/js/core/jpegmeta.js');
  const icc = buildIcc('adobe');
  const out = setJpegMeta(face, { dpi: 300, icc });
  assert.deepEqual(readIcc(out), icc);
  assert.equal(readDpi(out), 300);
  assert.equal(readIcc(setJpegMeta(out, { dpi: 300, icc: buildIcc('srgb') })).length, buildIcc('srgb').length, 'replaced, not doubled');
});
