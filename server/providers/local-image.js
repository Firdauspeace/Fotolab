function dataUrl(value) {
  const m = /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(value || '');
  if (!m) throw new Error('Imej lokal perlu PNG, JPEG atau WebP.');
  return value;
}

export async function localImageFill({ url, image, mask, prompt, fetchImpl = fetch }) {
  let base;
  try { base = new URL(url); } catch { throw new Error('Alamat enjin lokal tak sah.'); }
  if (base.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)) {
    throw new Error('Enjin lokal hanya dibenarkan pada komputer ini.');
  }
  let response;
  try {
    response = await fetchImpl(new URL('/sdapi/v1/img2img', base), {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ init_images: [dataUrl(image)], mask: dataUrl(mask), prompt,
        mask_blur: 4, inpainting_fill: 1, inpaint_full_res: true, inpaint_full_res_padding: 24,
        inpainting_mask_invert: 0, denoising_strength: 0.78, steps: 24, cfg_scale: 7,
        resize_mode: 0, batch_size: 1, n_iter: 1, send_images: true, save_images: false }),
      signal: AbortSignal.timeout(180_000), redirect: 'error',
    });
  } catch (error) {
    if (error.name === 'TimeoutError') throw error;
    throw new Error('Enjin lokal tak dapat dicapai. Pasang/jalankan Stable Diffusion WebUI atau Forge dengan pilihan --api.');
  }
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(detail.error || detail.detail || `Stable Diffusion WebUI gagal (HTTP ${response.status}).`);
  }
  const result = await response.json();
  const encoded = result.images?.[0];
  if (typeof encoded !== 'string' || !encoded) throw new Error('Enjin lokal tak memulangkan imej.');
  const match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/i.exec(encoded);
  return { mime: match?.[1]?.toLowerCase() || 'image/png', data: Buffer.from(match?.[2] || encoded, 'base64') };
}
