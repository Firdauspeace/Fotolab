// Writers for exported files other than JPEG. Pure, on bytes.
const enc = new TextEncoder();

// Uncompressed 8-bit RGB TIFF (little-endian), with DPI, optional ICC profile, artist and copyright.
// img: {width, height, data RGBA}
export function writeTiff(img, { dpi = 300, icc = null, artist = '', copyright = '', software = 'FotoLab' } = {}) {
  const { width: W, height: H, data } = img, pix = W * H * 3;
  const asc = s => { const b = enc.encode(s); const o = new Uint8Array(b.length + 1); o.set(b); return o; };
  // [tag, type, count, value | bytes]; types: 2 ascii, 3 short, 4 long, 5 rational, 7 undefined
  const e = [[256, 4, 1, W], [257, 4, 1, H], [258, 3, 3, Uint8Array.from([8, 0, 8, 0, 8, 0])], [259, 3, 1, 1], [262, 3, 1, 2],
    [273, 4, 1, 0 /* strip offset, set below */], [277, 3, 1, 3], [278, 4, 1, H], [279, 4, 1, pix],
    [282, 5, 1, null], [283, 5, 1, null], [284, 3, 1, 1], [296, 3, 1, 2], [305, 2, 0, asc(software)]];
  if (artist) e.push([315, 2, 0, asc(artist)]);
  if (copyright) e.push([33432, 2, 0, asc(copyright)]);
  if (icc) e.push([34675, 7, icc.length, icc]);
  e.sort((a, b) => a[0] - b[0]);
  const rat = new Uint8Array(8); new DataView(rat.buffer).setUint32(0, Math.round(dpi), true); new DataView(rat.buffer).setUint32(4, 1, true);
  for (const x of e) if (x[1] === 5) x[3] = rat;
  for (const x of e) if (x[1] === 2) x[2] = x[3].length;
  const ifdOff = 8, ifdLen = 2 + e.length * 12 + 4;
  let extra = ifdOff + ifdLen;
  const blobs = [];
  for (const x of e) {
    const bytes = x[3] instanceof Uint8Array ? x[3] : null;
    if (bytes && bytes.length > 4) { x.off = extra; blobs.push([extra, bytes]); extra += bytes.length + (bytes.length & 1); }
  }
  const stripOff = extra, out = new Uint8Array(stripOff + pix), dv = new DataView(out.buffer);
  out.set([0x49, 0x49, 42, 0]); dv.setUint32(4, ifdOff, true);
  dv.setUint16(ifdOff, e.length, true);
  e.forEach((x, i) => {
    const p = ifdOff + 2 + i * 12, [tag, type, count, v] = x;
    dv.setUint16(p, tag, true); dv.setUint16(p + 2, type, true); dv.setUint32(p + 4, count, true);
    if (tag === 273) dv.setUint32(p + 8, stripOff, true);
    else if (v instanceof Uint8Array) { if (v.length > 4) dv.setUint32(p + 8, x.off, true); else out.set(v, p + 8); }
    else if (type === 3) dv.setUint16(p + 8, v, true);
    else dv.setUint32(p + 8, v, true);
  });
  dv.setUint32(ifdOff + 2 + e.length * 12, 0, true);
  for (const [o, b] of blobs) out.set(b, o);
  for (let i = 0, j = stripOff; i < W * H; i++, j += 3) { out[j] = data[i * 4]; out[j + 1] = data[i * 4 + 1]; out[j + 2] = data[i * 4 + 2]; }
  return out;
}

// PNG: add DPI (pHYs) and Author / Copyright text after the header chunk.
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, body) {
  const o = new Uint8Array(12 + body.length), dv = new DataView(o.buffer);
  dv.setUint32(0, body.length); o.set(enc.encode(type), 4); o.set(body, 8);
  dv.setUint32(8 + body.length, crc32(o.subarray(4, 8 + body.length)));
  return o;
}
export function pngMeta(png, { dpi = 72, artist = '', copyright = '' } = {}) {
  const ppm = Math.round(dpi / 0.0254), phys = new Uint8Array(9), dv = new DataView(phys.buffer);
  dv.setUint32(0, ppm); dv.setUint32(4, ppm); phys[8] = 1;
  const add = [chunk('pHYs', phys)];
  for (const [k, v] of [['Author', artist], ['Copyright', copyright]]) if (v) add.push(chunk('tEXt', enc.encode(`${k}\0${v}`)));
  const at = 8 + 25; // signature + IHDR
  const n = add.reduce((s, c) => s + c.length, 0), out = new Uint8Array(png.length + n);
  out.set(png.subarray(0, at)); let p = at; for (const c of add) { out.set(c, p); p += c.length; } out.set(png.subarray(at), p);
  return out;
}

// Output sharpening (Lightroom-style "Sharpen for"): an unsharp mask sized for screen or paper.
const SHARP = { screen: { r: 0.6, a: [0.35, 0.6, 0.9] }, matte: { r: 1.4, a: [0.5, 0.85, 1.2] }, glossy: { r: 1.0, a: [0.45, 0.75, 1.05] } };
export function sharpenFor(img, medium, level = 'standard') {
  const s = SHARP[medium]; if (!s) return img;
  const amount = s.a[{ low: 0, standard: 1, high: 2 }[level] ?? 1], { width: W, height: H, data: d } = img;
  const r = Math.max(1, Math.round(s.r * 2)), sig = s.r;
  const k = []; let ks = 0; for (let i = -r; i <= r; i++) { const v = Math.exp(-(i * i) / (2 * sig * sig)); k.push(v); ks += v; }
  const L = new Float32Array(W * H); for (let i = 0; i < W * H; i++) L[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  const t = new Float32Array(W * H), b = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let a = 0; for (let i = -r; i <= r; i++) a += L[y * W + Math.min(W - 1, Math.max(0, x + i))] * k[i + r]; t[y * W + x] = a / ks; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let a = 0; for (let i = -r; i <= r; i++) a += t[Math.min(H - 1, Math.max(0, y + i)) * W + x] * k[i + r]; b[y * W + x] = a / ks; }
  for (let i = 0; i < W * H; i++) { // sharpen the brightness only, so colours don't fringe
    const add = (L[i] - b[i]) * amount;
    d[i * 4] = d[i * 4] + add; d[i * 4 + 1] = d[i * 4 + 1] + add; d[i * 4 + 2] = d[i * 4 + 2] + add;
  }
  return img;
}
