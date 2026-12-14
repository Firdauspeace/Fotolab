import { providerError } from './errors.js';

const endpoints = {
  gemini: ['https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', 'gemini-3.5-flash'],
  openai: ['https://api.openai.com/v1/chat/completions', 'gpt-5-mini'],
  chatgpt: ['https://api.openai.com/v1/chat/completions', 'gpt-5-mini'],
  anthropic: ['https://api.anthropic.com/v1/messages', 'claude-sonnet-4-6'],
  groq: ['https://api.groq.com/openai/v1/chat/completions', 'openai/gpt-oss-120b'],
  openrouter: ['https://openrouter.ai/api/v1/chat/completions', 'openai/gpt-5-mini'],
  ollama: ['https://ollama.com/api/chat', 'gpt-oss:120b'],
  local: ['http://127.0.0.1:11434/api/chat', 'gemma3'],
  deepseek: ['https://api.deepseek.com/chat/completions', 'deepseek-flash'],
  zai: ['https://api.z.ai/api/paas/v4/chat/completions', 'glm-4.6'],
  nvidia: ['https://integrate.api.nvidia.com/v1/chat/completions', 'nvidia/nemotron-3.5-bolt-e4b'],
  cloudflare: ['', ''],
};

export async function assist({ provider, prompt, target, localModel }, ctx) {
  if (!Object.hasOwn(endpoints, provider)) throw new Error('Pilih pembantu prompt.');
  const [url, model] = endpoints[provider];
  const key = provider === 'local' ? '' : ctx.keyFor(provider);
  if (!key && provider !== 'local') throw new Error('Isi API key pembantu dahulu.');
  const headers = { 'content-type': 'application/json' };
  const text = 'Write one concise English inpainting instruction only, using the requested edit. Preserve unmasked areas, lighting and perspective. If unspecified, remove the selected subject and restore the surrounding background. Selected: ' + String(target || 'painted mask').slice(0,250) + '. Request: ' + String(prompt || '').slice(0,2500);
  const body = { model, messages: [{ role: 'user', content: text }], stream: false };
  if (provider === 'anthropic') {
    headers['x-api-key'] = key;
    headers['anthropic-version'] = '2023-06-01';
    body.max_tokens = 400;
  } else if (key) headers.authorization = 'Bearer ' + key;
  if (provider === 'local' || provider === 'ollama') {
    body.stream = false;
    if (provider === 'local' && /^[a-z0-9._:/-]{1,100}$/i.test(localModel || '')) body.model = localModel;
  }
  if (provider === 'cloudflare') {
    const accountId = (ctx.settings.CLOUDFLARE_ACCOUNT_ID || ctx.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
    if (!/^[a-f0-9]{32}$/i.test(accountId)) throw new Error('Masukkan Cloudflare Account ID dalam Tetapan.');
    headers.authorization = 'Bearer ' + key;
    body.model = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
  }
  const targetUrl = provider === 'cloudflare'
    ? `https://api.cloudflare.com/client/v4/accounts/${(ctx.settings.CLOUDFLARE_ACCOUNT_ID || ctx.env.CLOUDFLARE_ACCOUNT_ID).trim()}/ai/run`
    : url;
  const requestBody = provider === 'cloudflare'
    ? JSON.stringify({ model: body.model, input: { messages: [{ role: 'user', content: text }], max_tokens: 400 } })
    : JSON.stringify(body);
  const response = await ctx.fetchImpl(targetUrl, { method: 'POST', headers, body: requestBody, signal: AbortSignal.timeout(90000), redirect: 'error' });
  if (!response.ok) throw await providerError(response, key);
  const data = await response.json();
  const answer = data.choices?.[0]?.message?.content ?? data.content?.find(x => x.type === 'text')?.text ?? data.message?.content ?? data.result?.response;
  if (!answer?.trim()) throw new Error('Pembantu tidak memulangkan teks.');
  return { prompt: answer.trim() };
}

export async function imageEdit({ provider, model, apiKey, image, mask, prompt, fetchImpl }) {
  const headers = { authorization: 'Bearer ' + apiKey };
  let body, url;
  if (provider === 'openrouter') {
    url = 'https://openrouter.ai/api/v1/chat/completions';
    headers['content-type'] = 'application/json';
    body = JSON.stringify({ model, modalities: ['image','text'], messages: [{ role: 'user', content: [
      { type: 'text', text: 'Edit only the white region indicated by the second image. Return the full first photo with the same framing. ' + prompt },
      { type: 'image_url', image_url: { url: image } },
      { type: 'image_url', image_url: { url: mask } },
    ] }] });
  } else {
    url = 'https://api.openai.com/v1/images/edits';
    const png = src => new Blob([Buffer.from(src.split(',')[1], 'base64')], { type: 'image/png' });
    body = new FormData();
    body.append('model', model);
    body.append('image', png(image), 'photo.png');
    body.append('mask', png(mask), 'mask.png');
    body.append('prompt', prompt + '. Preserve original composition and areas outside the mask.');
  }
  const response = await fetchImpl(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(120000), redirect:'error' });
  if (!response.ok) throw await providerError(response, apiKey);
  const result = await response.json();
  const src = result.choices?.[0]?.message?.images?.[0]?.image_url?.url;
  const bytes = result.data?.[0]?.b64_json || src?.split(',')[1];
  if (!bytes) throw new Error('Tiada gambar diterima.');
  return { mime: src?.split(';')[0].slice(5) || 'image/png', data: Buffer.from(bytes,'base64') };
}
