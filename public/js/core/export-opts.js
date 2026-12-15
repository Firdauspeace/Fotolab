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
};

// Source w x h -> output size. maxSide 0 = full size. Never upscales; `upscale` says the setting asked for more.
export function outSize(w, h, o) {
  const long = Math.max(w, h);
  const want = o.size === 'long' ? o.long : o.size === 'print' ? Math.round(o.inches * o.dpi) : 0;
  if (!want || want >= long) return { maxSide: 0, w, h, upscale: !!want && want > long };
  const s = want / long;
  return { maxSide: want, w: Math.round(w * s), h: Math.round(h * s), upscale: false };
}

const safe = s => s.replace(/[\\/:*?"<>|]/g, '_').trim();
const stem = n => n.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
export function outNames(names, o) {
  const out = [], used = new Set();
  names.forEach((n, i) => {
    let base = o.naming === 'seq'
      ? `${safe(o.prefix || '') || 'FotoLab'}_${String((o.start || 1) + i).padStart(3, '0')}`
      : safe(stem(n)) + (o.suffix ?? '');
    let name = base + '.jpg', k = 2;
    while (used.has(name.toLowerCase())) name = `${base}_${k++}.jpg`;
    used.add(name.toLowerCase()); out.push(name);
  });
  return out;
}
