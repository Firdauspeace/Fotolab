// Develops one camera RAW file into a full-size JPEG: camera white balance, sRGB, 8-bit (LibRaw in WebAssembly).
// {file} -> {blob, time (ms or null)} | {error}
import LibRaw from '/vendor/libraw/index.js';

self.onmessage = async ({ data: { file } }) => {
  const raw = new LibRaw();
  try {
    await raw.open(new Uint8Array(await file.arrayBuffer()), { useCameraWb: true, outputBps: 8, userQual: 3 });
    const meta = await raw.metadata();
    const img = await raw.imageData();
    const { width: w, height: h, data } = img, n = w * h, ch = img.colors || 3;
    const rgba = new Uint8ClampedArray(n * 4);
    for (let i = 0, j = 0; i < n; i++, j += ch) { rgba[i * 4] = data[j]; rgba[i * 4 + 1] = data[j + 1]; rgba[i * 4 + 2] = data[j + 2]; rgba[i * 4 + 3] = 255; }
    const c = new OffscreenCanvas(w, h);
    c.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
    const t = meta?.timestamp instanceof Date ? meta.timestamp.getTime() : null;
    self.postMessage({ blob, time: t && t > 0 ? t : null });
  } catch (e) {
    self.postMessage({ error: String(e?.message || e) });
  } finally { raw.dispose(); }
};
