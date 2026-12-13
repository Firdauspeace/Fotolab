import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../server.js';
import { loadEnv } from '../server/env.js';

export async function withServer(opts, fn) {
  const srv = createServer(opts);
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try { return await fn(base); } finally { srv.close(); }
}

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
