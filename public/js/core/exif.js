// Minimal EXIF reader: capture time only. Returns ms since epoch of the camera's wall-clock time (treated as UTC).

export function readCaptureTime(buf) {
  try {
    const v = new DataView(buf);
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
    let p = 2;
    while (p + 4 <= v.byteLength) {
      if (v.getUint8(p) !== 0xff) return null;
      const marker = v.getUint8(p + 1), len = v.getUint16(p + 2);
      if (marker === 0xda || marker === 0xd9) return null; // image data starts: no EXIF
      if (marker === 0xe1 && v.getUint32(p + 4) === 0x45786966) return fromTiff(v, p + 10);
      p += 2 + len;
    }
  } catch { /* fall through */ }
  return null;
}

function fromTiff(v, t) {
  const le = v.getUint16(t) === 0x4949;
  const u16 = o => v.getUint16(t + o, le), u32 = o => v.getUint32(t + o, le);
  const entries = ifd => {
    const n = u16(ifd), out = new Map();
    for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; out.set(u16(e), e); }
    return out;
  };
  const ascii = e => {
    const count = u32(e + 4), off = count > 4 ? u32(e + 8) : e + 8;
    let s = '';
    for (let i = 0; i < count; i++) { const c = v.getUint8(t + off + i); if (!c) break; s += String.fromCharCode(c); }
    return s;
  };
  const ifd0 = entries(u32(4));
  let s = null;
  if (ifd0.has(0x8769)) {
    const ex = entries(u32(ifd0.get(0x8769) + 8));
    if (ex.has(0x9003)) s = ascii(ex.get(0x9003));
  }
  if (!s && ifd0.has(0x0132)) s = ascii(ifd0.get(0x0132));
  const m = s && s.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
  if (!m || m[1] === '0000') return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}

export const photoTime = rec => rec.time ?? rec.lastModified ?? rec.added ?? 0;
