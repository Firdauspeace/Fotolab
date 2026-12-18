import assert from 'node:assert/strict';

const rendered = page => page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
const settle = async page => { await page.waitForTimeout(400); await rendered(page); };
const aspect = page => page.locator('#ed-canvas').evaluate(c => c.width / c.height);

export default async function ({ page, base, fx }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', [fx('landscape-blue.jpg')]);
  await page.locator('.tile canvas[data-ready]').waitFor();
  await page.dblclick('.tile[data-name="landscape-blue.jpg"]');
  await rendered(page);
  assert.equal(await page.locator('#ed-undo').isDisabled(), true);

  // 1: straighten, 2: crop 1:1 (seen on the Warna tab), 3: a text layer
  await page.click('#tab-compose');
  await page.locator('#ed-rotate').fill('5'); await settle(page);
  assert.equal(await page.locator('#ed-undo').isDisabled(), false);
  await page.click('#ed-ratios [data-r="1:1"]'); await settle(page);
  await page.click('#tab-layer');
  await page.click('#ly-add-text'); await settle(page);
  assert.equal(await page.locator('#ly-list .layer-row').count(), 2);

  // Undo the text with the button, the crop with Ctrl+Z
  await page.click('#ed-undo'); await settle(page);
  assert.equal(await page.locator('#ly-list .layer-row').count(), 1, 'only the original remains');
  await page.click('#tab-color'); await settle(page);
  assert.ok(Math.abs(await aspect(page) - 1) < 0.02, 'still cropped');
  await page.keyboard.press('Control+z'); await settle(page);
  assert.ok(Math.abs(await aspect(page) - 1.5) < 0.03, 'crop undone');
  await page.click('#tab-compose');
  assert.equal(await page.locator('#ed-rotate').inputValue(), '5', 'straighten still there');
  await page.keyboard.press('Control+z'); await settle(page);
  assert.equal(await page.locator('#ed-rotate').inputValue(), '0');
  assert.equal(await page.locator('#ed-undo').isDisabled(), true);

  // Redo twice brings back straighten and crop; a new change drops the rest of the redo steps
  await page.keyboard.press('Control+y'); await settle(page);
  await page.click('#ed-redo'); await settle(page);
  assert.equal(await page.locator('#ed-rotate').inputValue(), '5');
  await page.click('#tab-color'); await settle(page);
  assert.ok(Math.abs(await aspect(page) - 1) < 0.02, 'crop redone');
  assert.equal(await page.locator('#ed-redo').isDisabled(), false, 'text layer can still be redone');
  await page.locator('#ed-amount').fill('50'); await settle(page);
  assert.equal(await page.locator('#ed-redo').isDisabled(), true);

  // what the editor shows after undo is what is saved
  await page.click('#ed-done');
  await page.waitForFunction(() => { const c = document.querySelector('.tile canvas[data-ready]'); return c && Math.abs(c.width / c.height - 1) < 0.03; });
}
