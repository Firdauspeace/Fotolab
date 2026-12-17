import assert from 'node:assert/strict';

export default async function ({ page, base, fx, shots }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', ['face.jpg', 'two-faces.jpg', 'portrait.jpg', 'dust.jpg', 'sketch.jpg', 'tilted.jpg'].map(fx));
  await page.locator('.tile canvas[data-ready]').nth(5).waitFor();
  const tiles = page.locator('#grid .tile:not([hidden])');
  const names = await tiles.evaluateAll(nodes => nodes.map(n => n.dataset.name));
  const cols = await tiles.evaluateAll(nodes => nodes.findIndex(n => n.offsetTop !== nodes[0].offsetTop));
  assert.ok(cols > 0);
  await tiles.first().click();
  for (const [key, i] of [['Right', 1], ['Left', 0], ['Down', cols], ['Up', 0]]) {
    await page.keyboard.press('Arrow' + key);
    assert.equal(await page.getAttribute('#lib-film button.on', 'title'), names[i]);
    assert.equal(await page.getAttribute('.tile.sel', 'data-name'), names[i]);
  }
  await page.fill('#lib-search', 'face');
  await page.click('#lib-film button[title="two-faces.jpg"]');
  for (const [key, value] of [['light','0.5'], ['contrast','24'], ['warm','30'], ['cool','17']]) {
    await page.fill('#lib-' + key, value);
  }
  assert.equal(await page.inputValue('#lib-warm'), '0');
  await page.click('#lib-apply');
  const edited = n => page.waitForFunction(count => document.querySelectorAll('.tile.edited').length === count, n);
  await edited(2);
  await page.click('#lib-undo');
  await edited(1);
  await page.keyboard.press('Control+y');
  await edited(2);
  await page.reload();
  await page.click('.tile[data-name="face.jpg"]');
  assert.equal(await page.inputValue('#lib-contrast'), '24');
  assert.equal(await page.inputValue('#lib-cool'), '17');
  assert.equal(await page.inputValue('#lib-light'), '0.5');
  await page.screenshot({ path: shots + 'adjustments.png' });
}
