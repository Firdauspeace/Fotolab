import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withServer } from './server-helper.js';
import { loadEnv } from '../server/env.js';


test('config enables only models whose key is present', async () => {
  await withServer({ env: { GEMINI_API_KEY: 'x' } }, async base => {
    const { models } = await (await fetch(base + '/api/config')).json();
    const byId = Object.fromEntries(models.map(m => [m.id, m]));
    assert.equal(byId['nano-banana'].enabled, true);
    assert.equal(byId['nano-banana-pro'].enabled, true);
    assert.equal(byId['flux-fill'].enabled, false);
  });
});

test('serves index.html', async () => {
  await withServer({ env: {} }, async base => {
    const r = await fetch(base + '/');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /text\/html/);
  });
});

test('blocks path traversal', async () => {
  await withServer({ env: {} }, async base => {
    const r = await fetch(base + '/%2e%2e/package.json');
    assert.equal(r.status, 404);
  });
});

test('loadEnv parses KEY=VALUE with comments and quotes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'env'));
  const p = join(dir, '.env');
  writeFileSync(p, 'A=1\n# c\nB="two"\n');
  assert.deepEqual(loadEnv(p), { A: '1', B: 'two' });
  assert.deepEqual(loadEnv(join(dir, 'nope')), {});
});

test('downloads the cut-out model once, then serves it; unknown models are 404', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'models'));
  let calls = 0;
  const fetchImpl = async url => { calls++; assert.match(String(url), /selfie_multiclass/); return new Response(new Uint8Array([1, 2, 3])); };
  await withServer({ env: {}, modelsDir: dir, fetchImpl }, async base => {
    for (let i = 0; i < 2; i++) {
      const r = await fetch(base + '/models/selfie_multiclass.tflite');
      assert.equal(r.status, 200);
      assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [1, 2, 3]);
    }
    assert.equal(calls, 1);
    assert.equal((await fetch(base + '/models/other.tflite')).status, 404);
  });
});
