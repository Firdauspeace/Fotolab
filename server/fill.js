import { imageEdit } from './providers/assist.js';
import { MODELS, LAYOUT_MODEL } from '../config.js';
import { geminiFill, geminiGenerate, geminiLayout } from './providers/gemini.js';
import { falFill } from './providers/fal.js';
import { cloudflareFill } from './providers/cloudflare.js';
import { localImageFill } from './providers/local-image.js';

const LIMIT = 25 * 1024 * 1024;

export async function readJson(req) {
  const chunks = []; let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > LIMIT) { const e = new Error('Gambar terlalu besar'); e.status = 413; throw e; }
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { const e = new Error('Request tak sah'); e.status = 400; throw e; }
}

const b64of = dataUrl => (typeof dataUrl === 'string' && dataUrl.startsWith('data:') ? dataUrl.split(',')[1] : null);

export async function handleFill(req, ctx) {
  const body = await readJson(req);
  const m = MODELS.find(x => x.id === body.modelId);
  if (!m) return [400, { error: 'Model tak dikenali' }];
  const prompt = String(body.prompt || '').trim();
  const imageB64 = b64of(body.image), maskB64 = b64of(body.mask);
  if (!prompt || !imageB64 || !maskB64) return [400, { error: 'Perlu gambar, mask dan prompt' }];
  const apiKey = ctx.keyFor(m.provider);
  if (m.provider !== 'local-image' && !apiKey) return [400, { error: `Tiada API key untuk ${m.label}. Isi dalam Tetapan.` }];
  try {
    if (m.provider === 'local-image') {
      const out = await localImageFill({ url: ctx.localImageUrl(), image: body.image, mask: body.mask, prompt, fetchImpl: ctx.fetchImpl });
      return [200, { image: `data:${out.mime};base64,${out.data.toString('base64')}` }];
    }
    if (m.provider === 'cloudflare') {
      const accountId = (ctx.settings.CLOUDFLARE_ACCOUNT_ID || ctx.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
      if (!/^[a-f0-9]{32}$/i.test(accountId)) return [400, { error: 'Masukkan Cloudflare Account ID dalam Tetapan.' }];
      const out = await cloudflareFill({ apiKey, accountId, model: m.model, image: body.image, mask: body.mask, prompt, fetchImpl: ctx.fetchImpl });
      return [200, { image: `data:${out.mime};base64,${out.data.toString('base64')}` }];
    }
    if (['openai', 'chatgpt', 'openrouter'].includes(m.provider)) {
      const out = await imageEdit({ ...m, apiKey, image: body.image, mask: body.mask, prompt, fetchImpl: ctx.fetchImpl });
      return [200, { image: 'data:' + out.mime + ';base64,' + out.data.toString('base64') }];
    }
    const out = m.provider === 'gemini'
      ? await geminiFill({ apiKey, model: m.model, prompt, imageB64, maskB64, fetchImpl: ctx.fetchImpl })
      : await falFill({ apiKey, model: m.model, prompt, imageDataUrl: body.image, maskDataUrl: body.mask, fetchImpl: ctx.fetchImpl });
    return [200, { image: `data:${out.mime};base64,${out.data.toString('base64')}` }];
  } catch (e) {
    const msg = e.name === 'TimeoutError' ? 'Model ambil masa terlalu lama (lebih 2 minit)' : e.message;
    return [502, {
      error: `Ralat dari ${m.label}: ${msg}`,
      providerStatus: e.providerStatus,
      providerCode: e.providerCode,
    }];
  }
}

const BG_PROMPT =
  'Create a background for one open spread of a printed wedding photo album (two pages side by side). ' +
  'No people, no photos, no text, no letters, no watermark, no frame lines. Keep the middle calm so photos can be placed on top. ';
const REF_NOTE = 'Use the attached image only as a style reference: copy its colours, paper texture and ornament style, ' +
  'but leave out its photos, people and text: those areas become plain background. ';

export async function handleGenerate(req, ctx) {
  const body = await readJson(req);
  const m = MODELS.find(x => x.id === body.modelId);
  if (!m || m.provider !== 'gemini') return [400, { error: 'Jana latar perlukan model Nano Banana (Gemini)' }];
  const apiKey = ctx.keyFor('gemini');
  if (!apiKey) return [400, { error: 'Tiada API key Gemini. Isi dalam Tetapan.' }];
  const ref = b64of(body.ref), aspect = Number(body.aspect) || 1;
  const prompt = BG_PROMPT + (ref ? REF_NOTE : '') + 'Style: ' + (String(body.prompt || '').trim() || 'soft, elegant, light');
  try {
    const out = await geminiGenerate({ apiKey, model: m.model, prompt, refB64: ref, aspect, fetchImpl: ctx.fetchImpl });
    return [200, { image: `data:${out.mime};base64,${out.data.toString('base64')}` }];
  } catch (e) {
    return [502, { error: `Ralat dari ${m.label}: ${e.name === 'TimeoutError' ? 'terlalu lama' : e.message}` }];
  }
}

export async function handleLayout(req, ctx) {
  const body = await readJson(req);
  const image = b64of(body.image);
  if (!image) return [400, { error: 'Perlu gambar' }];
  const apiKey = ctx.keyFor('gemini');
  if (!apiKey) return [400, { error: 'Baca contoh design perlukan API key Gemini. Isi dalam Tetapan.' }];
  try {
    return [200, { slots: await geminiLayout({ apiKey, model: LAYOUT_MODEL, imageB64: image, fetchImpl: ctx.fetchImpl }) }];
  } catch (e) {
    return [502, { error: `Ralat dari Gemini: ${e.name === 'TimeoutError' ? 'terlalu lama' : e.message}` }];
  }
}
