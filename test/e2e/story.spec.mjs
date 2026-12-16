import assert from 'node:assert/strict';

const drawn = page => page.waitForFunction(() => document.querySelector('#album-canvas')?.dataset.drawn === '1');
const album = page => page.evaluate(async () => {
  const db = await new Promise(r => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); });
  const a = await new Promise(r => { const q = db.transaction('albums').objectStore('albums').get('current'); q.onsuccess = () => r(q.result); });
  db.close(); return a;
});
const photosOf = sp => (sp.design ? sp.design.items.filter(i => i.kind === 'photo' && i.photo).map(i => i.photo) : sp.pages.flatMap(p => p.photos));

// Album like Smart Albums: storyboard of photos per spread, browser below, ↑ ↓ layouts
export default async function ({ page, base, fx, shots }) {
  await page.goto(base);
  const files = ['face.jpg', 'dust.jpg', 'portrait.jpg', 'tilted.jpg', 'big.jpg', 'landscape-blue.jpg', 'two-faces.jpg', 'tiny-face.jpg'];
  await page.setInputFiles('#file-input', files.map(fx));
  await page.locator('.tile canvas[data-ready]').nth(files.length - 1).waitFor();
  await page.click('#nav-album');
  await page.fill('#album-count', '6');
  await page.click('#album-build'); await drawn(page);
  let a = await album(page);
  const groups = () => page.locator('#album-story .sg');
  assert.equal(await groups().count(), a.spreads.length, 'one box per spread');
  const n0 = a.spreads.length, inAlbum = a.spreads.flatMap(photosOf);
  assert.equal(inAlbum.length, 6);
  // browser: all photos, used ones carry their spread number
  assert.equal(await page.locator('#album-tray .ab-item').count(), 8);
  assert.equal(await page.locator('#album-tray .ab-item.used').count(), 6);
  // split the first spread that has 2+ photos, then join it back
  let si = a.spreads.findIndex(sp => photosOf(sp).length > 1);
  await page.locator(`#album-story .sg[data-si="${si}"] .sg-cut`).first().click(); await drawn(page);
  a = await album(page); assert.equal(a.spreads.length, n0 + 1, 'split');
  assert.equal(a.spreads.flatMap(photosOf).length, 6, 'no photo lost');
  await page.locator(`#album-story .sg[data-si="${si}"]`).hover();
  await page.locator(`#album-story .sg[data-si="${si}"] .sg-join`).click(); await drawn(page);
  a = await album(page); assert.equal(a.spreads.length, n0, 'joined');
  // drag an unused photo from the browser into spread 1 of the storyboard
  await page.click('#ab-filter [data-f="unused"]');
  const extra = await page.locator('#album-tray .ab-item').first().getAttribute('data-id');
  await page.locator('#album-tray .ab-item img').first().dragTo(page.locator('#album-story .sg[data-si="0"] .sg-img').first());
  await drawn(page);
  a = await album(page); assert.ok(photosOf(a.spreads[0]).includes(extra), 'dropped into spread 1');
  // drag it from the storyboard back to the browser: out of the album
  await page.click('#ab-filter [data-f="all"]');
  await page.locator(`#album-story .sg-img[data-id="${extra}"]`).dragTo(page.locator('#album-tray'));
  await drawn(page);
  a = await album(page); assert.ok(!a.spreads.flatMap(photosOf).includes(extra), 'taken out');
  // ↑ / ↓ on a spread: another layout with the same photos
  await page.locator('#album-story .sg[data-si="0"]').click(); await drawn(page);
  const before = JSON.stringify(a.spreads[0]), photos0 = photosOf(a.spreads[0]).sort().join();
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press('ArrowUp'); await drawn(page);
  a = await album(page);
  if (photosOf(a.spreads[0]).length > 1) assert.notEqual(JSON.stringify(a.spreads[0]), before, 'layout changed');
  assert.equal(photosOf(a.spreads[0]).sort().join(), photos0, 'same photos');
  assert.equal(a.spreads[0].design?.auto, 0, 'first of the generated layouts');
  await page.keyboard.press('ArrowUp'); await drawn(page);
  a = await album(page); assert.equal(a.spreads[0].design.auto, 1);
  await page.keyboard.press('ArrowDown'); await drawn(page);
  a = await album(page); assert.equal(a.spreads[0].design.auto, 0, 'and back');
  assert.equal(photosOf(a.spreads[0]).sort().join(), photos0, 'still the same photos');
  // + and ✕ on a storyboard box
  const nBefore = a.spreads.length;
  await page.locator('#album-story .sg[data-si="0"] .sg-add').click(); await drawn(page);
  a = await album(page); assert.equal(a.spreads.length, nBefore + 1, '+ adds an empty spread');
  page.once('dialog', d => d.accept());
  await page.locator('#album-story .sg[data-si="1"] .sg-del').click(); await drawn(page);
  a = await album(page); assert.equal(a.spreads.length, nBefore, '✕ removes it');
  // sharp: the spread on screen is drawn from the photo itself, not the 480 px grid thumbnail
  // a photo of the spread opens in the Editor on Crop, and Siap comes back to the album
  await page.locator('#album-story .sg[data-si="0"]').click(); await drawn(page);
  const slotSel = (await page.locator('#album-stage .ditem.k-photo').count()) ? '#album-stage .ditem.k-photo' : '#album-stage .slot';
  await page.locator(slotSel).first().click(); await page.waitForTimeout(300);
  await page.click(slotSel.includes('ditem') ? '#dp-edit' : '#album-edit');
  await page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
  assert.equal(await page.locator('#panel-compose').isVisible(), true, 'Crop tab');
  await page.click('#ed-done');
  await page.locator('#view-album:not([hidden])').waitFor();
  await page.setViewportSize({ width: 1700, height: 1000 }); await drawn(page);
  await page.screenshot({ path: `${shots}album-story.png` });
  // a photo deleted from the catalog: the album says so and can drop it
  const gone = photosOf(a.spreads[0])[0], goneName = await page.evaluate(id => document.querySelector(`#album-story .sg-img[data-id="${id}"]`).title, gone);
  await page.click('#nav-photos'); await page.click(`.tile[data-name="${goneName}"]`);
  page.once('dialog', d => d.accept()); await page.click('#lib-delete');
  await page.click('#nav-album'); await drawn(page);
  await page.locator('#ab-missing:not([hidden])').waitFor();
  assert.equal(await page.locator('#album-story .sg-img.missing').count(), 1);
  await page.click('#ab-drop-missing'); await drawn(page);
  a = await album(page); assert.ok(!a.spreads.flatMap(photosOf).includes(gone));
  assert.equal(await page.locator('#ab-missing').isHidden(), true);
}
