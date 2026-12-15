// Minimal EXIF reader (JPEG APP1): capture time and camera info. Times are the camera's wall clock, treated as UTC.
const EMPTY = () => ({ make: null, model: null, lens: null, iso: null, shutter: null, aperture: null, focal: null, time: null });

export function readExif(buf) {
  try {
    const v = new DataView(buf);
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return EMPTY();
    let p = 2;
    while (p + 4 <= v.byteLength) {
      if (v.getUint8(p) !== 0xff) return EMPTY();
      const marker = v.getUint8(p + 1), len = v.getUint16(p + 2);
      if (marker === 0xda || marker === 0xd9) return EMPTY(); // image data starts: no EXIF
      if (marker === 0xe1 && v.getUint32(p + 4) === 0x45786966) return fromTiff(v, p + 10);
      p += 2 + len;
    }
  } catch { /* fall through */ }
  return EMPTY();
}
export const readCaptureTime = buf => readExif(buf).time;

function fromTiff(v, t) {
  const out = EMPTY();
  try {
    const le = v.getUint16(t) === 0x4949;
    const u16 = o => v.getUint16(t + o, le), u32 = o => v.getUint32(t + o, le);
    const entries = ifd => {
      const n = u16(ifd), m = new Map();
      for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; m.set(u16(e), e); }
      return m;
    };
    const ascii = e => {
      const count = u32(e + 4), off = count > 4 ? u32(e + 8) : e + 8;
      let s = '';
      for (let i = 0; i < count; i++) { const c = v.getUint8(t + off + i); if (!c) break; s += String.fromCharCode(c); }
      return s.trim() || null;
    };
    const rational = e => { const off = u32(e + 8), d = u32(off + 4); return d ? u32(off) / d : null; };
    const short = e => (u16(e + 2) === 4 ? u32(e + 8) : u16(e + 8));
    const ifd0 = entries(u32(4));
    if (ifd0.has(0x010f)) out.make = ascii(ifd0.get(0x010f));
    if (ifd0.has(0x0110)) out.model = ascii(ifd0.get(0x0110));
    let s = null;
    if (ifd0.has(0x8769)) {
      const ex = entries(u32(ifd0.get(0x8769) + 8));
      if (ex.has(0x9003)) s = ascii(ex.get(0x9003));
      if (ex.has(0x829a)) out.shutter = rational(ex.get(0x829a));
      if (ex.has(0x829d)) out.aperture = rational(ex.get(0x829d));
      if (ex.has(0x8827)) out.iso = short(ex.get(0x8827)) || null;
      if (ex.has(0x920a)) out.focal = rational(ex.get(0x920a));
      if (ex.has(0xa434)) out.lens = ascii(ex.get(0xa434));
    }
    if (!s && ifd0.has(0x0132)) s = ascii(ifd0.get(0x0132));
    const m = s && s.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
    if (m && m[1] !== '0000') out.time = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  } catch { /* keep what was read */ }
  return out;
}

const BRANDS = { NIKON: 'Nikon', SONY: 'Sony', FUJIFILM: 'Fujifilm', OLYMPUS: 'Olympus', PANASONIC: 'Panasonic', LEICA: 'Leica', PENTAX: 'Pentax', RICOH: 'Ricoh', HASSELBLAD: 'Hasselblad', SAMSUNG: 'Samsung', SIGMA: 'Sigma', 'OM': 'OM System' };
export function cameraName(make, model) {
  const word = (make || '').trim().split(/\s+/)[0] || '';
  const brand = BRANDS[word.toUpperCase()] ?? (word && word === word.toUpperCase() ? word[0] + word.slice(1).toLowerCase() : word);
  let mdl = (model || '').trim();
  if (word && mdl.toUpperCase().startsWith(word.toUpperCase() + ' ')) mdl = mdl.slice(word.length + 1);
  return [brand, mdl].filter(Boolean).join(' ') || null;
}
const num = (x, dp) => String(Math.round(x * 10 ** dp) / 10 ** dp);
const shutterText = s => (s >= 1 ? `${num(s, 1)} s` : `1/${Math.round(1 / s)} s`);

// Strings for the info panel; "–" for anything missing.
export function formatInfo(meta) {
  const m = meta || {};
  const parts = [];
  if (m.iso) parts.push(`ISO ${m.iso}`);
  if (m.shutter > 0) parts.push(shutterText(m.shutter));
  if (m.aperture > 0) parts.push(`f/${num(m.aperture, 1)}`);
  if (m.focal > 0) parts.push(`${Math.round(m.focal)} mm`);
  return { camera: cameraName(m.make, m.model) || '–', lens: m.lens || '–', exposure: parts.join(' · ') || '–' };
}

export const photoTime = rec => rec.time ?? rec.lastModified ?? rec.added ?? 0;

// Pixel size from the file header (JPEG SOF / PNG IHDR), as displayed (EXIF orientation 5-8 swaps w/h). null if unknown.
export function imageSize(buf) {
  try {
    const v = new DataView(buf);
    if (v.byteLength > 24 && v.getUint32(0) === 0x89504e47) return { w: v.getUint32(16), h: v.getUint32(20) };
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
    let p = 2, orient = 1;
    while (p + 9 <= v.byteLength) {
      if (v.getUint8(p) !== 0xff) return null;
      const m = v.getUint8(p + 1), len = v.getUint16(p + 2);
      if (m === 0xe1 && v.getUint32(p + 4) === 0x45786966) orient = orientationOf(v, p + 10) || 1;
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        const h = v.getUint16(p + 5), w = v.getUint16(p + 7);
        return orient >= 5 && orient <= 8 ? { w: h, h: w } : { w, h };
      }
      if (m === 0xda || m === 0xd9) return null;
      p += 2 + len;
    }
  } catch { /* not an image we know */ }
  return null;
}
function orientationOf(v, t) {
  const le = v.getUint16(t) === 0x4949, ifd = t + v.getUint32(t + 4, le), n = v.getUint16(ifd, le);
  for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (v.getUint16(e, le) === 0x0112) return v.getUint16(e + 8, le); }
  return 1;
}
