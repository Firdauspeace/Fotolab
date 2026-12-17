import { boxBlur } from './retouch.js';

// Drop isolated flecks, retaining disconnected subjects and their soft edges.
export function removeSpecks(alpha, width) {
  const limit = Math.max(4, Math.round(alpha.length * 0.0005));
  const seen = new Uint8Array(alpha.length), queue = new Int32Array(alpha.length);
  let count;
  function visit(i) {
    if (seen[i] || alpha[i] <= 0) return;
    seen[i] = 1;
    queue[count++] = i;
  }
  for (let i = 0; i < alpha.length; i++) {
    if (seen[i] || alpha[i] <= 0) continue;
    count = 0;
    visit(i);
    let mass = 0;
    for (let j = 0; j < count; j++) {
      const p = queue[j];
      mass += alpha[p];
      if (p % width) visit(p - 1);
      if (p % width !== width - 1) visit(p + 1);
      if (p >= width) visit(p - width);
      if (p + width < alpha.length) visit(p + width);
    }
    if (mass < limit) for (let j = 0; j < count; j++) alpha[queue[j]] = 0;
  }
  return alpha;
}

// Guided filter: fit alpha to local luminance, then average overlapping fits.
// Keep confident interiors opaque and avoid spreading colour across hard edges.
export function refineMatte({ width, height, data }, alpha, radius = 3) {
  const light = new Float32Array(alpha.length);
  const gain = new Float32Array(alpha.length), bias = new Float32Array(alpha.length);
  for (let i = 0; i < alpha.length; i++) {
    const q = i * 4;
    light[i] = (data[q] * 0.299 + data[q + 1] * 0.587 + data[q + 2] * 0.114) / 255;
    gain[i] = light[i] * alpha[i];
    bias[i] = light[i] ** 2;
  }
  const blur = a => boxBlur(a, width, height, radius);
  const mean = blur(light.slice()), average = blur(alpha.slice());
  blur(gain);
  blur(bias);
  for (let i = 0; i < alpha.length; i++) {
    gain[i] = (gain[i] - mean[i] * average[i]) / (Math.max(0, bias[i] - mean[i] ** 2) + 0.001);
    bias[i] = average[i] - gain[i] * mean[i];
  }
  blur(gain);
  blur(bias);
  for (let i = 0; i < alpha.length; i++) {
    const a = gain[i] * light[i] + bias[i];
    average[i] = Math.min(1, Math.max(0, (a - 0.07) / 0.86));
  }
  return average;
}
