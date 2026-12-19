import assert from 'node:assert/strict';
import { exportNow } from './export-helper.mjs';
import { readFileSync } from 'node:fs';

export default async function ({ page, base, fx }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', fx('face.jpg'));
  await page.locator('.tile canvas[data-ready]').waitFor();
  await page.dblclick('.tile');
  await page.click('#tab-mask');
  const ready = () => page.waitForFunction(() => document.querySelector('#ed-canvas').dataset.busy === '0');
  await ready();
  const hash = () => page.locator('#ed-canvas').evaluate(cv => {
    const d = cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data;
    let sum = 0;
    for (let i=0; i<d.length; i+=29) sum = (sum*31+d[i]) >>> 0;
    return sum;
  });
  const original = await hash();
  for (const kind of ['motion','halation']) {
    await page.click('#fx-' + kind);
    await ready();
    assert.equal(await page.locator('#fx-preset option').count(), 30);
    if (kind === 'motion') await page.check('#fx-follow');
    await page.fill('#mb-size', '18');
    const ov = page.locator('#ed-local'), b = await ov.boundingBox();
    await page.mouse.move(b.x+.52*b.width,b.y+.2*b.height);
    await page.mouse.down();
    await page.mouse.move(b.x+.44*b.width,b.y+.6*b.height,{ steps: 6 });
    await page.waitForFunction(() => {
      const c = document.querySelector('#ed-local');
      return c.getContext('2d').getImageData(0,0,1,1).data[3] === 255;
    });
    if (kind === 'motion') {
      const angle = +await page.inputValue('#fx-angle');
      assert.ok(angle > 90 && angle < 180, 'the trail follows the downward left stroke');
    }
    await page.mouse.up();
    await page.waitForFunction(n => document.querySelectorAll('#mask-list li').length === n &&
      document.querySelector('#mask-parts li') && document.querySelector('#ed-canvas').dataset.busy === '0', kind === 'motion' ? 1 : 2);
    assert.notEqual(await hash(), original);
    await page.selectOption('#fx-preset','29');
    await ready();
    await page.fill('#fx-strength','64');
    await page.fill('#fx-color','#ff6400');
    await page.waitForTimeout(350);
    await ready();
  }
  const result = await hash();
  await page.click('#ed-done');
  await page.reload();
  await page.dblclick('.tile.edited');
  await page.click('#tab-mask');
  await ready();
  assert.equal(await hash(), result);
  await page.click('#mask-list li:last-child .nm');
  assert.equal(await page.inputValue('#fx-strength'),'64');
  assert.equal(await page.inputValue('#fx-color'),'#ff6400');
  await page.click('#mask-list li:last-child .eye');
  await ready();
  assert.notEqual(await hash(), result);
  await page.click('#ed-undo');
  await ready();
  assert.equal(await hash(), result);
  await page.click('#ed-done');
  await page.click('.tile.edited');
  const [file] = await Promise.all([page.waitForEvent('download'), exportNow(page)]);
  const jpg = readFileSync(await file.path());
  assert.deepEqual([...jpg.subarray(0,2)], [255,216]);
}
