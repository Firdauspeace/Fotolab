import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { withServer } from './server-helper.js';

const fx = f => fileURLToPath(new URL(`./fixtures/${f}`, import.meta.url));
const H = { 'x-fotolab': '1' };
const get = (base, p, headers = H) => fetch(`${base}/api/file?path=${encodeURIComponent(p)}`, { headers });

test('/api/file serves an original image by absolute path', async () => {
  await withServer({ settingsPath: null }, async base => {
    const r = await get(base, fx('tiny.dng'));
    assert.equal(r.status, 200);
    assert.deepEqual(Buffer.from(await r.arrayBuffer()), readFileSync(fx('tiny.dng')));
    assert.equal((await get(base, fx('face.jpg'))).status, 200);
  });
});

test('/api/file refuses relative, non-image, dot-dot, missing and header-less requests', async () => {
  await withServer({ settingsPath: null }, async base => {
    assert.equal((await get(base, 'test/fixtures/face.jpg')).status, 400);
    assert.equal((await get(base, fx('sample.xmp'))).status, 400);
    assert.equal((await get(base, fileURLToPath(new URL('../package.json', import.meta.url)))).status, 400);
    assert.equal((await get(base, fx('../fixtures/face.jpg').replace('fixtures/../', ''))).status, 200);
    assert.equal((await get(base, fx('exif') + '/../face.jpg')).status, 400);
    assert.equal((await get(base, fx('nope.CR3'))).status, 404);
    assert.equal((await get(base, fx('face.jpg'), {})).status, 403);
    assert.equal((await fetch(`${base}/api/file`, { headers: H })).status, 400);
  });
});

test('rawErrorText names the file, the camera and suggests DNG', async () => {
  const { rawErrorText } = await import('../public/js/core/rawfiles.js');
  const t = rawErrorText('IMG_0001.CR3', new Error('Unsupported file format or not RAW file'), 'Canon EOS R50');
  assert.match(t, /IMG_0001\.CR3/);
  assert.match(t, /Canon EOS R50/);
  assert.match(t, /DNG/);
  assert.doesNotMatch(rawErrorText('a.NEF', new Error('x')), /undefined|null/);
  assert.match(rawErrorText('a.NEF', new Error('Cannot allocate memory')), /memori/i);
});

test('/api/exists tells which originals are still there', async () => {
  await withServer({ settingsPath: null }, async base => {
    const r = await fetch(`${base}/api/exists`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ paths: [fx('face.jpg'), fx('nope.jpg'), fx('sample.xmp'), 'relative/a.jpg'] }) });
    assert.deepEqual((await r.json()).exists, [true, false, false, false]);
  });
});
