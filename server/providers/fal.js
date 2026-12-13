export async function falFill({ apiKey, model, prompt, imageDataUrl, maskDataUrl, fetchImpl = fetch }) {
  const r = await fetchImpl(`https://fal.run/${model}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Key ${apiKey}` },
    body: JSON.stringify({ prompt, image_url: imageDataUrl, mask_url: maskDataUrl, output_format: 'png', sync_mode: true }),
    signal: AbortSignal.timeout(120_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.detail?.[0]?.msg || j.detail || j.error || `HTTP ${r.status}`);
  const url = j.images?.[0]?.url;
  if (!url) throw new Error('Model tak pulangkan gambar (mungkin disekat).');
  if (url.startsWith('data:')) {
    const [head, b64] = url.split(',');
    return { mime: head.slice(5).split(';')[0], data: Buffer.from(b64, 'base64') };
  }
  const img = await fetchImpl(url, { signal: AbortSignal.timeout(60_000) });
  if (!img.ok) throw new Error(`Gagal muat turun hasil (HTTP ${img.status})`);
  return { mime: img.headers.get('content-type') || 'image/png', data: Buffer.from(await img.arrayBuffer()) };
}
