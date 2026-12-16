import assert from 'node:assert/strict';

const rendered = page => page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
const settle = async page => { await page.waitForTimeout(350); await rendered(page); };
// the picture on screen keeps the canvas's own shape (never squashed or stretched)
async function shapeOk(page, what) {
  const r = await page.evaluate(() => {
    const c = document.querySelector('#ed-canvas'), b = c.getBoundingClientRect(), bc = document.querySelector('#ed-before-cv'), bb = bc.getBoundingClientRect();
    return { screen: b.width / b.height, own: c.width / c.height, side: !bc.closest('.wrap').hidden, bScreen: bb.width / Math.max(1, bb.height), bOwn: bc.width / Math.max(1, bc.height), bh: bb.height, h: b.height };
  });
  assert.ok(Math.abs(r.screen / r.own - 1) < 0.01, `${what}: squashed ${r.screen.toFixed(3)} vs ${r.own.toFixed(3)}`);
  if (r.side) {
    assert.ok(Math.abs(r.bScreen / r.bOwn - 1) < 0.01, `${what}: before squashed`);
    assert.ok(Math.abs(r.bh - r.h) < 1.5, `${what}: before and after not the same height`);
  }
  return r;
}

export default async function ({ page, base, fx, shots }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', [fx('portrait.jpg')]);
  await page.locator('.tile canvas[data-ready]').waitFor();
  await page.dblclick('.tile'); await rendered(page);
  await shapeOk(page, 'open');
  const c = await page.locator('#ed-canvas').boundingBox();
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -200); await page.waitForTimeout(80); }
  const big = await shapeOk(page, 'wheel in');
  assert.ok((await page.locator('#ed-canvas').boundingBox()).height > c.height * 1.5, 'wheel zooms in');
  for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 200); await page.waitForTimeout(50); }
  await shapeOk(page, 'wheel out');
  await page.keyboard.press('z'); await shapeOk(page, 'Z 100%');
  await page.keyboard.press('z'); await shapeOk(page, 'Z fit');
  await page.keyboard.press('Control+='); await page.keyboard.press('Control+='); await shapeOk(page, 'Ctrl +');
  await page.keyboard.press('Control+0'); await shapeOk(page, 'Ctrl 0');
  await page.click('.nav-zoom [data-z="200"]'); await shapeOk(page, 'navigator 200%');
  await page.click('.nav-zoom [data-z="fit"]');
  await page.setViewportSize({ width: 1100, height: 760 }); await page.waitForTimeout(300); await shapeOk(page, 'window smaller');
  await page.setViewportSize({ width: 1600, height: 1000 }); await page.waitForTimeout(300);
  void big;
  // Sebelah in every tab: before on the left, same height, the tools still on the right picture
  await page.click('#ed-split');
  for (const t of ['develop', 'color', 'skin', 'heal', 'mask', 'compose', 'fill', 'layer']) {
    await page.click(`#tab-${t}`); await settle(page);
    const r = await shapeOk(page, `Sebelah ${t}`);
    assert.ok(r.side, `before shown in ${t}`);
    for (const ov of ['#ed-local', '#ed-overlay']) {
      const o = page.locator(ov);
      if (await o.count() && await o.isVisible()) {
        const a = await o.boundingBox(), b = await page.locator('#ed-canvas').boundingBox();
        assert.ok(Math.abs(a.x - b.x) < 1 && Math.abs(a.width - b.width) < 1, `${ov} lines up in ${t}`);
      }
    }
  }
  await page.click('#tab-develop'); await settle(page);
  await page.mouse.move(800, 400); await page.mouse.wheel(0, -300); await page.waitForTimeout(150);
  await shapeOk(page, 'Sebelah + wheel');
  await page.keyboard.press('Control+0'); await page.waitForTimeout(150);
  await page.screenshot({ path: `${shots}sebelah.png` });
  await page.click('#ed-split'); await settle(page);
  assert.equal(await page.locator('.before-wrap').isHidden(), true);
  await brushes({ page });
  await straighten({ page, fx });
}

// every brush shows its size as a circle under the pointer, and when its size slider moves
export async function brushes({ page }) {
  const circle = () => page.evaluate(() => { const c = document.querySelector('#brush-cursor'); return c && !c.hidden ? c.getBoundingClientRect().width : 0; });
  const over = async () => { const b = await page.locator('#ed-canvas').boundingBox(); await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.3); await page.mouse.move(b.x + b.width * 0.35, b.y + b.height * 0.32); };
  const set = (sel, v) => page.locator(sel).evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input')); }, v);
  // AI Fill
  await page.click('#tab-fill'); await settle(page);
  await set('#ed-brush', 80); assert.ok(Math.abs(await circle() - 80) < 2, 'AI Fill slider shows the circle');
  await over(); assert.ok(Math.abs(await circle() - 80) < 2, 'AI Fill circle under the pointer');
  await page.keyboard.press(']'); assert.equal(await page.locator('#ed-brush').inputValue(), '90');
  // Buang
  await page.click('#tab-heal'); await settle(page); await over();
  const w = (await page.locator('#ed-canvas').boundingBox()).width;
  assert.ok(Math.abs(await circle() - w * 0.04) < 3, 'Buang circle = brush size');
  // Mask quick brush
  await page.click('#tab-mask'); await settle(page);
  await page.selectOption('#mask-type', 'radial'); await page.click('#mask-add'); await settle(page);
  await page.click('#mb-add'); await over();
  assert.ok(await circle() > 10, 'mask brush circle');
  await set('#mb-size', 12); assert.ok(Math.abs(await circle() - w * 0.12) < 3, 'mask size slider shows the circle');
  await page.click('#mb-off');
  // Layer: hide / show brush on the base picture
  await page.click('#ed-bg'); await page.waitForTimeout(300);
  await page.click('#ly-mode [data-m="hide"]'); await over();
  assert.ok(Math.abs(await circle() - 60) < 2, 'layer brush circle');
  await page.click('#ly-mode [data-m="move"]'); await over();
  assert.equal(await circle(), 0, 'no circle when not brushing');
}

// Crop -> Luruskan auto on a photo leaning 4° clockwise
export async function straighten({ page, fx }) {
  await page.keyboard.press('Escape');
  await page.setInputFiles('#file-input', [fx('tilted.jpg')]);
  await page.locator('.tile[data-name="tilted.jpg"] canvas[data-ready]').waitFor();
  await page.dblclick('.tile[data-name="tilted.jpg"]');
  await page.waitForFunction(() => document.querySelector('#ed-title')?.textContent === 'tilted.jpg'); await rendered(page);
  await page.click('#tab-compose'); await settle(page);
  await page.click('#ed-straighten'); await settle(page);
  const v = +(await page.locator('#ed-rotate').inputValue());
  assert.ok(Math.abs(v + 4) <= 0.4, `straightened by ${v}`);
  await shapeOk(page, 'after straighten');
  await page.click('#ed-straighten-0'); await settle(page);
  assert.equal(await page.locator('#ed-rotate').inputValue(), '0');
}
