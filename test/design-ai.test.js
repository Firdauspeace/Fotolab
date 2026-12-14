import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer } from './server-helper.js';
import { closestRatio, cleanSlots } from '../server/providers/gemini.js';
import { MODELS } from '../config.js';

const IMG = `data:image/jpeg;base64,${Buffer.from('jpg').toString('base64')}`;
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
const post = (base, path, b) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });

test('generate: background prompt, style reference and the nearest aspect ratio go to Gemini', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => { calls.push({ url, body: JSON.parse(opts.body) }); return json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: Buffer.from('BG').toString('base64') } }] } }] }); };
  await withServer({ env: { GEMINI_API_KEY: 'k' }, fetchImpl }, async base => {
    const r = await post(base, '/api/generate', { modelId: 'nano-banana-pro', prompt: 'bunga pastel', ref: IMG, aspect: 3 });
    assert.equal(r.status, 200);
    assert.equal(Buffer.from((await r.json()).image.split(',')[1], 'base64').toString(), 'BG');
  });
  assert.ok(calls[0].url.includes(`/models/${MODELS.find(m => m.id === 'nano-banana-pro').model}:`));
  const parts = calls[0].body.contents[0].parts;
  assert.match(parts[0].text, /bunga pastel/); assert.match(parts[0].text, /No people/); assert.match(parts[0].text, /style reference/);
  assert.equal(parts.filter(p => p.inline_data).length, 1);
  assert.equal(calls[0].body.generationConfig.imageConfig.aspectRatio, '21:9');
});

test('generate refuses Flux and missing keys', async () => {
  await withServer({ env: { FAL_KEY: 'f' } }, async base => {
    assert.equal((await post(base, '/api/generate', { modelId: 'flux-fill', prompt: 'x' })).status, 400);
    const r = await post(base, '/api/generate', { modelId: 'nano-banana', prompt: 'x' });
    assert.equal(r.status, 400); assert.match((await r.json()).error, /API key Gemini/);
  });
});

test('layout: JSON boxes come back cleaned', async () => {
  const reply = { slots: [{ x: 0.1, y: 0.1, w: 0.3, h: 0.8, kind: 'photo', shape: 'oval' }, { x: 0.9, y: 0.5, w: 0.5, h: 0.1, kind: 'text' }, { x: 0, y: 0, w: 0.001, h: 0.5 }] };
  let sent;
  const fetchImpl = async (url, opts) => { sent = { url, body: JSON.parse(opts.body) }; return json({ candidates: [{ content: { parts: [{ text: '```json\n' + JSON.stringify(reply) + '\n```' }] } }] }); };
  await withServer({ env: { GEMINI_API_KEY: 'k' }, fetchImpl }, async base => {
    const r = await post(base, '/api/layout', { image: IMG });
    assert.equal(r.status, 200);
    const { slots } = await r.json();
    assert.equal(slots.length, 2);
    assert.equal(slots[0].shape, 'oval');
    assert.ok(Math.abs(slots[1].w - 0.1) < 1e-9);   // clamped to the picture
  });
  assert.match(sent.url, /gemini-2\.5-flash:generateContent/);
  assert.equal(sent.body.generationConfig.responseMimeType, 'application/json');
});

test('helpers', () => {
  assert.equal(closestRatio(1), '1:1'); assert.equal(closestRatio(1.5), '3:2'); assert.equal(closestRatio(3.6), '21:9');
  assert.deepEqual(cleanSlots('nope'), []);
});
