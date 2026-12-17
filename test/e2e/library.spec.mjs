import assert from 'node:assert/strict';
import { exportNow } from './export-helper.mjs';

const tile = (page, name) => page.locator(`.tile[data-name="${name}"]`);
const centre = (page, name) => tile(page, name).locator('canvas').evaluate(c => {
  const d = c.getContext('2d').getImageData(c.width >> 1, (c.height * 3) >> 2, 1, 1).data;
  return { r: d[0], g: d[1], b: d[2], w: c.width, h: c.height };
});

export default async function ({ page, base, fx, shots }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', [fx('portrait-orient6.jpg'), fx('landscape-blue.jpg'), fx('fake.CR3')]);
  await tile(page, 'landscape-blue.jpg').locator('canvas[data-ready]').waitFor();
  await tile(page, 'portrait-orient6.jpg').locator('canvas[data-ready]').waitFor();
  await page.getByText('Adobe DNG Converter').first().waitFor(); // fake.CR3 is tried as RAW and fails with clear advice
  assert.match(await page.locator('.toast.error').first().textContent(), /fake\.CR3.*belum disokong/);
  assert.equal(await page.locator('.tile').count(), 2);

  const before = await centre(page, 'portrait-orient6.jpg');
  assert.ok(before.h > before.w, `portrait should be upright, got ${before.w}x${before.h}`);

  await page.click('#lib-batch');
  await page.setInputFiles('#preset-input', [fx('warm.cube'), fx('sample.xmp')]);
  await page.getByText('Clarity2012').first().waitFor();
  await page.click('.preset-card:has-text("Warm Test")');
  assert.equal(await page.locator('.preset-card.on').textContent().then(t => t.includes('Warm Test')), true);
  await page.click('#btn-apply-all');
  // preview first, then apply
  await page.waitForFunction(() => document.querySelector('#bulk')?.dataset.ready === '1');
  assert.equal(await page.locator('#bulk figure').count(), 2);
  await page.click('#bulk-go');
  await page.getByText('2 gambar diubah').first().waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.tile canvas[data-ready]').length === 2 && !document.querySelector('.tile canvas:not([data-ready])'));
  await page.waitForTimeout(300);
  const after = await centre(page, 'portrait-orient6.jpg');
  assert.ok(after.r > before.r + 10 && after.b < before.b - 10, `warmer: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
  assert.equal(await tile(page, 'portrait-orient6.jpg').locator('.badge').textContent(), 'Warm Test');

  // reload keeps library and presets
  await page.reload();
  await tile(page, 'portrait-orient6.jpg').locator('canvas[data-ready]').waitFor();
  assert.ok((await page.locator('.preset-card .pname').allTextContents()).includes('Warm Test'));
  assert.match(await page.locator('#btn-apply-all').textContent(), /Apply ke semua \(2\)/);
  await page.click('.tile[data-name="portrait-orient6.jpg"]');
  assert.match(await page.locator('#btn-export').textContent(), /Eksport 1 gambar/);
  assert.match(await page.locator('#btn-apply-sel').textContent(), /Apply ke 1 dipilih/);
  await page.click('.tile[data-name="portrait-orient6.jpg"]');

  const [download] = await Promise.all([page.waitForEvent('download'), exportNow(page)]);
  assert.match(download.suggestedFilename(), /_fotolab\.jpg$/);
  await page.screenshot({ path: `${shots}library.png` });
}
