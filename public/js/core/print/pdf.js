// Minimal PDF 1.4 for print: one page per sheet, each a full-page JPEG (DCTDecode), with TrimBox/BleedBox and an
// optional ICC profile (ICCBased colour). Returns parts for new Blob(parts) so big albums are not copied twice. Pure.
const enc = s => new TextEncoder().encode(s);
const sizeOf = p => p.byteLength ?? p.size ?? p.length;

// pages: [{jpeg (Uint8Array | Blob), wPx, hPx, wPt, hPt, bleedPt}]; icc: Uint8Array | null
export function makePdf(pages, { icc = null, title = 'FotoLab album' } = {}) {
  const parts = [], offsets = [];
  let pos = 0;
  const put = p => { parts.push(p); pos += sizeOf(p); };
  const obj = (n, body, stream = null) => {
    offsets[n] = pos;
    put(enc(`${n} 0 obj\n${body}\n`));
    if (stream) { put(enc('stream\n')); put(stream); put(enc('\nendstream\n')); }
    put(enc('endobj\n'));
  };
  put(enc('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'));
  const n = pages.length, first = icc ? 4 : 3; // 1 catalog, 2 pages, 3 info, [4 icc]
  const pageId = i => first + i * 3, contentId = i => pageId(i) + 1, imageId = i => pageId(i) + 2;
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] >>`);
  obj(3, `<< /Title (${title.replace(/[()\\]/g, '')}) /Producer (FotoLab) >>`);
  if (icc) obj(4, `<< /N 3 /Alternate /DeviceRGB /Length ${icc.length} >>`, icc);
  const f = v => (Math.round(v * 100) / 100).toString();
  pages.forEach((p, i) => {
    const b = p.bleedPt || 0, box = `[0 0 ${f(p.wPt)} ${f(p.hPt)}]`;
    obj(pageId(i), `<< /Type /Page /Parent 2 0 R /MediaBox ${box} /BleedBox ${box} /TrimBox [${f(b)} ${f(b)} ${f(p.wPt - b)} ${f(p.hPt - b)}] /Resources << /XObject << /Im0 ${imageId(i)} 0 R >> >> /Contents ${contentId(i)} 0 R >>`);
    const c = enc(`q ${f(p.wPt)} 0 0 ${f(p.hPt)} 0 0 cm /Im0 Do Q`);
    obj(contentId(i), `<< /Length ${c.length} >>`, c);
    obj(imageId(i), `<< /Type /XObject /Subtype /Image /Width ${p.wPx} /Height ${p.hPx} /ColorSpace ${icc ? '[/ICCBased 4 0 R]' : '/DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${sizeOf(p.jpeg)} >>`, p.jpeg);
  });
  const total = first + n * 3, xref = pos;
  let t = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let k = 1; k < total; k++) t += `${String(offsets[k]).padStart(10, '0')} 00000 n \n`;
  t += `trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  put(enc(t));
  return parts;
}
