export const providers = {
  gemini: 'Google Gemini', openai: 'OpenAI', anthropic: 'Anthropic (Claude)', groq: 'Groq',
  chatgpt: 'ChatGPT · API OpenAI', ollama: 'Ollama Cloud', openrouter: 'OpenRouter', fal: 'fal.ai · Flux',
  deepseek: 'DeepSeek', zai: 'Z.ai', nvidia: 'NVIDIA NIM', cloudflare: 'Cloudflare Workers AI',
  'local-image': 'Lokal · Stable Diffusion WebUI / Forge',
};

export async function sendFill(options) {
  document.querySelector('#ai-error')?.remove();
  const body = JSON.parse(options.body);
  if (['openai-image', 'chatgpt-image'].includes(body.modelId)) {
    // GPT Image edits transparent pixels. Our internal masks mark the target in white.
    const mask = await createImageBitmap(await (await fetch(body.mask)).blob());
    const c = document.createElement('canvas');
    c.width = mask.width;
    c.height = mask.height;
    const g = c.getContext('2d');
    g.drawImage(mask, 0, 0);
    mask.close();
    const pixels = g.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < pixels.data.length; i += 4) pixels.data[i + 3] = 255 - pixels.data[i];
    g.putImageData(pixels, 0, 0);
    body.mask = c.toDataURL('image/png');
    options.body = JSON.stringify(body);
  }
  const response = await fetch('/api/fill', options);
  if (!response.ok) {
    const result = await response.clone().json().catch(() => ({}));
    const panel = document.querySelector('#editor:not([hidden]) .ed-panel:not([hidden])');
    if (panel && result.error) {
      const box = document.createElement('div');
      box.id = 'ai-error';
      box.setAttribute('role', 'alert');
      const message = document.createElement('p');
      message.textContent = result.error;
      box.append(message);
      if (['openai-image', 'chatgpt-image'].includes(body.modelId)) {
        for (const [label, url] of [
          ['Billing API', 'https://platform.openai.com/settings/organization/billing/overview'],
          ['Had API', 'https://platform.openai.com/settings/organization/limits'],
        ]) {
          const link = document.createElement('a');
          link.textContent = label;
          link.href = url;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          box.append(link);
        }
      }
      panel.prepend(box);
      box.scrollIntoView({ block: 'nearest' });
    }
  }
  return response;
}
