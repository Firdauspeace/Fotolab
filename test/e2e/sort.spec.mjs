import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export default async function ({ page, base, fx }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', [{ name: 'full.jpg', mimeType: 'image/jpeg', buffer: readFileSync(fx('exif/full.jpg')) }, { name: 'none.jpg', mimeType: 'image/jpeg', buffer: readFileSync(fx('exif/none.jpg')) }, { name: 'tiny.dng', mimeType: 'image/x-adobe-dng', buffer: readFileSync(fx('tiny.dng')) }]);
  await page.locator('.tile[data-name="tiny.dng"] canvas[data-ready]').waitFor({ timeout: 60_000 });
  assert.equal(await page.locator('.grp-head').count(), 0, 'import order has no headers');
  await page.selectOption('#lib-sort', 'camera');
  const heads = await page.locator('.grp-head b').allTextContents();
  assert.deepEqual(heads, ['FotoLab Test Cam', 'Nikon Z 6_2', 'Tanpa maklumat']);
  // remembered after reload
  await page.reload();
  await page.locator('.tile canvas[data-ready]').first().waitFor();
  assert.equal(await page.locator('#lib-sort').inputValue(), 'camera');
  assert.equal(await page.locator('.grp-head').count(), 3);
  // one photo selected: its camera info shows
  await page.click('.tile[data-name="full.jpg"]');
  assert.ok(await page.locator('#photo-info').isVisible());
  assert.equal(await page.locator('#pi-camera').textContent(), 'Nikon Z 6_2');
  assert.equal(await page.locator('#pi-lens').textContent(), 'NIKKOR Z 85mm f/1.8 S');
  assert.equal(await page.locator('#pi-exposure').textContent(), 'ISO 800 · 1/200 s · f/2.8 · 85 mm');
  assert.equal(await page.locator('#pi-when').textContent(), 'Sabtu, 12 Dis 2026 · 14:05');
  await page.click('.tile[data-name="none.jpg"]');
  assert.equal(await page.locator('#pi-lens').textContent(), '–');
  // clicking a header selects that group
  await page.click('.grp-head:has-text("Tanpa maklumat")');
  assert.match(await page.locator('#status-count').textContent(), /1 dipilih/);
  await page.selectOption('#lib-sort', 'scene');
  assert.ok((await page.locator('.grp-head b').first().textContent()).startsWith('Babak 1'));
  await page.selectOption('#lib-sort', 'import');
}
