import { imageEdit } from './providers/assist.js';
import { MODELS } from '../config.js';
import { geminiFill } from './providers/gemini.js';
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
