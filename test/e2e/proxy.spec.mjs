import assert from 'node:assert/strict';
import { exportNow } from './export-helper.mjs';

export default async function ({ page, base, fx }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', [fx('big.jpg')]);
  await page.locator('.tile canvas[data-ready]').waitFor();
  // the catalog keeps a 60% proxy to edit on, and the original (browser import: it lives nowhere else)
  const rec = await page.evaluate(async () => {
    const db = await new Promise(r => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); });
    const p = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result[0]); });
    db.close();
    const a = await createImageBitmap(p.blob), b = await createImageBitmap(p.original);
    return { proxy: [a.width, a.height], original: [b.width, b.height], pct: p.proxy };
  });
  assert.deepEqual(rec, { proxy: [2400, 1800], original: [4000, 3000], pct: 60 });
  // the editor works on the proxy and says so
  await page.dblclick('.tile');
  await page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
  assert.match(await page.locator('#dimensions').textContent(), /4000 × 3000 px · proxy 2400 × 1800/);
  assert.match(await page.locator('#ed-dev-src').textContent(), /proxy 60%/);
  // wheel zoom over the picture
  const w0 = (await page.locator('#ed-canvas').boundingBox()).width, c = await page.locator('#ed-canvas').boundingBox();
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await page.mouse.wheel(0, -300); await page.mouse.wheel(0, -300);
  await page.waitForTimeout(200);
  assert.ok((await page.locator('#ed-canvas').boundingBox()).width > w0 * 1.2, 'wheel zooms in');
  await page.keyboard.press('Escape');
  // export comes from the original, full size
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), exportNow(page)]);
  const { readFileSync } = await import('node:fs');
  const buf = readFileSync(await dl.path());
  let k = 2; while (k < buf.length && !(buf[k] === 0xff && buf[k + 1] >= 0xc0 && buf[k + 1] <= 0xc2)) k += 2 + buf.readUInt16BE(k + 2);
  assert.deepEqual([buf.readUInt16BE(k + 7), buf.readUInt16BE(k + 5)], [4000, 3000], 'exported at full size');
  // Tetapan -> Katalog: proxy size choice
  await page.click('#btn-settings'); await page.click('.set-tabs [data-t="catalog"]');
  await page.selectOption('#cat-proxy', '40');
  assert.equal(await page.evaluate(() => localStorage.getItem('fotolab.proxy')), '40');
}
