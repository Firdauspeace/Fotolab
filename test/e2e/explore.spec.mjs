import assert from 'node:assert/strict';

// Click through the whole app with a portrait photo and a landscape one: no errors, picture never squashed.
const rendered = page => page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0', null, { timeout: 60000 });
const settle = async page => { await page.waitForTimeout(300); await rendered(page); };
const shape = page => page.evaluate(() => { const c = document.querySelector('#ed-canvas'), b = c.getBoundingClientRect(); return Math.abs((b.width / b.height) / (c.width / c.height) - 1); });

export default async function ({ page, base, fx }) {
  const errors = [];
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource|^INFO:|XNNPACK|^[IW]\d{4}/.test(m.text())) errors.push(m.text()); });
  await page.goto(base);
  await page.setInputFiles('#file-input', [fx('portrait.jpg'), fx('face.jpg'), fx('tilted.jpg')]);
  await page.locator('.tile canvas[data-ready]').nth(2).waitFor();
  for (const name of ['portrait.jpg', 'tilted.jpg']) {
    if (await page.locator('#editor').isVisible()) await page.keyboard.press('Escape');
    await page.dblclick(`.tile[data-name="${name}"]`);
    await page.waitForFunction(n => document.querySelector('#ed-title')?.textContent === n, name); await rendered(page);
    for (const split of [false, true]) {
      if (split) await page.click('#ed-split');
      for (const t of ['develop', 'color', 'skin', 'heal', 'mask', 'compose', 'fill', 'layer']) {
        await page.click(`#tab-${t}`); await settle(page);
        for (const z of ['Control+=', 'Control+=', 'Control+-', 'z', 'z', 'Control+0']) { await page.keyboard.press(z); await page.waitForTimeout(40); assert.ok(await shape(page) < 0.01, `${name} ${t} ${z} squashed`); }
        const b = await page.locator('#ed-canvas').boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.wheel(0, -250); await page.waitForTimeout(60);
        assert.ok(await shape(page) < 0.01, `${name} ${t} wheel squashed`);
        await page.keyboard.press('Control+0');
      }
      if (split) await page.click('#ed-split');
    }
    // move every Develop slider a bit and back
    await page.click('#tab-develop'); await settle(page);
    for (const id of await page.$$eval('#panel-develop input[type=range]', l => l.map(x => x.id).filter(Boolean).slice(0, 40))) {
      await page.locator('#' + id).evaluate(el => { el.value = +el.min + (el.max - el.min) * 0.7; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); });
    }
    await settle(page);
    await page.click('#ed-reset-all'); await settle(page);
    await page.click('#tab-compose'); await settle(page);
    await page.click('#ed-straighten'); await settle(page);
    for (const r of await page.$$eval('#ed-ratios button', l => l.map(b => b.dataset.r))) { await page.click(`#ed-ratios [data-r="${r}"]`); await settle(page); assert.ok(await shape(page) < 0.01, `ratio ${r}`); }
    await page.click('#ed-turn-right'); await settle(page); assert.ok(await shape(page) < 0.01, 'turned');
    await page.click('#ed-undo'); await settle(page);
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(600);
  }
  await page.keyboard.press('Escape');
  await page.click('#nav-pick'); await page.waitForTimeout(400);
  await page.click('#nav-album'); await page.waitForTimeout(400);
  await page.click('#nav-photos');
  assert.deepEqual(errors, []);
}
