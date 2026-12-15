// Print checks for an album sheet: photos too small for their size on paper, text or faces outside the safe area or in
// the spine. Works on rectangles in print pixels. Pure.
export const SAFE_IN = 0.25, SPINE_IN = 0.2, DPI_LOW = 200, DPI_BAD = 150;
export const ISSUE_TEXT = {
  kabur: 'Gambar terlalu kecil: akan kabur bila dicetak',
  rendah: 'Resolusi rendah: mungkin kurang tajam',
  teks: 'Teks di luar kawasan selamat (mungkin terpotong)',
  muka: 'Muka dekat tepi potong',
  lipatan: 'Muka jatuh di lipatan tengah',
};

// Effective print resolution of a photo: source pixels actually shown / inches on paper.
// srcW x srcH: the photo's pixels (after its own crop in the editor); crop: part used in the slot (fractions);
// slot: w x h in print px at `dpi`.
export function photoDpi(srcW, srcH, crop, slot, dpi) {
  const wIn = slot.w / dpi, hIn = slot.h / dpi;
  return Math.round(Math.min((srcW * crop.w) / wIn, (srcH * crop.h) / hIn));
}
export const dpiLevel = d => (d < DPI_BAD ? 'kabur' : d < DPI_LOW ? 'rendah' : null);

// Safe rectangles of a sheet (sp from geometry): inside the trim by SAFE_IN; spreads also keep clear of the spine.
export function safeAreas(sp) {
  const m = SAFE_IN * sp.dpi, b = sp.bleed;
  const trim = { x: b, y: b, w: sp.trimW, h: sp.trimH };
  const safe = { x: b + m, y: b + m, w: sp.trimW - 2 * m, h: sp.trimH - 2 * m };
  const spine = sp.cover ? null : { x: b + sp.trimW / 2 - SPINE_IN * sp.dpi, y: b, w: 2 * SPINE_IN * sp.dpi, h: sp.trimH };
  return { trim, safe, spine };
}
const inside = (r, s, tol = 1) => r.x >= s.x - tol && r.y >= s.y - tol && r.x + r.w <= s.x + s.w + tol && r.y + r.h <= s.y + s.h + tol;
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// photos: [{name, dpi, faces: [rect px]}], texts: [{text, rect px}] -> [{kind, name}]
export function sheetIssues(sp, photos, texts) {
  const { safe, spine } = safeAreas(sp), out = [];
  for (const p of photos) {
    const lv = dpiLevel(p.dpi); if (lv) out.push({ kind: lv, name: p.name, dpi: p.dpi });
    if (p.faces.some(f => !inside(f, safe))) out.push({ kind: 'muka', name: p.name });
    if (spine && p.faces.some(f => meets(f, spine))) out.push({ kind: 'lipatan', name: p.name });
  }
  for (const t of texts) if (!inside(t.rect, safe) || (spine && meets(t.rect, spine))) out.push({ kind: 'teks', name: `“${String(t.text).split('\n')[0].slice(0, 24)}”` });
  return out;
}
