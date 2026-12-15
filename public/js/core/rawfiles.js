// Which dropped / picked files to import. Camera RAW is developed on import (raw-worker.js).
export const RAW_EXT = /\.(cr3|cr2|crw|nef|nrw|arw|srf|sr2|dng|raf|orf|rw2|rwl|pef|srw|3fr|iiq|x3f|erf|kdc|mos|mrw)$/i;
const IMG_TYPE = /^image\/(jpeg|png)$/, IMG_EXT = /\.(jpe?g|png)$/i;
export const isRaw = name => RAW_EXT.test(name);
export const isImage = f => IMG_TYPE.test(f.type) || IMG_EXT.test(f.name) || isRaw(f.name);
const stem = name => name.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').toLowerCase();

// RAW+JPEG shot pairs: keep the RAW (more latitude), drop the camera JPEG of the same name.
export function chooseImports(all) {
  const imgs = all.filter(isImage), skipped = all.length - imgs.length;
  const raws = new Set(imgs.filter(f => isRaw(f.name)).map(f => stem(f.name)));
  const files = imgs.filter(f => isRaw(f.name) || !raws.has(stem(f.name)));
  return { files, pairs: imgs.length - files.length, skipped };
}

// Plain-language message for a RAW file the engine could not open.
export function rawErrorText(name, err, model) {
  const msg = String(err?.message || err || '');
  if (/memory|alloc|out of bounds|RangeError/i.test(msg)) {
    return `${name}: tak cukup memori untuk buka fail ni. Tutup app lain dan cuba lagi, atau import kurang fail sekali gus.`;
  }
  const cam = model ? ` (kamera ${model})` : '';
  return `${name}: fail RAW ini belum disokong${cam}. Tukar ke DNG guna Adobe DNG Converter (percuma), kemudian import fail DNG tu.`;
}
