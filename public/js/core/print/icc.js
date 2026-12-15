// ICC v2 display profiles built here (no profile files to license): sRGB, and an Adobe RGB (1998) compatible one.
// Plus the pixel conversion sRGB -> Adobe RGB for files that carry that profile. Pure.
const D50 = [0.9642, 1.0, 0.8249];
const PROFILES = {
  srgb: { name: 'sRGB IEC61966-2.1 (FotoLab)', r: [0.4360747, 0.2225045, 0.0139322], g: [0.3850649, 0.7168786, 0.0971045], b: [0.1430804, 0.0606169, 0.7141733], curve: 'srgb' },
  adobe: { name: 'Adobe RGB (1998) compatible (FotoLab)', r: [0.6097559, 0.3111145, 0.0194702], g: [0.2052401, 0.6256560, 0.0608902], b: [0.1492240, 0.0632295, 0.7448387], gamma: 563 / 256 },
};
export const COLOUR_SPACES = [['srgb', 'sRGB (kebanyakan kedai cetak)'], ['adobe', 'Adobe RGB (lab profesional)']];

const s15 = v => Math.round(v * 65536);
function bytes(parts) { const n = parts.reduce((s, p) => s + p.length, 0), out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; }
const u32 = v => Uint8Array.of(v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
const ascii = s => Uint8Array.from([...s].map(c => c.charCodeAt(0) & 127));
const pad4 = a => (a.length % 4 ? bytes([a, new Uint8Array(4 - (a.length % 4))]) : a);
const xyzTag = v => bytes([ascii('XYZ '), new Uint8Array(4), ...v.map(x => { const n = s15(x); return u32(n < 0 ? n + 2 ** 32 : n); })]);
const textTag = s => bytes([ascii('text'), new Uint8Array(4), ascii(s), Uint8Array.of(0)]);
function descTag(s) {
  const a = bytes([ascii(s), Uint8Array.of(0)]);
  return bytes([ascii('desc'), new Uint8Array(4), u32(a.length), a, new Uint8Array(4), new Uint8Array(4), new Uint8Array(2), new Uint8Array(1), new Uint8Array(67)]);
}
const srgbDecode = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
function curveTag(p) {
  if (p.gamma) { const g = Math.round(p.gamma * 256); return bytes([ascii('curv'), new Uint8Array(4), u32(1), Uint8Array.of(g >> 8, g & 255), new Uint8Array(2)]); }
  const n = 1024, t = new Uint8Array(n * 2);
  for (let i = 0; i < n; i++) { const v = Math.round(srgbDecode(i / (n - 1)) * 65535); t[i * 2] = v >> 8; t[i * 2 + 1] = v & 255; }
  return bytes([ascii('curv'), new Uint8Array(4), u32(n), t]);
}

export function buildIcc(id) {
  const p = PROFILES[id]; if (!p) throw new Error(`Profil tak dikenali: ${id}`);
  const trc = curveTag(p);
  const tags = [['desc', descTag(p.name)], ['cprt', textTag('No copyright, use freely')], ['wtpt', xyzTag(D50)],
    ['rXYZ', xyzTag(p.r)], ['gXYZ', xyzTag(p.g)], ['bXYZ', xyzTag(p.b)], ['rTRC', trc], ['gTRC', trc], ['bTRC', trc]];
  const table = 4 + tags.length * 12;
  let off = 128 + table; const entries = [], data = [], seen = new Map();
  for (const [sig, body] of tags) {
    if (seen.has(body)) { const [o, n] = seen.get(body); entries.push(bytes([ascii(sig), u32(o), u32(n)])); continue; }
    const b = pad4(body); seen.set(body, [off, body.length]);
    entries.push(bytes([ascii(sig), u32(off), u32(body.length)])); data.push(b); off += b.length;
  }
  const size = off, h = new Uint8Array(128), v = new DataView(h.buffer);
  v.setUint32(0, size); v.setUint32(8, 0x02100000);
  h.set(ascii('mntr'), 12); h.set(ascii('RGB '), 16); h.set(ascii('XYZ '), 20);
  v.setUint16(24, 2026); v.setUint16(26, 1); v.setUint16(28, 1);
  h.set(ascii('acsp'), 36);
  D50.forEach((x, i) => v.setInt32(68 + i * 4, s15(x)));
  return bytes([h, u32(tags.length), ...entries, ...data]);
}

// ---- sRGB pixels -> Adobe RGB pixels (same look in a colour-managed viewer / RIP) ----
const mul = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, x, k) => s + x * B[k][j], 0)));
const SRGB_XYZ = [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]];
const XYZ_ADOBE = [[2.0413690, -0.5649464, -0.3446944], [-0.9692660, 1.8760108, 0.0415560], [0.0134474, -0.1183897, 1.0154096]];
export const SRGB_TO_ADOBE = mul(XYZ_ADOBE, SRGB_XYZ);
export function srgbToAdobe(img) {
  const d = img.data, M = SRGB_TO_ADOBE, lin = new Float32Array(256), N = 4096, enc = new Uint8Array(N + 1);
  for (let i = 0; i < 256; i++) lin[i] = srgbDecode(i / 255);
  for (let i = 0; i <= N; i++) enc[i] = Math.round((i / N) ** (256 / 563) * 255);
  for (let i = 0; i < d.length; i += 4) {
    const r = lin[d[i]], g = lin[d[i + 1]], b = lin[d[i + 2]];
    for (let c = 0; c < 3; c++) { const v = M[c][0] * r + M[c][1] * g + M[c][2] * b; d[i + c] = enc[Math.round(Math.min(1, Math.max(0, v)) * N)]; }
  }
  return img;
}
