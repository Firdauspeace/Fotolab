import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readDpi } from '../../public/js/core/jpegmeta.js';
import { readExif } from '../../public/js/core/exif.js';

const ab = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const jpegSize = buf => { for (let i = 2; i < buf.length;) { const m = buf[i + 1], len = buf.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)]; i += 2 + len; } return null; };
const tileMean = (page, name) => page.locator(`.tile[data-name="${name}"] canvas`).evaluate(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / (d.length / 4) / 3; });
const settled = page => page.waitForFunction(() => document.querySelectorAll('.tile canvas[data-ready]').length === document.querySelectorAll('.tile').length);

export default async function ({ page, base, fx }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', [
    { name: 'full.jpg', mimeType: 'image/jpeg', buffer: readFileSync(fx('exif/full.jpg')) },
    { name: 'blue.jpg', mimeType: 'image/jpeg', buffer: readFileSync(fx('landscape-blue.jpg')) },
    { name: 'face.jpg', mimeType: 'image/jpeg', buffer: readFileSync(fx('face.jpg')) }]);
  await page.waitForFunction(() => document.querySelectorAll('.tile canvas[data-ready]').length === 3);

  // edit blue.jpg: brighter
  await page.dblclick('.tile[data-name="blue.jpg"]');
  await page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
  await page.locator('#dev-exposure').evaluate(el => { el.value = 0.4; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); });
  await page.waitForTimeout(300);
  await page.click('#ed-done');
  await settled(page);

  // Semua / Dah edit / Belum edit
  assert.deepEqual(await page.locator('#lib-filter b').allTextContents(), ['3', '1', '2']);
  assert.ok(await page.locator('.tile[data-name="blue.jpg"].edited').count());
  await page.click('#lib-filter [data-f="edited"]');
  assert.equal(await page.locator('.tile:not([hidden])').count(), 1);
  assert.match(await page.locator('#btn-apply-all').textContent(), /\(1\)/);
  await page.click('#lib-filter [data-f="unedited"]');
  assert.deepEqual(await page.locator('.tile:not([hidden])').evaluateAll(t => t.map(x => x.dataset.name).sort()), ['face.jpg', 'full.jpg']);
  await page.click('#lib-filter [data-f="all"]');
  assert.equal(await page.locator('.tile:not([hidden])').count(), 3);

  // Sebelum / Selepas on the grid
  const after = await tileMean(page, 'blue.jpg');
  await page.click('#lib-before'); await settled(page); await page.waitForTimeout(200);
  const before = await tileMean(page, 'blue.jpg');
  assert.ok(after > before + 8, `before is the original: ${before} < ${after}`);
  await page.click('#lib-after'); await settled(page);

  // large view: Space, arrows, Sebelum / Selepas, Esc
  await page.click('.tile[data-name="blue.jpg"]');
  await page.keyboard.press('Space');
  await page.locator('#viewer[open]').waitFor();
  await page.waitForFunction(() => document.querySelector('#vw-canvas')?.dataset.busy === '0');
  assert.equal(await page.locator('#vw-name').textContent(), 'blue.jpg');
  assert.match(await page.locator('#vw-info').textContent(), /Dah edit/);
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('#vw-name').textContent !== 'blue.jpg');
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(() => document.querySelector('#vw-name').textContent === 'blue.jpg' && document.querySelector('#vw-canvas').dataset.busy === '0');
  await page.click('#vw-before');
  assert.equal(await page.locator('#vw-tag').textContent(), 'SEBELUM');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#viewer[open]').count(), 0);
  await page.click('.tile[data-name="blue.jpg"]'); // unselect

  // Export screen: WhatsApp preset fills size/quality/DPI; custom long side, numbered names, EXIF, watermark
  await page.click('#btn-export');
  await page.locator('#export[open]').waitFor();
  await page.click('.ex-chips [data-p="whatsapp"]');
  assert.equal(await page.locator('#ex-size').inputValue(), 'long');
  assert.equal(await page.locator('#ex-long').inputValue(), '2048');
  assert.equal(await page.locator('#ex-dpi').inputValue(), '72');
  await page.fill('#ex-long', '120');
  assert.match(await page.locator('#ex-summary').textContent(), /3 gambar/);
  await page.fill('#ex-dpi', '240');
  await page.check('input[name="ex-n"][value="seq"]');
  await page.fill('#ex-prefix', 'Majlis A');
  assert.equal(await page.locator('#ex-name-eg').textContent(), 'Majlis A_001.jpg');
  await page.check('#ex-exif');
  await page.setInputFiles('#ex-wm-file', { name: 'logo.png', mimeType: 'image/png', buffer: readFileSync(fx('magenta.png')) });
  await page.locator('#ex-wm-box:not([hidden])').waitFor();
  await page.selectOption('#ex-wm-corner', 'tl');
  await page.fill('#ex-wm-size', '40');
  await page.locator('#ex-wm-op').evaluate(el => { el.value = 100; el.dispatchEvent(new Event('input')); });
  // pre-export check: two photos are not edited
  await page.click('#ex-go');
  await page.locator('#ex-all').waitFor();
  assert.match(await page.locator('.ex-warn b').textContent(), /2 daripada 3/, await page.locator('.ex-list').textContent());
  assert.equal(await page.locator('.ex-list li').count(), 2);
  assert.match(await page.locator('.ex-list').textContent(), /Belum diedit/);
  const downloads = [];
  page.on('download', d => downloads.push(d));
  await page.click('#ex-skip-flag'); // only the edited one
  await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /siap export/.test(t.textContent)));
  await page.waitForTimeout(400);
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].suggestedFilename(), 'Majlis A_001.jpg');
  const buf = readFileSync(await downloads[0].path());
  assert.deepEqual(jpegSize(buf), [120, 80]);
  assert.equal(readDpi(new Uint8Array(buf)), 240);
  const wmPx = await page.evaluate(async b64 => {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))]));
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
    return [...g.getImageData(8, 6, 1, 1).data].slice(0, 3);
  }, buf.toString('base64'));
  assert.ok(wmPx[0] > 180 && wmPx[1] < 90 && wmPx[2] > 180, `magenta logo top-left: ${wmPx}`);

  // EXIF kept for the camera photo; settings remembered
  downloads.length = 0;
  await page.click('.tile[data-name="full.jpg"]');
  await page.click('#btn-export');
  await page.locator('#export[open]').waitFor();
  assert.equal(await page.locator('#ex-prefix').inputValue(), 'Majlis A');
  assert.ok(await page.locator('input[name="ex-w"][value="sel"]').isChecked());
  await page.uncheck('#ex-wm');
  await page.click('#ex-go');
  await page.locator('#ex-all').click();
  await page.waitForFunction(() => [...document.querySelectorAll('.toast')].filter(t => /siap export/.test(t.textContent)).length >= 2);
  await page.waitForTimeout(400);
  const m = readExif(ab(readFileSync(await downloads[0].path())));
  assert.equal(m.model, 'NIKON Z 6_2');
  assert.equal(m.lens, 'NIKKOR Z 85mm f/1.8 S');
  assert.equal(m.iso, 800);
}
