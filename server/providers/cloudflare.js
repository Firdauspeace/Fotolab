import { providerError } from './errors.js';

const decodeDataUrl = value => {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([a-z0-9+/=]+)$/i.exec(value || '');
  if (!match) throw new Error('Cloudflare perlukan imej PNG, JPEG atau WebP.');
  return { mime: match[1].toLowerCase(), data: Buffer.from(match[2], 'base64') };
};

async function imageResult(result, fetchImpl) {
  const encoded = result?.image || result?.result?.image || result?.result?.images?.[0];
  if (typeof encoded !== 'string' || !encoded) throw new Error('Cloudflare tidak memulangkan imej.');
  if (encoded.startsWith('data:image/')) return decodeDataUrl(encoded);
  if (/^[a-z0-9+/=]+$/i.test(encoded) && encoded.length > 100) return { mime: 'image/png', data: Buffer.from(encoded, 'base64') };
  let url;
  try { url = new URL(encoded); } catch { throw new Error('Cloudflare memulangkan pautan imej yang tak sah.'); }
  if (url.protocol !== 'https:') throw new Error('Pautan hasil Cloudflare perlu menggunakan HTTPS.');
  const response = await fetchImpl(url.href, { signal: AbortSignal.timeout(60_000), redirect: 'error' });
  if (!response.ok) throw new Error(`Gagal memuat hasil Cloudflare (HTTP ${response.status}).`);
  const mime = response.headers.get('content-type')?.split(';')[0] || 'image/png';
  if (!mime.startsWith('image/')) throw new Error('Hasil Cloudflare bukan fail imej.');
  return { mime, data: Buffer.from(await response.arrayBuffer()) };
}

export async function cloudflareFill({ apiKey, accountId, model, image, mask, prompt, fetchImpl = fetch }) {
  const response = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run`, {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model, input: { prompt, image, mask, output_format: 'png' } }),
    signal: AbortSignal.timeout(120_000), redirect: 'error',
  });
  if (!response.ok) throw await providerError(response, apiKey);
  return imageResult(await response.json(), fetchImpl);
}
