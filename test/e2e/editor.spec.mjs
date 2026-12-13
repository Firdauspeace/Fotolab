import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pixel = (page, fx, fy) => page.locator('#ed-canvas').evaluate((c, [fx, fy]) => {
  const d = c.getContext('2d').getImageData(Math.round(c.width * fx), Math.round(c.height * fy), 1, 1).data;
  return [d[0], d[1], d[2]];
}, [fx, fy]);

export default async function ({ page, base, fx, shots }) {
  const magenta = 'data:image/png;base64,' + readFileSync(fx('magenta.png')).toString('base64');
  await page.goto(base);
  await page.setInputFiles('#file-input', [fx('face.jpg'), fx('landscape-blue.jpg')]);
  await page.locator('.tile[data-name="face.jpg"] canvas[data-ready]').waitFor();

  // retouch: face detected
  await page.dblclick('.tile[data-name="face.jpg"]');
  await page.click('#tab-skin');
  await page.locator('#ed-faces', { hasText: '1 muka dikesan' }).waitFor({ timeout: 60_000 });
  const before = await pixel(page, 0.47, 0.3);
  await page.locator('#ed-smooth').fill('100');
  await page.locator('#ed-canvas[data-rendered]').waitFor();
  await page.waitForFunction(() => document.querySelector('#ed-canvas').dataset.busy !== '1');
  await page.screenshot({ path: `${shots}editor-retouch.png` });
  await page.keyboard.press('Escape');
  await page.locator('#editor').waitFor({ state: 'hidden' });

  // closing right after moving a slider must not throw
  await page.dblclick('.tile[data-name="face.jpg"]');
  await page.click('#tab-skin');
  await page.locator('#ed-faces', { hasText: '1 muka dikesan' }).waitFor({ timeout: 60_000 });
  await page.locator('#ed-smooth').fill('40');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);

  // no face
  await page.dblclick('.tile[data-name="landscape-blue.jpg"]');
  await page.click('#tab-skin');
  await page.locator('#ed-faces', { hasText: 'Tiada muka dikesan' }).waitFor({ timeout: 60_000 });
  await page.click('#tab-fill');
  const corner = await pixel(page, 0.05, 0.05);

  // generative fill, mocked model
  let calls = 0;
  await page.route('**/api/fill', async route => {
    calls++;
    const sent = route.request().postDataJSON();
    assert.equal(sent.modelId, 'nano-banana');
    assert.match(sent.mask, /^data:image\/png/);
    if (calls === 1) return route.fulfill({ json: { image: magenta } });
    return route.fulfill({ status: 502, json: { error: 'Ralat dari Nano Banana: quota habis' } });
  });
  const box = await page.locator('#ed-overlay').boundingBox();
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.5, { steps: 8 });
  await page.mouse.up();
  await page.fill('#ed-prompt', 'tukar jadi bunga');
  await page.selectOption('#ed-model', 'nano-banana');
  await page.click('#ed-generate');
  await page.locator('#ed-accept').waitFor({ state: 'visible' });
  await page.click('#ed-accept');
  await page.locator('.fills li').first().waitFor();
  await page.waitForFunction(() => document.querySelector('#ed-canvas').dataset.busy !== '1');
  const [r, g, b] = await pixel(page, 0.5, 0.5);
  assert.ok(r > 200 && g < 80 && b > 200, `centre should be magenta, got ${r},${g},${b}`);
  assert.deepEqual(await pixel(page, 0.05, 0.05), corner, 'corner unchanged');

  // failure keeps photo unchanged
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3);
  await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.3, { steps: 4 }); await page.mouse.up();
  await page.click('#ed-generate');
  await page.getByText('quota habis').first().waitFor();
  assert.equal(await page.locator('.fills li').count(), 1);
  assert.deepEqual(await pixel(page, 0.05, 0.05), corner);
  await page.screenshot({ path: `${shots}editor-fill.png` });
}
