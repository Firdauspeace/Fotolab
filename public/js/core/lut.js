// 3D LUT: data = RGB triples 0..1, red index fastest (same order as .cube).

export function parseCube(text) {
  const bad = why => new Error(`Fail .cube tak sah: ${why}`);
  let size = 0;
  const vals = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const kw = line.split(/\s+/)[0].toUpperCase();
    if (kw === 'LUT_1D_SIZE') throw bad('LUT 1D tak disokong, guna LUT 3D');
    if (kw === 'LUT_3D_SIZE') { size = parseInt(line.split(/\s+/)[1], 10); continue; }
    if (kw === 'DOMAIN_MIN' || kw === 'DOMAIN_MAX') {
      const d = line.split(/\s+/).slice(1).map(Number);
      const want = kw === 'DOMAIN_MIN' ? 0 : 1;
      if (d.some(v => v !== want)) throw bad('DOMAIN bukan 0..1');
      continue;
    }
    if (/^[A-Z_]+/i.test(kw) && isNaN(Number(kw))) continue; // TITLE dan lain-lain
    const p = line.split(/\s+/).map(Number);
    if (p.length < 3 || p.some(Number.isNaN)) throw bad(`baris "${line}"`);
    vals.push(p[0], p[1], p[2]);
  }
  if (!size || size < 2) throw bad('tiada LUT_3D_SIZE');
  if (vals.length !== size ** 3 * 3) throw bad(`jangka ${size ** 3} baris, dapat ${vals.length / 3}`);
  return { size, data: Float32Array.from(vals) };
}

export function buildLut(fn, size = 33) {
  const data = new Float32Array(size ** 3 * 3);
  let o = 0;
  for (let b = 0; b < size; b++)
    for (let g = 0; g < size; g++)
      for (let r = 0; r < size; r++) {
        const out = fn(r / (size - 1), g / (size - 1), b / (size - 1));
        data[o++] = out[0]; data[o++] = out[1]; data[o++] = out[2];
      }
  return { size, data };
}

export const identityLut = (size = 33) => buildLut((r, g, b) => [r, g, b], size);

export function applyLut(img, lut, amount = 1) {
  const { size, data: L } = lut;
  const d = img.data;
  const n = size - 1;
  const idx = new Int32Array(256), frac = new Float32Array(256);
  for (let v = 0; v < 256; v++) {
    const f = (v / 255) * n;
    const i = Math.min(Math.floor(f), n - 1);
    idx[v] = i; frac[v] = f - i;
  }
  const s1 = size, s2 = size * size;
  const a = Math.max(0, Math.min(1, amount)), ia = 1 - a;
  for (let p = 0; p < d.length; p += 4) {
    const r0 = idx[d[p]], g0 = idx[d[p + 1]], b0 = idx[d[p + 2]];
    const fr = frac[d[p]], fg = frac[d[p + 1]], fb = frac[d[p + 2]];
    const base = (r0 + g0 * s1 + b0 * s2) * 3;
    for (let c = 0; c < 3; c++) {
      const o = base + c;
      const c000 = L[o], c100 = L[o + 3], c010 = L[o + s1 * 3], c110 = L[o + s1 * 3 + 3];
      const c001 = L[o + s2 * 3], c101 = L[o + s2 * 3 + 3], c011 = L[o + (s1 + s2) * 3], c111 = L[o + (s1 + s2) * 3 + 3];
      const x00 = c000 + (c100 - c000) * fr, x10 = c010 + (c110 - c010) * fr;
      const x01 = c001 + (c101 - c001) * fr, x11 = c011 + (c111 - c011) * fr;
      const y0 = x00 + (x10 - x00) * fg, y1 = x01 + (x11 - x01) * fg;
      const v = (y0 + (y1 - y0) * fb) * 255;
      d[p + c] = a === 1 ? v : d[p + c] * ia + v * a; // Uint8ClampedArray rounds
    }
  }
}
