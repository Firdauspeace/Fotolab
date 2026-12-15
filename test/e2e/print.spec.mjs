import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readDpi, readIcc } from '../../public/js/core/jpegmeta.js';

const waitDrawn = page => page.waitForFunction(() => document.querySelector('#album-canvas')?.dataset.drawn === '1');
const jpegSize = buf => { for (let i = 2; i < buf.length;) { const m = buf[i + 1], len = buf.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)]; i += 2 + len; } return null; };

export default async function ({ page, base, fx }) {
  await page.goto(base);
  // a tiny photo (160 px) next to normal ones: it must be flagged as too small for print
  await page.setInputFiles('#file-input', [fx('album/a4.jpg'), fx('album/b1.jpg'), fx('tiny-face.jpg')]);
  await page.waitForFunction(() => document.querySelectorAll('.tile canvas[data-ready]').length === 3);
  await page.click('#nav-album');
  // portrait album
  await page.selectOption('#album-size', '12x8');
  await page.click('#album-build');
  await page.locator('#album-strip .spread-thumb').first().waitFor({ timeout: 90_000 });
  await waitDrawn(page);

  // guides: bleed, trim, safe area, spine; small photos get a DPI badge
  await page.click('#album-guides');
  await waitDrawn(page);
  assert.equal(await page.locator('.print-guides svg .trim').count(), 1);
  assert.equal(await page.locator('.print-guides svg .safe').count(), 1);
  assert.equal(await page.locator('.print-guides svg .spine').count(), 1);
  let badges = 0;
  for (let i = 0; i < 4; i++) {
    badges += await page.locator('.dpi-badge').count();
    if (await page.locator('#album-next').isDisabled()) break;
    await page.click('#album-next'); await waitDrawn(page);
  }
  assert.ok(badges >= 1, 'tiny photo flagged on the spread');

  // export screen: checks list, PDF + JPEG, Adobe RGB, 240 DPI, 5 mm bleed
  const downloads = [];
  page.on('download', d => downloads.push(d));
  await page.click('#album-export');
  await page.locator('#album-export-dlg[open]').waitFor();
  assert.match(await page.locator('.ax-issues').textContent(), /tiny-face\.jpg.*(kabur|kurang tajam)/);
  await page.selectOption('#ax-format', 'both');
  await page.selectOption('#ax-dpi', '240');
  await page.selectOption('#ax-bleed', '5');
  await page.selectOption('#ax-colour', 'adobe');
  await page.click('#ax-go');
  await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /album\.pdf siap export/.test(t.textContent)), null, { timeout: 180_000 });
  await page.waitForTimeout(800);
  const names = downloads.map(d => d.suggestedFilename());
  assert.ok(names.includes('album.pdf') && names.includes('album_spread_01.jpg'), names.join());
  const spread = readFileSync(await downloads.find(d => d.suggestedFilename() === 'album_spread_01.jpg').path());
  // 8x12 portrait pages: spread 16 x 12 in, + 5 mm bleed each side, at 240 DPI
  const b = (5 / 25.4) * 240;
  assert.deepEqual(jpegSize(spread), [Math.round(16 * 240 + 2 * b), Math.round(12 * 240 + 2 * b)]);
  assert.equal(readDpi(new Uint8Array(spread)), 240);
  assert.match(Buffer.from(readIcc(new Uint8Array(spread))).toString('latin1'), /Adobe RGB \(1998\) compatible/);
  // the PDF opens in a real PDF reader, one page per sheet, trim box inside the bleed
  const pdfPath = join(tmpdir(), `fotolab-${Date.now()}.pdf`);
  writeFileSync(pdfPath, readFileSync(await downloads.find(d => d.suggestedFilename() === 'album.pdf').path()));
  const infoTxt = execFileSync('pdfinfo', ['-box', pdfPath], { encoding: 'utf8' });
  const sheets = names.filter(n => n.endsWith('.jpg')).length;
  assert.match(infoTxt, new RegExp(`Pages:\\s+${sheets}`));
  assert.match(infoTxt, /TrimBox:\s+14\.17\s+14\.17/);
}
