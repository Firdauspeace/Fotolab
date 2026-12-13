export function makeImg(width, height, fill) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const [r, g, b] = typeof fill === 'function' ? fill(i % width, Math.floor(i / width), i) : fill;
    data.set([r, g, b, 255], i * 4);
  }
  return { data, width, height };
}
export function rng(seed = 1) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
}
export const px = (img, x, y) => Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));
