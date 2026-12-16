// Write DPI (JFIF) and camera info (EXIF) into an exported JPEG. Pure, works on bytes.
const segments = b => { // [{start, end, marker}] for APPn/COM segments before the image data
  const out = []; let p = 2;
  while (p + 4 <= b.length && b[p] === 0xff) {
    const m = b[p + 1];
    if (m === 0xda || m === 0xd9) break;
    const len = (b[p + 2] << 8) | b[p + 3];
    out.push({ start: p, end: p + 2 + len, marker: m });
    p += 2 + len;
  }
  return out;
};

export function readDpi(b) {
  const s = segments(b).find(x => x.marker === 0xe0 && String.fromCharCode(...b.slice(x.start + 4, x.start + 9)) === 'JFIF\0');
  if (!s) return null;
  const units = b[s.start + 11], x = (b[s.start + 12] << 8) | b[s.start + 13];
  return units === 1 ? x : units === 2 ? Math.round(x * 2.54) : null;
}

function jfif(dpi) {
  const d = Math.max(1, Math.min(65535, Math.round(dpi)));
  return Uint8Array.from([0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 1, d >> 8, d & 255, d >> 8, d & 255, 0, 0]);
}

const rational = (x, kind) => {
  if (kind === 'shutter' && x < 1) return [1, Math.round(1 / x)];
  const k = kind === 'shutter' ? 100 : 10;
  return [Math.round(x * k), k];
};
const exifTime = t => { const d = new Date(t), p = n => String(n).padStart(2, '0'); return `${d.getUTCFullYear()}:${p(d.getUTCMonth() + 1)}:${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`; };

// Little-endian TIFF with IFD0 + Exif IFD. Entries: [tag, type(2 ascii,3 short,4 long,5 rational), value]
function tiff(ifd0, exif) {
  const enc = new TextEncoder();
  const size = e => (e[1] === 2 ? enc.encode(e[2]).length + 1 : e[1] === 5 ? 8 : 4);
  const ifdLen = list => 2 + list.length * 12 + 4;
  const extra = list => list.reduce((s, e) => s + (size(e) > 4 ? size(e) + (size(e) & 1) : 0), 0);
  const ifd0Off = 8, exifOff = ifd0Off + ifdLen(ifd0) + extra(ifd0);
  const total = exifOff + (exif.length ? ifdLen(exif) + extra(exif) : 0);
  const buf = new Uint8Array(total), v = new DataView(buf.buffer);
  buf.set([0x49, 0x49, 0x2a, 0x00]); v.setUint32(4, ifd0Off, true);
  const write = (list, off, next) => {
    list.sort((a, b) => a[0] - b[0]);
    v.setUint16(off, list.length, true);
    let data = off + ifdLen(list);
    list.forEach((e, i) => {
      const p = off + 2 + i * 12, [tag, type, val] = e;
      v.setUint16(p, tag, true); v.setUint16(p + 2, type, true);
      if (type === 2) {
        const bytes = enc.encode(val);
        v.setUint32(p + 4, bytes.length + 1, true);
        if (bytes.length + 1 <= 4) buf.set(bytes, p + 8);
        else { v.setUint32(p + 8, data, true); buf.set(bytes, data); data += bytes.length + 1 + ((bytes.length + 1) & 1); }
      } else if (type === 3) { v.setUint32(p + 4, 1, true); v.setUint16(p + 8, val, true); }
      else if (type === 4) { v.setUint32(p + 4, 1, true); v.setUint32(p + 8, val, true); }
      else if (type === 5) { v.setUint32(p + 4, 1, true); v.setUint32(p + 8, data, true); v.setUint32(data, val[0], true); v.setUint32(data + 4, val[1], true); data += 8; }
    });
    v.setUint32(off + 2 + list.length * 12, next, true);
  };
  if (exif.length) ifd0.push([0x8769, 4, exifOff]);
  write(ifd0, ifd0Off, 0);
  if (exif.length) write(exif, exifOff, 0);
  return buf;
}

export function buildExif(m, dpi) {
  const ifd0 = [[0x0112, 3, 1], [0x011a, 5, [Math.round(dpi), 1]], [0x011b, 5, [Math.round(dpi), 1]], [0x0128, 3, 2], [0x0131, 2, 'FotoLab']];
  if (m.artist) ifd0.push([0x013b, 2, m.artist]);
  if (m.copyright) ifd0.push([0x8298, 2, m.copyright]);
  if (m.make) ifd0.push([0x010f, 2, m.make]);
  if (m.model) ifd0.push([0x0110, 2, m.model]);
  const ex = [];
  if (m.shutter > 0) ex.push([0x829a, 5, rational(m.shutter, 'shutter')]);
  if (m.aperture > 0) ex.push([0x829d, 5, rational(m.aperture)]);
  if (m.iso > 0) ex.push([0x8827, 3, Math.min(65535, Math.round(m.iso))]);
  if (m.time != null) ex.push([0x9003, 2, exifTime(m.time)]);
  if (m.focal > 0) ex.push([0x920a, 5, rational(m.focal)]);
  if (m.lens) ex.push([0xa434, 2, m.lens]);
  // the ExifIFD pointer is added by tiff() once the offsets are known
  const body = tiff(ifd0, ex);
  const seg = new Uint8Array(4 + 6 + body.length);
  seg.set([0xff, 0xe1, (seg.length - 2) >> 8, (seg.length - 2) & 255, 0x45, 0x78, 0x69, 0x66, 0, 0]);
  seg.set(body, 10);
  return seg;
}

// jpeg bytes -> new bytes with our JFIF (DPI) and, when `exif` is given, our EXIF. Old APP0/APP1 are dropped.
// APP2 ICC_PROFILE segment (a profile under 64 KB fits in one)
export function iccSegment(icc) {
  const len = 2 + 12 + 2 + icc.length, seg = new Uint8Array(2 + len - 0);
  seg.set([0xff, 0xe2, len >> 8, len & 255]); seg.set([...'ICC_PROFILE'].map(c => c.charCodeAt(0)), 4); seg[15] = 0; seg[16] = 1; seg[17] = 1;
  seg.set(icc, 18);
  return seg.subarray(0, 4 + 12 + 2 + icc.length);
}
export function readIcc(b) {
  const s = segments(b).find(x => x.marker === 0xe2 && String.fromCharCode(...b.slice(x.start + 4, x.start + 15)) === 'ICC_PROFILE');
  return s ? b.slice(s.start + 18, s.end) : null;
}

export function setJpegMeta(b, { dpi = 72, exif = null, icc = null } = {}) {
  const segs = segments(b).filter(s => s.marker === 0xe0 || s.marker === 0xe1 || (s.marker === 0xe2 && icc));
  const keep = [];
  let p = 2;
  for (const s of segs) { keep.push(b.subarray(p, s.start)); p = s.end; }
  keep.push(b.subarray(p));
  const head = [Uint8Array.from([0xff, 0xd8]), jfif(dpi)];
  if (exif) head.push(buildExif(exif, dpi));
  if (icc) head.push(iccSegment(icc));
  const parts = [...head, ...keep], out = new Uint8Array(parts.reduce((s, x) => s + x.length, 0));
  let o = 0; for (const x of parts) { out.set(x, o); o += x.length; }
  return out;
}
