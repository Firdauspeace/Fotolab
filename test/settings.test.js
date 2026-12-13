import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withServer } from './server-helper.js';

const post = (base, body) => fetch(base + '/api/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('saving a key enables its models and persists to disk', async () => {
  const settingsPath = join(mkdtempSync(join(tmpdir(), 'set')), 'settings.json');
  await withServer({ env: {}, settingsPath }, async base => {
    assert.equal((await post(base, { geminiKey: 'AIza-secret' })).status, 200);
    const { models } = await (await fetch(base + '/api/config')).json();
    assert.equal(models.find(m => m.id === 'nano-banana').enabled, true);
    assert.equal(models.find(m => m.id === 'flux-fill').enabled, false);
  });
  assert.equal(JSON.parse(readFileSync(settingsPath, 'utf8')).GEMINI_API_KEY, 'AIza-secret');
  // a new server picks it up from disk
  await withServer({ env: {}, settingsPath }, async base => {
    assert.deepEqual(await (await fetch(base + '/api/settings')).json(), { gemini: true, fal: false });
  });
});

test('settings never return the key text', async () => {
  const settingsPath = join(mkdtempSync(join(tmpdir(), 'set')), 'settings.json');
  await withServer({ env: {}, settingsPath }, async base => {
    await post(base, { falKey: 'fal-secret-123' });
    const txt = await (await fetch(base + '/api/settings')).text();
    assert.ok(!txt.includes('fal-secret'));
    assert.deepEqual(JSON.parse(txt), { gemini: false, fal: true });
  });
});

test('empty string clears a key, omitted key is kept', async () => {
  const settingsPath = join(mkdtempSync(join(tmpdir(), 'set')), 'settings.json');
  await withServer({ env: {}, settingsPath }, async base => {
    await post(base, { geminiKey: 'a', falKey: 'b' });
    await post(base, { geminiKey: '' });
    assert.deepEqual(await (await fetch(base + '/api/settings')).json(), { gemini: false, fal: true });
  });
});

test('without settingsPath, saving is refused', async () => {
  await withServer({ env: {} }, async base => {
    assert.equal((await post(base, { geminiKey: 'x' })).status, 400);
  });
});
