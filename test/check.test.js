import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer } from './server-helper.js';
import { MODELS, LAYOUT_MODEL } from '../config.js';

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
const post = (base, path, b) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
const gem = MODELS.filter(m => m.provider === 'gemini');

test('check gemini: lists which configured models exist and suggests image models', async () => {
  const calls = [];
  const names = [gem[0].model, LAYOUT_MODEL, 'some-new-image-model'].map(n => ({ name: `models/${n}` }));
  const fetchImpl = async (url, opts) => { calls.push({ url, headers: opts?.headers }); return json({ models: names }); };
  await withServer({ env: { GEMINI_API_KEY: 'k' }, fetchImpl }, async base => {
    const r = await (await post(base, '/api/check', { provider: 'gemini' })).json();
    assert.equal(r.ok, true);
    assert.equal(r.models.find(m => m.model === gem[0].model).found, true);
    assert.equal(r.models.find(m => m.model === LAYOUT_MODEL).found, true);
    if (gem[1]) assert.equal(r.models.find(m => m.model === gem[1].model).found, false);
    assert.ok(r.suggest.includes('some-new-image-model'));
  });
  assert.match(calls[0].url, /generativelanguage\.googleapis\.com\/v1beta\/models/);
  assert.equal(calls[0].headers['x-goog-api-key'], 'k');
});

test('check: a rejected key and a missing key are reported plainly', async () => {
  const fetchImpl = async () => json({ error: { message: 'API key not valid' } }, 400);
  await withServer({ env: { GEMINI_API_KEY: 'bad' }, fetchImpl }, async base => {
    const r = await (await post(base, '/api/check', { provider: 'gemini' })).json();
    assert.equal(r.ok, false); assert.match(r.error, /API key not valid/);
  });
  await withServer({ env: {}, fetchImpl }, async base => {
    const r = await (await post(base, '/api/check', { provider: 'openai' })).json();
    assert.equal(r.ok, false); assert.match(r.error, /Tiada API key/);
  });
});

test('config reports the app version', async () => {
  await withServer({ env: {} }, async base => {
    const c = await (await fetch(base + '/api/config')).json();
    assert.match(c.version, /^\d+\.\d+\.\d+$/);
  });
});
