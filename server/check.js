// "Semak AI": asks each provider which models this key can use, without generating anything (no cost).
import { MODELS, LAYOUT_MODEL } from '../config.js';

const LISTS = {
  gemini: { url: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', headers: k => ({ 'x-goog-api-key': k }),
    ids: j => (j.models ?? []).map(m => String(m.name).replace(/^models\//, '')), image: id => /image/i.test(id) },
  openai: { url: 'https://api.openai.com/v1/models', headers: k => ({ authorization: `Bearer ${k}` }),
    ids: j => (j.data ?? []).map(m => m.id), image: id => /^(gpt-image|dall-e)/i.test(id) },
  openrouter: { url: 'https://openrouter.ai/api/v1/models', headers: k => ({ authorization: `Bearer ${k}` }),
    ids: j => (j.data ?? []).map(m => m.id), image: id => /image/i.test(id) },
};
LISTS.chatgpt = LISTS.openai;

export async function checkProvider(provider, ctx) {
  const list = LISTS[provider];
  const wanted = MODELS.filter(m => m.provider === provider).map(m => ({ label: m.label, model: m.model }));
  if (provider === 'gemini') wanted.push({ label: 'Baca contoh design (album)', model: LAYOUT_MODEL });
  const apiKey = ctx.keyFor(provider);
  if (!apiKey) return { ok: false, error: 'Tiada API key untuk penyedia ni. Isi dalam tab API key.' };
  if (!list) return { ok: null, models: wanted, note: 'Penyedia ni tak boleh disemak tanpa jana gambar. Cuba terus dalam AI Fill.' };
  let r;
  try { r = await ctx.fetchImpl(list.url, { headers: list.headers(apiKey), signal: AbortSignal.timeout(20_000) }); }
  catch (e) { return { ok: false, error: `Tak dapat sambung: ${e.message}` }; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { ok: false, error: j.error?.message || j.message || `HTTP ${r.status}` };
  const ids = new Set(list.ids(j));
  return {
    ok: true,
    models: wanted.map(m => ({ ...m, found: ids.has(m.model) })),
    suggest: [...ids].filter(list.image).sort().slice(0, 30),
  };
}
