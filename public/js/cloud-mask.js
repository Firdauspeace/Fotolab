import { sendFill } from './ai-client.js';
// Ask the selected image model for a matte. Only opacity from its response is used.
export async function cloudMask(source, modelId) {
  const scale = Math.min(1, 1024 / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const image = canvas.toDataURL('image/png');
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const response = await sendFill({
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ modelId, image, mask: canvas.toDataURL('image/png'),
      prompt: 'Create a precise grayscale foreground extraction matte of the first image. Paint all main subjects solid pure white, and all background solid pure black. Gray only on antialiased edges and fine hair. Match original outlines and framing exactly. No text, shadows, colors or photo texture.' }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  const matte = await createImageBitmap(await (await fetch(result.image)).blob());
  const out = new OffscreenCanvas(canvas.width, canvas.height);
  const g = out.getContext('2d', { willReadFrequently: true });
  g.drawImage(matte, 0, 0, out.width, out.height);
  matte.close();
  const pixels = g.getImageData(0, 0, out.width, out.height);
  let black = 0, white = 0, colored = 0;
  for (let i = 0; i < pixels.data.length; i += 4) {
    const [r, green, b] = pixels.data.subarray(i, i + 3);
    const alpha = (0.2126 * r + 0.7152 * green + 0.0722 * b) * pixels.data[i + 3] / 255;
    if (alpha < 35) black++;
    if (alpha > 220) white++;
    if (Math.max(r, green, b) - Math.min(r, green, b) > 35) colored++;
    pixels.data[i + 3] = alpha;
  }
  if (!black || !white || colored > out.width * out.height * 0.1) throw new Error('Model tidak menghasilkan mask hitam putih. Cuba semula atau pilih model lain.');
  g.putImageData(pixels, 0, 0);
  return out;
}
