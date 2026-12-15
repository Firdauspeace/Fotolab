import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rendered = page => page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
const settle = async page => { await page.waitForTimeout(500); await rendered(page); };
const mean = page => page.locator('#ed-canvas').evaluate(c => {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0;
  for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
  return s / (d.length / 4) / 3;
});
const slide = (page, k, v) => page.locator(`#dev-${k}`).evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); }, v);

export default async function ({ page, base, fx }) {
  await page.goto(base);
  // JPEG: Develop opens first, Exposure brightens, Undo restores, Before shows the original
  await page.setInputFiles('#file-input', [fx('face.jpg')]);
  await page.locator('.tile canvas[data-ready]').waitFor();
  await page.dblclick('.tile[data-name="face.jpg"]');
  await rendered(page);
  assert.equal(await page.locator('#panel-title').textContent(), 'Develop');
  assert.ok(await page.locator('#panel-develop').isVisible());
  assert.match(await page.locator('#ed-dev-src').textContent(), /8-bit/);
  const m0 = await mean(page);
  await slide(page, 'exposure', '1'); await settle(page);
  assert.equal(await page.locator('#dev-exposure-out').textContent(), '+1.00');
  const m1 = await mean(page);
  assert.ok(m1 > m0 + 20, `brighter: ${m0} -> ${m1}`);
  await page.click('#ed-before'); await settle(page);
  assert.ok(Math.abs(await mean(page) - m0) < 1, 'Before is the original');
  await page.click('#ed-after'); await settle(page);
  await page.click('#ed-undo'); await settle(page);
  assert.equal(await page.locator('#dev-exposure').inputValue(), '0');
  assert.ok(Math.abs(await mean(page) - m0) < 1, 'undo restores');
  await slide(page, 'saturation', '-100'); await settle(page);
  const grey = await page.locator('#ed-canvas').evaluate(c => { const d = c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data; return Math.max(d[0], d[1], d[2]) - Math.min(d[0], d[1], d[2]); });
  assert.ok(grey <= 2, `saturation -100 is grey (${grey})`);
  await page.click('#ed-dev-reset'); await settle(page);
  assert.ok(Math.abs(await mean(page) - m0) < 1, 'reset');
  await page.click('#ed-done');

  // RAW whose original is on disk: developed from the RAW data, label says so
  await page.setInputFiles('#file-input', [{ name: 'tiny.dng', mimeType: 'image/x-adobe-dng', buffer: readFileSync(fx('tiny.dng')) }]);
  await page.locator('.tile[data-name="tiny.dng"] canvas[data-ready]').waitFor({ timeout: 60_000 });
  await page.evaluate(async path => {
    const db = await new Promise((r, j) => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); q.onerror = j; });
    const all = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result); });
    const rec = all.find(x => x.name === 'tiny.dng'); rec.source = { path, folder: 'fixtures' };
    await new Promise(r => { const t = db.transaction('photos', 'readwrite'); t.objectStore('photos').put(rec); t.oncomplete = r; });
  }, fx('tiny.dng'));
  await page.reload();
  await page.locator('.tile[data-name="tiny.dng"] canvas[data-ready]').waitFor();
  await page.dblclick('.tile[data-name="tiny.dng"]');
  await page.locator('#ed-dev-src.ok').waitFor({ timeout: 30_000 });
  assert.match(await page.locator('#ed-dev-src').textContent(), /RAW asal.*Test Cam/);
  await settle(page);
  const r0 = await mean(page);
  await slide(page, 'exposure', '-1'); await settle(page);
  assert.ok(await mean(page) < r0 - 15, 'RAW exposure darkens');
  await page.click('#ed-done');
}
