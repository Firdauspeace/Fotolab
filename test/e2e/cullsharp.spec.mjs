import assert from 'node:assert/strict';

// Cull's big photo comes from the photo itself at screen size, not the small grid thumbnail
export default async function ({ page, base, fx }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', [fx('big.jpg'), fx('portrait.jpg')]);
  await page.locator('.tile canvas[data-ready]').nth(1).waitFor();
  await page.click('#nav-pick');
  for (const key of [null, 'ArrowRight', 'ArrowLeft']) {
    if (key) await page.keyboard.press(key);
    await page.waitForFunction(() => { const c = document.querySelector('#pick-canvas'); return c && +c.dataset.from >= c.width * 0.95 && c.width > 600; }, null, { timeout: 20000 });
  }
  await page.setViewportSize({ width: 1700, height: 1050 }); await page.waitForTimeout(600);
  await page.waitForFunction(() => { const c = document.querySelector('#pick-canvas'); return +c.dataset.from >= c.width * 0.95; }, null, { timeout: 20000 });
  const r = await page.evaluate(() => { const c = document.querySelector('#pick-canvas'); return [c.width, +c.dataset.from]; });
  assert.ok(r[0] > 700, 'big ' + r);
}
