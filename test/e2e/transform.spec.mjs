import assert from 'node:assert/strict';

export default async function ({ page, base, fx, shots }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', fx('face.jpg'));
  await page.locator('.tile canvas[data-ready]').waitFor();
  await page.dblclick('.tile');
  await page.click('#ed-pointer');
  const frame = page.locator('#ly-frame');
  const center = async el => {
    const b = await el.boundingBox();
    return [b.x + b.width/2, b.y + b.height/2];
  };
  const handle = name => center(frame.locator('[data-handle=' + name + ']'));
  const drag = async (start, end) => {
    await page.mouse.move(...start);
    await page.mouse.down();
    await page.mouse.move(...end, { steps: 6 });
    await page.mouse.up();
  };
  await frame.waitFor();
  const canvas = await center(page.locator('#ed-canvas'));
  await drag(await handle('se'), canvas);
  await page.waitForFunction(() => +document.querySelector('#ly-scale').value < 60);
  await page.click('#ed-undo');
  await page.waitForFunction(() => +document.querySelector('#ly-scale').value === 100);
  await page.setInputFiles('#ly-file', fx('magenta.png'));
  await page.locator('#ly-list .layer-row:nth-child(2)').waitFor();
  await page.waitForFunction(() => document.querySelector('#ed-canvas').dataset.busy === '0');
  const fixed = await handle('nw');
  await drag(await handle('se'), [canvas[0]+30,canvas[1]+30]);
  await page.waitForFunction(() => +document.querySelector('#ly-scale').value < 58);
  const after = await handle('nw');
  assert.ok(Math.hypot(after[0]-fixed[0],after[1]-fixed[1]) < 2);
  const mid = await center(frame);
  await page.keyboard.down('Shift');
  await drag(await handle('rotate'), [mid[0]+80,mid[1]-80]);
  await page.keyboard.up('Shift');
  await page.waitForFunction(() => +document.querySelector('#ly-rotate').value === 45);
  await page.mouse.move(...mid);
  await page.mouse.down();
  await page.mouse.move(canvas[0]+4,canvas[1]-3,{steps:8});
  await page.locator('#ly-transform.snap-x.snap-y').waitFor();
  await page.screenshot({path:shots+'transform.png'});
  await page.mouse.up();
  await page.waitForFunction(() => document.querySelector('#ed-canvas').dataset.busy === '0');
  const snapped = await center(frame);
  assert.ok(Math.hypot(snapped[0]-canvas[0],snapped[1]-canvas[1]) < 1);
  await page.click('#tab-develop');
  await frame.waitFor({state:'hidden'});
}
