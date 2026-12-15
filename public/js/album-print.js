// Print side of the album: checks per sheet (resolution on paper, safe area, spine), the guides drawn over the
// spread, and the export screen (JPEG per spread and/or one PDF, DPI, bleed, colour space).
import { $, toast, progress } from './ui.js';
import { sheetOf, sheetSlots, cropFor, textRect } from './album-render.js';
import { itemRect, designTextRect, photoInner, designCrop } from './design-render.js';
import { faceBoxes } from './core/album/crop.js';
import { photoDpi, sheetIssues, safeAreas, dpiLevel, ISSUE_TEXT } from './core/print/check.js';
import { COLOUR_SPACES } from './core/print/icc.js';
import { makePdf } from './core/print/pdf.js';
import { DB } from './store.js';

const measure = new OffscreenCanvas(1, 1).getContext('2d');

// faces (normalised to the photo) inside crop c, as rects in the slot r
const facesIn = (faces, c, r) => faceBoxes(faces).map(f => ({ x: r.x + ((f.x - c.x) / c.w) * r.w, y: r.y + ((f.y - c.y) / c.h) * r.h, w: (f.w / c.w) * r.w, h: (f.h / c.h) * r.h }))
  .filter(f => f.x + f.w > r.x && f.y + f.h > r.y && f.x < r.x + r.w && f.y < r.y + r.h);

// Photos and texts on a sheet with their print geometry. info: Map id -> {aspect, faces}; pixels(id) -> {w, h} | null;
// name(id) -> file name.
export function sheetContent(sheet, info, pixels, name) {
  const { sp } = sheet, photos = [], texts = [];
  const add = (id, crop, rect) => {
    const px = pixels(id), meta = info.get(id); if (!meta) return;
    const c = { w: Math.min(1, crop.w), h: Math.min(1, crop.h) };
    photos.push({ id, name: name(id), rect, dpi: px ? photoDpi(px.w, px.h, c, rect, sp.dpi) : 9999, faces: facesIn(meta.faces, crop, rect) });
  };
  if (sheet.design) {
    for (const it of sheet.design.items) {
      if (it.hidden) continue;
      if (it.kind === 'photo' && it.photo && info.get(it.photo)) { const r = itemRect(it, sp), inner = photoInner(it, r, sp); add(it.photo, designCrop(it, info.get(it.photo), inner.w / inner.h), inner); }
      if (it.kind === 'text' && String(it.text).trim()) texts.push({ text: it.text, rect: designTextRect(measure, it, sp) });
    }
  } else {
    for (const s of sheetSlots(sheet)) { const meta = info.get(s.id); if (meta) add(s.id, cropFor(meta, sheet.pages[s.page].page, s.id, s.rect.w / s.rect.h), s.rect); }
    sheet.pages.forEach(({ page }, pi) => (page.texts ?? []).forEach(t => { if (String(t.text).trim()) texts.push({ text: t.text, rect: textRect(measure, sheet, pi, t) }); }));
  }
  return { photos, texts };
}

// [{index (-1 = cover), kind, name, dpi?}]
export function albumIssues(album, info, pixels, name) {
  const out = [];
  for (let i = -1; i < album.spreads.length; i++) {
    if (i < 0 && !(album.cover?.photo || album.cover?.texts?.length)) continue;
    const sheet = sheetOf(album, i), c = sheetContent(sheet, info, pixels, name);
    for (const is of sheetIssues(sheet.sp, c.photos, c.texts)) out.push({ index: i, ...is });
  }
  return out;
}

// ---- guides over the spread on screen ----
export function drawGuides(stage, sheet, scale, info, pixels, name) {
  stage.querySelector('.print-guides')?.remove();
  const { sp } = sheet, { trim, safe, spine } = safeAreas(sp), S = v => v * scale;
  const g = document.createElement('div'); g.className = 'print-guides';
  const rect = (r, cls) => `<rect x="${S(r.x)}" y="${S(r.y)}" width="${S(r.w)}" height="${S(r.h)}" class="${cls}"/>`;
  g.innerHTML = `<svg width="${S(sp.W)}" height="${S(sp.H)}" style="width:${S(sp.W)}px;height:${S(sp.H)}px">${[{ x: 0, y: 0, w: sp.W, h: trim.y }, { x: 0, y: trim.y + trim.h, w: sp.W, h: sp.H - trim.y - trim.h }, { x: 0, y: trim.y, w: trim.x, h: trim.h }, { x: trim.x + trim.w, y: trim.y, w: sp.W - trim.x - trim.w, h: trim.h }].map(r => rect(r, 'bleed')).join('')}${rect(trim, 'trim')}${rect(safe, 'safe')}${spine ? rect(spine, 'spine') : ''}</svg>`;
  const c = sheetContent(sheet, info, pixels, name);
  for (const p of c.photos) {
    const lv = dpiLevel(p.dpi); if (!lv) continue;
    const b = document.createElement('span'); b.className = `dpi-badge ${lv}`; b.textContent = `${p.dpi} DPI`;
    b.title = ISSUE_TEXT[lv]; Object.assign(b.style, { left: `${S(p.rect.x) + 6}px`, top: `${S(p.rect.y) + 6}px` });
    g.append(b);
  }
  const legend = document.createElement('div'); legend.className = 'pg-legend';
  legend.innerHTML = '<span class="l-bleed">Bleed (dipotong)</span><span class="l-trim">Garis potong</span><span class="l-safe">Kawasan selamat</span>' + (spine ? '<span class="l-spine">Lipatan</span>' : '');
  g.append(legend);
  stage.append(g);
}

// ---- export screen ----
const KEY = 'fotolab.albumExport';
const opts = () => { try { return { format: 'jpeg', dpi: 300, bleedMm: 3, colour: 'srgb', ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { format: 'jpeg', dpi: 300, bleedMm: 3, colour: 'srgb' }; } };
let dlg = null;
// ctx: {album, info (Map), pixels(id), name(id), goTo(i)}
export function openAlbumExport(ctx) {
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'album-export-dlg'; document.body.append(dlg); }
  const o = opts(), issues = albumIssues(ctx.album, ctx.info, ctx.pixels, ctx.name);
  const where = i => (i < 0 ? 'Cover' : `Spread ${i + 1}`);
  dlg.innerHTML = `
    <div class="bulk-head"><h2>Export album untuk cetak</h2><button class="x" id="ax-x" aria-label="Tutup">✕</button></div>
    <div class="ax-grid">
      <label>Format <select id="ax-format"><option value="jpeg">JPEG setiap spread</option><option value="pdf">PDF satu fail</option><option value="both">JPEG dan PDF</option></select></label>
      <label>Resolusi <select id="ax-dpi"><option value="300">300 DPI (cetak biasa)</option><option value="240">240 DPI</option><option value="200">200 DPI (fail lebih kecil)</option></select></label>
      <label>Bleed <select id="ax-bleed"><option value="3">3 mm</option><option value="5">5 mm</option><option value="0">Tiada</option></select></label>
      <label>Ruang warna <select id="ax-colour">${COLOUR_SPACES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
    </div>
    <p class="dim small">Tanya kedai cetak saiz bleed dan ruang warna yang mereka mahu. Kalau tak pasti: 3 mm, sRGB. Profil warna disimpan dalam fail. CMYK dibuat oleh kedai cetak.</p>
    <h3>Semakan cetak</h3>
    ${issues.length ? `<ul class="ax-issues">${issues.map(is => `<li data-i="${is.index}"><b>${where(is.index)}</b> <span>${is.name}</span> <i class="flag">${ISSUE_TEXT[is.kind]}${is.dpi ? ` (${is.dpi} DPI)` : ''}</i></li>`).join('')}</ul><p class="dim small">Klik untuk buka spread tu. Awak masih boleh export.</p>` : '<p class="good">✓ Tiada masalah dijumpai: semua gambar cukup tajam, teks dan muka dalam kawasan selamat.</p>'}
    <div class="btns"><button id="ax-cancel" class="outline">Batal</button><button id="ax-go" class="primary">Export</button></div>`;
  const q = s => dlg.querySelector(s);
  q('#ax-format').value = o.format; q('#ax-dpi').value = String(o.dpi); q('#ax-bleed').value = String(o.bleedMm); q('#ax-colour').value = o.colour;
  q('#ax-x').onclick = q('#ax-cancel').onclick = () => dlg.close();
  q('.ax-issues')?.addEventListener('click', e => { const li = e.target.closest('li'); if (li) { dlg.close(); ctx.goTo(+li.dataset.i); } });
  q('#ax-go').onclick = () => {
    const sel = { format: q('#ax-format').value, dpi: +q('#ax-dpi').value, bleedMm: +q('#ax-bleed').value, colour: q('#ax-colour').value };
    localStorage.setItem(KEY, JSON.stringify(sel)); dlg.close(); exportAlbum(ctx, sel);
  };
  dlg.showModal();
}

async function save(dir, name, blob) {
  if (dir) { const ws = await (await dir.getFileHandle(name, { create: true })).createWritable(); await ws.write(blob); await ws.close(); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

async function exportAlbum({ album, info }, o) {
  let dir = null;
  if (window.showDirectoryPicker) {
    try { dir = await window.showDirectoryPicker({ mode: 'readwrite', id: 'fotolab-album' }); }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const n = album.spreads.length, meta = Object.fromEntries(info), errors = [], pages = [];
  const withCover = !!(album.cover?.photo || album.cover?.texts?.length), jpg = o.format !== 'pdf', pdf = o.format !== 'jpeg';
  const w = new Worker(new URL('./album-worker.js', import.meta.url), { type: 'module', name: DB });
  $('#album-export').disabled = true;
  progress(0, n, 'Export album');
  try {
    for (let i = withCover ? -1 : 0; i < n; i++) {
      const res = await new Promise(r => { w.onmessage = e => r(e.data); w.onerror = e => r({ error: e.message }); w.postMessage({ album, index: i, info: meta, print: o }); });
      const name = i < 0 ? 'album_cover.jpg' : `album_spread_${String(i + 1).padStart(2, '0')}.jpg`;
      if (res.error) { errors.push(`${name}: ${res.error}`); continue; }
      if (jpg) await save(dir, name, res.blob);
      if (pdf) pages.push({ jpeg: res.blob, wPx: res.w, hPx: res.h, wPt: (res.w / o.dpi) * 72, hPt: (res.h / o.dpi) * 72, bleedPt: (res.bleed / o.dpi) * 72 });
      progress(Math.max(0, i + 1), n, 'Export album');
    }
    if (pdf && pages.length) {
      const { buildIcc } = await import('./core/print/icc.js');
      await save(dir, 'album.pdf', new Blob(makePdf(pages, { icc: buildIcc(o.colour) }), { type: 'application/pdf' }));
    }
  } finally { w.terminate(); progress(1, 1); $('#album-export').disabled = false; }
  if (errors.length) toast(`${errors.length} spread gagal: ${errors[0]}`, { error: true });
  const what = [jpg && `${n - errors.length} spread${withCover ? ' + cover' : ''} JPEG`, pdf && 'album.pdf'].filter(Boolean).join(' dan ');
  toast(`${what} siap export (${o.dpi} DPI, bleed ${o.bleedMm} mm, ${o.colour === 'adobe' ? 'Adobe RGB' : 'sRGB'}).`);
}
