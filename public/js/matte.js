import { magicMask } from './segment.js';
import { refineBox } from './core/mask.js';
import { refineMatte, removeSpecks } from './core/matte.js';

export function matteCanvas(a, w, h) {
  const canvas = new OffscreenCanvas(w, h), g = canvas.getContext('2d');
  const img = g.createImageData(w, h);
  img.data.fill(255);
  for (let i = 0; i < a.length; i++) img.data[i * 4 + 3] = a[i] * 255;
  g.putImageData(img, 0, 0);
  return canvas;
}

export function guidedCut(source, mask, w, h, clean = false) {
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  g.drawImage(mask, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, alpha = new Float32Array(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = d[i * 4 + 3] / 255;
  g.clearRect(0, 0, w, h);
  g.drawImage(source, 0, 0, w, h);
  const refined = refineMatte(g.getImageData(0, 0, w, h), alpha, Math.max(2, Math.max(w, h) / 400));
  return matteCanvas(clean ? removeSpecks(refined, w) : refined, w, h);
}

export async function detectedCut(source, box, people) {
  const clamp = x => Math.max(0, Math.min(1, x));
  const x = clamp((box.x - box.w * 0.04) / source.width);
  const y = clamp((box.y - box.h * 0.04) / source.height);
  const right = clamp((box.x + box.w * 1.04) / source.width);
  const bottom = clamp((box.y + box.h * 1.04) / source.height);
  const lasso = [{ x, y }, { x: right, y }, { x: right, y: bottom }, { x, y: bottom }];
  const result = await magicMask(source, { lasso }).catch(() => null);
  const scale = Math.min(1, 1024 / Math.max(source.width, source.height));
  const w = Math.max(1, Math.round(source.width * scale)), h = Math.max(1, Math.round(source.height * scale));
  const out = new OffscreenCanvas(w, h), g = out.getContext('2d');
  let mask;
  if (result?.a.some(v => v > 0.5)) mask = matteCanvas(result.a, result.w, result.h);
  else if (box.person && people) mask = people;
  else {
    const pixels = new OffscreenCanvas(w, h).getContext('2d');
    pixels.drawImage(source, 0, 0, w, h);
    mask = matteCanvas(refineBox(pixels.getImageData(0, 0, w, h), { x, y, w: right - x, h: bottom - y }), w, h);
  }
  g.beginPath();
  g.rect(x * w, y * h, (right - x) * w, (bottom - y) * h);
  g.clip();
  g.drawImage(mask, 0, 0, w, h);
  return out;
}
