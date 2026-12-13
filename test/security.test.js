import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withServer } from './server-helper.js';

const settingsPath = () => join(mkdtempSync(join(tmpdir(), 'sec')), 'settings.json');

test('a web page from another site cannot change settings (simple text/plain POST)', async () => {
  await withServer({ env: {}, settingsPath: settingsPath() }, async base => {
    const r = await fetch(base + '/api/settings', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{"geminiKey":"evil"}' });
    assert.equal(r.status, 415);
    assert.deepEqual(await (await fetch(base + '/api/settings')).json(), { gemini: false, fal: false });
  });
});

test('requests carrying a foreign Origin are refused on /api', async () => {
  await withServer({ env: { GEMINI_API_KEY: 'k' }, settingsPath: settingsPath() }, async base => {
    const r = await fetch(base + '/api/fill', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: '{}' });
    assert.equal(r.status, 403);
  });
});

test('the app origin and the electron scheme are allowed', async () => {
  await withServer({ env: {}, settingsPath: settingsPath() }, async base => {
    for (const origin of [base, 'fotolab://app']) {
      const r = await fetch(base + '/api/settings', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: '{"falKey":"x"}' });
      assert.equal(r.status, 200, origin);
    }
  });
});

test('DNS-rebinding style Host header is refused on /api', async () => {
  await withServer({ env: {} }, async base => {
    const { request } = await import('node:http');
    const status = await new Promise((res, rej) => {
      const u = new URL(base + '/api/config');
      request({ host: u.hostname, port: u.port, path: u.pathname, headers: { host: 'evil.example:80' } }, r => res(r.statusCode)).on('error', rej).end();
    });
    assert.equal(status, 403);
  });
});
