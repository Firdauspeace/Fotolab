import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer } from './server-helper.js';

const PNG = Buffer.from('fakepng').toString('base64');
const body = (modelId, extra = {}) => JSON.stringify({ modelId, prompt: 'bunga', image: `data:image/png;base64,${PNG}`, mask: `data:image/png;base64,${PNG}`, ...extra });
const post = (base, b) => fetch(base + '/api/fill', { method: 'POST', headers: { 'content-type': 'application/json' }, body: b });
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });

test('gemini happy path returns the image', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    return json({ candidates: [{ content: { parts: [{ text: 'ok' }, { inlineData: { mimeType: 'image/png', data: Buffer.from('RESULT').toString('base64') } }] } }] });
  };
  await withServer({ env: { GEMINI_API_KEY: 'g-key' }, fetchImpl }, async base => {
    const r = await post(base, body('nano-banana'));
    assert.equal(r.status, 200);
    const { image } = await r.json();
    assert.equal(Buffer.from(image.split(',')[1], 'base64').toString(), 'RESULT');
    assert.match(image, /^data:image\/png;base64,/);
  });
  assert.match(calls[0].url, /models\/gemini-2\.5-flash-image:generateContent$/);
  assert.equal(calls[0].opts.headers['x-goog-api-key'], 'g-key');
  const sent = JSON.parse(calls[0].opts.body);
  assert.equal(sent.contents[0].parts.filter(p => p.inline_data).length, 2);
  assert.match(sent.contents[0].parts[0].text, /bunga/);
});

test('gemini without image part gives a 502 with a clear message', async () => {
  const fetchImpl = async () => json({ candidates: [{ content: { parts: [{ text: 'I cannot' }] } }] });
  await withServer({ env: { GEMINI_API_KEY: 'k' }, fetchImpl }, async base => {
    const r = await post(base, body('nano-banana'));
    assert.equal(r.status, 502);
    assert.match((await r.json()).error, /tak pulangkan gambar/);
  });
});

test('fal happy path fetches the result url', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    if (url.startsWith('https://fal.run/')) return json({ images: [{ url: 'https://cdn.fal/x.png', content_type: 'image/png' }] });
    return new Response(Buffer.from('FALIMG'), { headers: { 'content-type': 'image/png' } });
  };
  await withServer({ env: { FAL_KEY: 'f-key' }, fetchImpl }, async base => {
    const r = await post(base, body('flux-fill'));
    assert.equal(r.status, 200);
    assert.equal(Buffer.from((await r.json()).image.split(',')[1], 'base64').toString(), 'FALIMG');
  });
  assert.equal(calls[0].url, 'https://fal.run/fal-ai/flux-pro/v1/fill');
  assert.equal(calls[0].opts.headers.authorization, 'Key f-key');
  const sent = JSON.parse(calls[0].opts.body);
  assert.equal(sent.prompt, 'bunga');
  assert.match(sent.mask_url, /^data:image\/png/);
});

test('model without key is refused', async () => {
  await withServer({ env: {} }, async base => {
    const r = await post(base, body('flux-fill'));
    assert.equal(r.status, 400);
    assert.match((await r.json()).error, /API key/);
  });
});

test('unknown model and missing fields are refused', async () => {
  await withServer({ env: { GEMINI_API_KEY: 'k' } }, async base => {
    assert.equal((await post(base, body('nope'))).status, 400);
    assert.equal((await post(base, body('nano-banana', { prompt: '' }))).status, 400);
    assert.equal((await post(base, 'not json')).status, 400);
  });
});

test('upstream error is passed through as 502', async () => {
  const fetchImpl = async () => json({ error: { message: 'quota habis' } }, 429);
  await withServer({ env: { GEMINI_API_KEY: 'k' }, fetchImpl }, async base => {
    const r = await post(base, body('nano-banana'));
    assert.equal(r.status, 502);
    assert.match((await r.json()).error, /quota habis/);
  });
});
