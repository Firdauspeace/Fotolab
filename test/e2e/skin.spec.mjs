import assert from 'node:assert/strict';

const rendered = page => page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
const retouch = page => page.evaluate(async () => {
  const db = await new Promise((r, j) => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); q.onerror = j; });
  const all = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result); });
  return all[0].recipe.retouch;
});
const slide = (page, k, v) => page.locator(`#ed-${k}`).evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input')); }, v);

export default async function ({ page, base, fx }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', [fx('two-faces.jpg')]);
  await page.locator('.tile canvas[data-ready]').waitFor();
  await page.dblclick('.tile');
  await rendered(page);
  await page.click('#tab-skin');
  await page.locator('#ed-faces', { hasText: '2 muka dikesan' }).waitFor({ timeout: 60_000 }).catch(async e => { throw new Error('faces: ' + await page.locator('#ed-faces').textContent()); });
  assert.deepEqual(await page.locator('#ed-people button').allTextContents(), ['Semua muka', 'Muka 1', 'Muka 2']);
  assert.equal(await page.locator('.face-mark').count(), 2);

  // everyone: smoother, less shine
  await slide(page, 'smooth', 40); await slide(page, 'shine', 30);
  await page.waitForTimeout(400); await rendered(page);
  let r = await retouch(page);
  assert.equal(r.smooth, 40); assert.equal(r.shine, 30);

  // face 2 (clicked on the photo): its own blemish setting; face 1: turned off
  await page.locator('.face-mark').nth(1).click();
  assert.equal(await page.locator('#ed-people button.on').textContent(), 'Muka 2');
  await slide(page, 'blemish', 60);
  await page.click('#ed-people [data-face="0"]');
  await page.uncheck('#ed-person-on');
  assert.ok(await page.locator('#ed-smooth').isDisabled());
  await page.waitForTimeout(400); await rendered(page);
  r = await retouch(page);
  assert.deepEqual(r.people[0], { on: false });
  assert.equal(r.people[1].blemish, 60);
  assert.match(await page.locator('#ed-people [data-face="1"]').getAttribute('class'), /own/);

  // back to the shared settings for face 2; undo still works
  await page.click('#ed-people [data-face="1"]');
  await page.click('#ed-person-reset');
  await page.waitForTimeout(400);
  r = await retouch(page);
  assert.equal(r.people[1], null);
  await page.click('#ed-undo'); await rendered(page);
  await page.click('#ed-people [data-face="1"]');
  assert.equal(await page.locator('#ed-blemish').inputValue(), '60');
  await page.click('#ed-done');
}
