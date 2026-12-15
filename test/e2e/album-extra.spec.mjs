import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const NAMES = ['face.jpg', 'album/a2_burst.jpg', 'album/a4.jpg', 'album/b1.jpg', 'album/b2.jpg', 'album/b3.jpg'];
function jpegSize(buf) {
  for (let i = 2; i < buf.length;) {
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return null;
}
const drawn = page => page.waitForFunction(() => document.querySelector('#album-canvas')?.dataset.drawn === '1');
const canvasHash = page => page.locator('#album-canvas').evaluate(c => {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0;
  for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) | 0; return h;
});

export default async function ({ page, base, fx, shots }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', NAMES.map(fx));
  await page.waitForFunction(n => document.querySelectorAll('.tile').length === n, NAMES.length);
  await page.click('#nav-album');
  await page.click('#album-build');
  await page.locator('#album-strip .spread-thumb').first().waitFor({ timeout: 90_000 });

  // cover: first in the strip, one page + bleed, photo with a face chosen automatically
  await page.click('#album-strip .cover-thumb');
  await drawn(page);
  assert.equal(await page.locator('#album-pos').textContent(), 'Cover');
  const ca = await page.locator('#album-canvas').evaluate(c => c.width / c.height);
  assert.ok(Math.abs(ca - 4571 / 3071) < 0.01, `cover aspect ${ca}`);
  assert.equal(await page.locator('#album-stage .slot').getAttribute('data-name'), 'face.jpg');

  // change the cover photo with the picker
  await page.click('#album-stage .cover-pick');
  await page.click('#album-picker [data-name="b1.jpg"]');
  await drawn(page);
  assert.equal(await page.locator('#album-stage .slot').getAttribute('data-name'), 'b1.jpg');

  // text on the cover
  const before = await canvasHash(page);
  await page.click('#album-stage .add-text');
  await drawn(page);
  await page.locator('#album-text-panel').waitFor();
  await page.fill('#album-text-input', 'Aisyah & Hakim');
  assert.equal(await page.locator('#album-font button').count(), 50, '50 fonts');
  await page.click('#album-font-cat [data-cat="elegan"]');
  assert.equal(await page.locator('#album-font button:visible').count(), 16, 'filter by category');
  await page.click('#album-font [data-f="cinzel"]');
  await page.click('#album-color [data-c="#000000"]');
  await drawn(page);
  const hCinzel = await canvasHash(page);
  assert.notEqual(hCinzel, before, 'text is drawn');
  await page.click('#album-font-cat [data-cat=""]');
  await page.click('#album-font [data-f="script"]');
  await drawn(page);
  assert.notEqual(await canvasHash(page), hCinzel, 'another font draws differently');
  assert.equal(await page.locator('#album-font [data-f="script"]').getAttribute('class'), 'on');
  const box = await page.locator('#album-stage .text-box').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 60, { steps: 5 }); await page.mouse.up();
  await drawn(page);
  const box2 = await page.locator('#album-stage .text-box').boundingBox();
  assert.ok(box2.y < box.y - 40, `text moved up: ${box.y} -> ${box2.y}`);

  // own crop inside a slot of spread 1: double-click, drag, zoom
  await page.locator('#album-strip .spread-thumb').first().click(); await drawn(page);
  const slot = page.locator('#album-stage .page-L .slot').first();
  const name = await slot.getAttribute('data-name');
  const h0 = await canvasHash(page);
  await slot.dblclick();
  await page.locator('#album-crop-panel').waitFor();
  const sb = await slot.boundingBox();
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await page.mouse.wheel(0, -400);
  await drawn(page);
  await page.mouse.down(); await page.mouse.move(sb.x + sb.width / 2 + 40, sb.y + sb.height / 2, { steps: 4 }); await page.mouse.up();
  await page.waitForTimeout(300); await drawn(page);
  const h1 = await canvasHash(page);
  assert.notEqual(h1, h0, 'crop changed the picture');
  const mid = await page.locator('#album-canvas').evaluate(c => [...c.getContext('2d').getImageData(c.width >> 2, c.height >> 1, 1, 1).data].slice(0, 3));
  assert.ok(mid.some(v => v < 240), `the cropped photo is still drawn, not a blank page: ${mid}`);
  await page.keyboard.press('Escape');
  await page.locator('#album-crop-panel').waitFor({ state: 'hidden' });
  await page.screenshot({ path: `${shots}album-extra.png` });

  // reload keeps cover, text and crop
  await page.reload();
  await page.click('#nav-album');
  await page.locator('#album-strip .spread-thumb').first().click(); await drawn(page);
  assert.equal(await page.locator('#album-stage .page-L .slot').first().getAttribute('data-name'), name);
  assert.equal(await canvasHash(page), h1, 'crop kept after reload');
  await page.click('#album-strip .cover-thumb'); await drawn(page);
  assert.equal(await page.locator('#album-stage .text-box').count(), 1);

  // export: cover first, one page + bleed
  const downloads = [];
  page.on('download', d => downloads.push(d));
  await page.click('#album-export'); await page.locator('#album-export-dlg[open]').waitFor(); await page.click('#ax-go');
  await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /siap export/.test(t.textContent)), null, { timeout: 120_000 });
  await page.waitForTimeout(500);
  const cover = downloads.find(d => d.suggestedFilename() === 'album_cover.jpg');
  assert.ok(cover, downloads.map(d => d.suggestedFilename()).join());
  assert.deepEqual(jpegSize(readFileSync(await cover.path())), [4571, 3071]);
}
