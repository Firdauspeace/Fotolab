import assert from 'node:assert/strict';

export default async function ({ page, base, fx }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', ['dust.jpg', 'face.jpg', 'landscape-blue.jpg'].map(fx));
  await page.locator('.tile canvas[data-ready]').nth(2).waitFor();
  await page.locator('.tile').first().dblclick();
  await page.locator('#ed-canvas[data-rendered]').waitFor();
  const names = await page.locator('#frames button').evaluateAll(buttons => buttons.map(b => b.title));
  const title = name => page.waitForFunction(n => document.querySelector('#ed-title')?.textContent === n, name);
  await page.locator('#frames button').first().click();
  await title(names[0]);
  await page.keyboard.down('ArrowRight');
  await title(names[1]);
  await page.waitForTimeout(150);
  await page.keyboard.down('ArrowRight'); // repeated keydown while held
  await title(names[2]);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await title(names[1]);

  async function lasso(selector, size = 0.16) {
    const canvas = page.locator(selector);
    await canvas.waitFor();
    const box = await canvas.boundingBox();
    const move = (x, y) => page.mouse.move(box.x + x * box.width, box.y + y * box.height);
    await move(0.45, 0.45);
    await page.mouse.down();
    await move(0.45 + size, 0.45);
    await move(0.45 + size, 0.45 + size);
    await move(0.45, 0.45 + size);
    await page.mouse.up();
  }
  async function checkAlpha(selector) {
    await page.waitForFunction(id => {
      const c = document.querySelector(id), g = c.getContext('2d');
      const alpha = x => g.getImageData(c.width * x, c.height / 2, 1, 1).data[3];
      return alpha(0.5) > 100 && alpha(0.1) === 0;
    }, selector);
  }
  await page.click('#tab-mask');
  await page.click('#mask-lasso');
  await lasso('#ed-local');
  await checkAlpha('#ed-local');
  assert.equal(await page.locator('#mask-parts li').count(), 1);
  await page.click('#tab-fill');
  await page.click('#fill-lasso');
  await lasso('#ed-overlay');
  await checkAlpha('#ed-overlay');
  await page.click('#ed-bg');
  await page.click('#ly-mode [data-m=lasso]');
  await lasso('#ed-canvas');
  await checkAlpha('#ed-canvas');
  await page.click('#tab-heal');
  await page.click('#heal-lasso');
  await lasso('#ed-local', 0.04);
  await page.locator('#heal-count', { hasText: '1 kawasan' }).waitFor();
}
