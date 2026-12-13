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
