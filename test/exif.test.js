import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readCaptureTime, photoTime } from '../public/js/core/exif.js';

const buf = f => { const b = readFileSync(new URL(`./fixtures/exif/${f}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };

test('reads DateTimeOriginal, little-endian', () => {
  assert.equal(readCaptureTime(buf('intel.jpg')), Date.UTC(2026, 4, 1, 14, 30, 5));
});
test('reads DateTimeOriginal, big-endian', () => {
  assert.equal(readCaptureTime(buf('motorola.jpg')), Date.UTC(2026, 4, 1, 9, 15, 0));
});
test('no EXIF, PNG and garbage give null', () => {
  assert.equal(readCaptureTime(buf('none.jpg')), null);
  assert.equal(readCaptureTime(buf('plain.png')), null);
  assert.equal(readCaptureTime(new Uint8Array([1, 2, 3]).buffer), null);
});
test('photoTime falls back to lastModified then added', () => {
  assert.equal(photoTime({ time: 5, lastModified: 9, added: 1 }), 5);
  assert.equal(photoTime({ time: null, lastModified: 9, added: 1 }), 9);
  assert.equal(photoTime({ added: 1 }), 1);
});

test('readExif reads camera, lens and exposure', async () => {
  const { readExif, formatInfo } = await import('../public/js/core/exif.js');
  const buf = readFileSync(new URL('./fixtures/exif/full.jpg', import.meta.url));
  const m = readExif(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
  assert.equal(m.make, 'NIKON CORPORATION');
  assert.equal(m.model, 'NIKON Z 6_2');
  assert.equal(m.lens, 'NIKKOR Z 85mm f/1.8 S');
  assert.equal(m.iso, 800);
  assert.ok(Math.abs(m.shutter - 1 / 200) < 1e-9);
  assert.equal(m.aperture, 2.8);
  assert.equal(m.focal, 85);
  assert.equal(m.time, Date.UTC(2026, 11, 12, 14, 5, 30));
  const f = formatInfo(m);
  assert.equal(f.camera, 'Nikon Z 6_2');
  assert.equal(f.lens, 'NIKKOR Z 85mm f/1.8 S');
  assert.equal(f.exposure, 'ISO 800 · 1/200 s · f/2.8 · 85 mm');
});

test('readExif on files without EXIF gives nulls, formatInfo gives dashes', async () => {
  const { readExif, formatInfo } = await import('../public/js/core/exif.js');
  const buf = readFileSync(new URL('./fixtures/exif/none.jpg', import.meta.url));
  const m = readExif(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
  assert.deepEqual(m, { make: null, model: null, lens: null, iso: null, shutter: null, aperture: null, focal: null, time: null });
  assert.deepEqual(formatInfo(m), { camera: '–', lens: '–', exposure: '–' });
  assert.deepEqual(formatInfo(undefined), { camera: '–', lens: '–', exposure: '–' });
  assert.equal(formatInfo({ make: 'Canon', model: 'Canon EOS R6', shutter: 2.5, aperture: 4, iso: null }).exposure, '2.5 s · f/4');
  assert.equal(formatInfo({ make: 'SONY', model: 'ILCE-7M4' }).camera, 'Sony ILCE-7M4');
});

test('imageSize reads JPEG/PNG size from the header, turned by the EXIF orientation', async () => {
  const { imageSize } = await import('../public/js/core/exif.js');
  const buf = f => { const b = readFileSync(new URL(`./fixtures/${f}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
  assert.deepEqual(imageSize(buf('face.jpg')), { w: 512, h: 512 });
  assert.deepEqual(imageSize(buf('portrait-orient6.jpg')), { w: 200, h: 300 });
  assert.deepEqual(imageSize(buf('exif/plain.png')), { w: 40, h: 30 });
  assert.equal(imageSize(new ArrayBuffer(8)), null);
});
