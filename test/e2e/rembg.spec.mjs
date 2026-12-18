import assert from 'node:assert/strict';

export default async function ({ page, base, fx, shots }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', fx('face.jpg'));
  await page.locator('.tile canvas[data-ready]').waitFor();
  await page.dblclick('.tile');
  await page.click('#ed-pointer');
  const bounds = await page.locator('#ed-canvas').boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * .7, bounds.y + bounds.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.waitForFunction(() => {
    const canvas = document.querySelector('#ed-canvas');
    return canvas.getContext('2d').getImageData(2,2,1,1).data[3] === 0;
  });
  await page.click('#ed-undo');
  await page.waitForFunction(() => document.querySelector('#ed-canvas').getContext('2d').getImageData(2,2,1,1).data[3] === 255);
  await page.click('#ed-bg');
  for (const mode of ['fast', 'pro']) {
    await page.selectOption('#ly-model', mode);
    await page.click('#ly-auto');
    await page.locator('#ly-mask-reset:enabled').waitFor({ timeout: 30000 });
    await page.waitForFunction(() => document.querySelector('#ed-canvas').dataset.busy === '0');
    const alpha = await page.locator('#ed-canvas').evaluate(c => {
      const a = (x,y) => c.getContext('2d').getImageData(c.width*x,c.height*y,1,1).data[3];
      return [a(.45,.22),a(.97,.03),a(.03,.03)];
    });
    assert.ok(alpha[0] > 160 && alpha[1] < 90 && alpha[2] < 90, mode + ' ' + alpha);
    await page.click('#ly-mask-reset');
  }
  await page.click('#ly-find');
  await page.locator('#ly-targets button').first().click();
  await page.locator('#ly-list .layer-row:nth-child(2)').waitFor();
  await page.click('#ly-copy');
  await page.locator('#ly-list .layer-row:nth-child(3)').waitFor();
  await page.click('#ly-cursor');
  const cv = await page.locator('#ed-canvas').boundingBox();
  // Stay inside the transparent corner, clear of the resize handle.
  await page.mouse.click(cv.x + 24, cv.y + 24);
  await page.locator('#ly-list [data-id="base"].on').waitFor();
  await page.setInputFiles('#ly-file', [fx('magenta.png'), fx('sketch.jpg')]);
  await page.locator('#ly-list .layer-row:nth-child(5)').waitFor();
  await page.click('#ly-del');
  assert.equal(await page.locator('#ly-list .layer-row').count(), 4);
  await page.screenshot({ path: shots + 'rembg.png' });
}
