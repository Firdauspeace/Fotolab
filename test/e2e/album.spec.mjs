import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const NAMES = ['a1_burst.jpg', 'a2_burst.jpg', 'a3_burst.jpg', 'a4.jpg', 'b1.jpg', 'b2.jpg', 'b3.jpg'];

// Width x height from a JPEG's SOF marker.
function jpegSize(buf) {
  for (let i = 2; i < buf.length;) {
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return null;
}

const slotNames = page => page.locator('#album-stage .slot').evaluateAll(els => els.map(e => e.dataset.name));
const allNames = async page => {
  const out = [];
  const n = await page.locator('#album-strip .spread-thumb').count();
  for (let i = 0; i < n; i++) { await page.locator('#album-strip .spread-thumb').nth(i).click(); await waitDrawn(page); out.push(...await slotNames(page)); }
  return out;
};
const waitDrawn = page => page.waitForFunction(() => document.querySelector('#album-canvas')?.dataset.drawn === '1');

export default async function ({ page, base, fx, shots }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', NAMES.map(n => fx(`album/${n}`)));
  await page.waitForFunction(() => document.querySelectorAll('.tile').length === 7);

  await page.click('#nav-album');
  assert.equal(await page.locator('#view-photos').isHidden(), true);
  await page.locator('#album-empty').waitFor();
  await page.click('#album-build');
  await page.locator('#album-strip .spread-thumb').nth(1).waitFor({ timeout: 90_000 });
  assert.equal(await page.locator('#album-strip .spread-thumb').count(), 2);
  assert.match(await page.locator('#album-info').textContent(), /5 gambar/);
  await waitDrawn(page);
  assert.equal(await page.locator('#album-stage .page-L').getAttribute('data-tpl'), 'hero');

  // burst collapsed to the sharpest frame
  const names = await allNames(page);
  assert.equal(names.length, 5, names.join());
  assert.ok(names.includes('a2_burst.jpg') && !names.includes('a1_burst.jpg') && !names.includes('a3_burst.jpg'), names.join());

  // Tukar layout on the 2-photo page of spread 2
  await page.locator('#album-strip .spread-thumb').nth(1).click(); await waitDrawn(page);
  const tpl0 = await page.locator('#album-stage .page-R').getAttribute('data-tpl');
  await page.click('#album-stage .page-R .relayout');
  await waitDrawn(page);
  const tpl1 = await page.locator('#album-stage .page-R').getAttribute('data-tpl');
  assert.notEqual(tpl1, tpl0);

  // drag one photo onto another to swap
  const before = await slotNames(page);
  const a = await page.locator('#album-stage .page-R .slot').nth(0).boundingBox();
  const b = await page.locator('#album-stage .page-R .slot').nth(1).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 }); await page.mouse.up();
  await waitDrawn(page);
  const after = await slotNames(page);
  assert.deepEqual(after, [before[0], before[2], before[1]]);
  await page.waitForFunction(() => [...document.querySelectorAll('.spread-thumb canvas')].every(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) if (d[i] < 250) return true; return false; }));
  await page.screenshot({ path: `${shots}album.png` });

  // reload keeps the album
  await page.reload();
  await page.click('#nav-album');
  await page.locator('#album-strip .spread-thumb').nth(1).waitFor();
  await page.locator('#album-strip .spread-thumb').nth(1).click(); await waitDrawn(page);
  assert.deepEqual(await slotNames(page), after);
  assert.equal(await page.locator('#album-stage .page-R').getAttribute('data-tpl'), tpl1);

  // export: one full-size JPEG per spread (default 10x15 pages = 10x30 spread, 300 DPI + 3 mm bleed)
  assert.equal(await page.locator('#album-size').inputValue(), '10x15');
  const downloads = [];
  page.on('download', d => downloads.push(d));
  await page.click('#album-export'); await page.locator('#album-export-dlg[open]').waitFor(); await page.click('#ax-go');
  await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /spread \+ cover JPEG siap export/.test(t.textContent)), null, { timeout: 120_000 });
  await page.waitForTimeout(500);
  assert.deepEqual(downloads.map(d => d.suggestedFilename()).sort(), ['album_cover.jpg', 'album_spread_01.jpg', 'album_spread_02.jpg']);
  for (const d of downloads.filter(d => d.suggestedFilename().startsWith('album_spread'))) assert.deepEqual(jpegSize(readFileSync(await d.path())), [9071, 3071]);
}
