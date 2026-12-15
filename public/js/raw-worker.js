// Camera RAW in WebAssembly (LibRaw). Decodes to 16-bit linear sRGB with the camera's white balance.
// {bytes|file, mode:'import'} -> {blob (full-size JPEG at default develop), w, h, meta}
// {bytes|file, mode:'linear', half} -> {w, h, data: Uint16Array (RGB), meta}
// on failure -> {error, model}
import LibRaw from '/vendor/libraw/index.js';
import { developLinear, DEVELOP_DEFAULTS } from './core/develop-raw.js';

const metaOf = m => {
  const t = m?.timestamp instanceof Date ? m.timestamp.getTime() : null;
  return {
    make: m?.camera_make || null, model: m?.camera_model || null,
    lens: m?.lens?.Lens || m?.lens?.makernotes?.Lens || null,
    iso: m?.iso_speed > 0 ? Math.round(m.iso_speed) : null,
    shutter: m?.shutter > 0 ? m.shutter : null,
    aperture: m?.aperture > 0 ? Math.round(m.aperture * 10) / 10 : null,
    focal: m?.focal_len > 0 ? m.focal_len : null,
    time: t && t > 0 ? t : null,
  };
};

self.onmessage = async ({ data: { file, bytes, mode = 'import', half = false } }) => {
  const raw = new LibRaw();
  let meta = null;
  try {
    const buf = bytes ?? new Uint8Array(await file.arrayBuffer());
    await raw.open(buf, { useCameraWb: true, outputBps: 16, gamm: [1, 1], noAutoBright: true, outputColor: 1, highlight: 0, userQual: half ? 0 : 3, halfSize: !!half });
    meta = metaOf(await raw.metadata(true));
    const img = await raw.imageData();
    const { width: w, height: h } = img, n = w * h, ch = img.colors || 3;
    let data = img.data;
    if (ch !== 3) { const d3 = new Uint16Array(n * 3); for (let i = 0; i < n; i++) { d3[i * 3] = data[i * ch]; d3[i * 3 + 1] = data[i * ch + 1]; d3[i * 3 + 2] = data[i * ch + 2]; } data = d3; }
    if (mode === 'linear') return self.postMessage({ w, h, data, meta }, [data.buffer]);
    const c = new OffscreenCanvas(w, h);
    c.getContext('2d').putImageData(new ImageData(developLinear(data, n, DEVELOP_DEFAULTS, { base: 'raw' }), w, h), 0, 0);
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
    self.postMessage({ blob, w, h, meta });
  } catch (e) {
    self.postMessage({ error: String(e?.message || e), model: meta?.model || null });
  } finally { raw.dispose(); }
};
