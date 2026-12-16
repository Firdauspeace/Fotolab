// Export settings: presets by use, output size, file names. Pure.
export const EXPORT_PRESETS = [
  { id: 'client', label: 'Client (resolusi penuh)', size: 'full', quality: 95, dpi: 300 },
  { id: 'whatsapp', label: 'WhatsApp', size: 'long', long: 2048, quality: 80, dpi: 72 },
  { id: 'facebook', label: 'Facebook', size: 'long', long: 2048, quality: 85, dpi: 72 },
  { id: 'instagram', label: 'Instagram', size: 'long', long: 1080, quality: 85, dpi: 72 },
  { id: 'print', label: 'Cetak album', size: 'full', quality: 98, dpi: 300 },
  { id: 'custom', label: 'Custom' },
];
export const DEFAULT_EXPORT = {
  preset: 'client', size: 'full', long: 2048, inches: 10, dpi: 300, quality: 95,
  naming: 'keep', suffix: '_fotolab', prefix: 'FotoLab', start: 1,
  exif: true, skipExisting: true, watermark: null, // {blob, corner: 'br'|'bl'|'tr'|'tl'|'c', size: 0.15, opacity: 0.8}
  // Lightroom-style file settings
  format: 'jpeg', colour: 'srgb', short: 1080, mp: 12, enlarge: false, sharpen: 'none', sharpenAmount: 'standard',
  metadata: 'all', artist: '', copyright: '',
};
export const FORMATS = [['jpeg', 'JPEG'], ['png', 'PNG'], ['tiff', 'TIFF (8-bit, tanpa mampatan)']];
export const EXT = { jpeg: 'jpg', png: 'png', tiff: 'tif' };

// Source w x h -> output size. maxSide 0 = full size. Never upscales; `upscale` says the setting asked for more.
// sizes: full, long (px), short (px), mp (megapixels), print (inches at DPI). `enlarge` lets a smaller photo grow.
export function outSize(w, h, o) {
  const long = Math.max(w, h), short = Math.min(w, h);
  let s = 1;
  if (o.size === 'long') s = o.long / long;
  else if (o.size === 'print') s = Math.round(o.inches * o.dpi) / long;
  else if (o.size === 'short') s = o.short / short;
  else if (o.size === 'mp') s = Math.sqrt((o.mp * 1e6) / (w * h));
  if (!(s > 0) || o.size === 'full') return { maxSide: 0, w, h, upscale: false };
  if (s >= 1 && !o.enlarge) return { maxSide: 0, w, h, upscale: s > 1.0001 };
  if (Math.abs(s - 1) < 1e-4) return { maxSide: 0, w, h, upscale: false };
  const W = Math.round(w * s), H = Math.round(h * s);
  return s > 1 ? { maxSide: Math.max(W, H), w: W, h: H, upscale: false, enlarged: true } : { maxSide: Math.max(W, H), w: W, h: H, upscale: false };
}

const safe = s => s.replace(/[\\/:*?"<>|]/g, '_').trim();
const stem = n => n.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
export function outNames(names, o) {
  const out = [], used = new Set();
  names.forEach((n, i) => {
    let base = o.naming === 'seq'
      ? `${safe(o.prefix || '') || 'FotoLab'}_${String((o.start || 1) + i).padStart(3, '0')}`
      : safe(stem(n)) + (o.suffix ?? '');
    const ext = '.' + (EXT[o.format] || 'jpg');
    let name = base + ext, k = 2;
    while (used.has(name.toLowerCase())) name = `${base}_${k++}${ext}`;
    used.add(name.toLowerCase()); out.push(name);
  });
  return out;
}
