import assert from 'node:assert/strict';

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
  await page.getByText('dilangkau').first().waitFor();
  assert.equal(await page.locator('.tile').count(), 2);

  const before = await centre(page, 'portrait-orient6.jpg');
  assert.ok(before.h > before.w, `portrait should be upright, got ${before.w}x${before.h}`);

  await page.setInputFiles('#preset-input', [fx('warm.cube'), fx('sample.xmp')]);
  await page.getByText('Clarity2012').first().waitFor();
  await page.selectOption('#preset-select', { label: 'Warm Test' });
  await page.click('#btn-apply-all');
  await page.waitForFunction(() => document.querySelectorAll('.tile canvas[data-ready]').length === 2 && !document.querySelector('.tile canvas:not([data-ready])'));
  await page.waitForTimeout(300);
  const after = await centre(page, 'portrait-orient6.jpg');
  assert.ok(after.r > before.r + 10 && after.b < before.b - 10, `warmer: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
  assert.equal(await tile(page, 'portrait-orient6.jpg').locator('.badge').textContent(), 'Warm Test');

  // reload keeps library and presets
  await page.reload();
  await tile(page, 'portrait-orient6.jpg').locator('canvas[data-ready]').waitFor();
  assert.ok((await page.locator('#preset-select option').allTextContents()).includes('Warm Test'));

  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btn-export')]);
  assert.match(download.suggestedFilename(), /_fotolab\.jpg$/);
  await page.screenshot({ path: `${shots}library.png` });
}
