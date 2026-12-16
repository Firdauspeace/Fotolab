import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const tiles = page => page.locator('.tile').count();
export default async function ({ page, base, fx }) {
  await page.addInitScript(() => { window.showSaveFilePicker = undefined; });
  await page.goto(base);
  assert.equal(await page.locator('#catalog-name').textContent(), 'Katalog utama');
  await page.setInputFiles('#file-input', [fx('face.jpg'), fx('landscape-blue.jpg')]);
  await page.waitForFunction(() => document.querySelectorAll('.tile canvas[data-ready]').length === 2);
  // an edit and a star, so we can see them come back
  await page.dblclick('.tile[data-name="face.jpg"]');
  await page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
  await page.locator('#dev-exposure').evaluate(el => { el.value = 0.5; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); });
  await page.waitForTimeout(300); await page.click('#ed-done');

  // search by name
  await page.fill('#lib-search', 'landscape');
  assert.equal(await page.locator('.tile:not([hidden])').count(), 1);
  await page.fill('#lib-search', 'tiada-nama-ni');
  assert.match(await page.locator('#filter-empty').textContent(), /Tiada gambar untuk carian/);
  await page.fill('#lib-search', '');

  // save the catalog to a .fotolab file
  await page.click('#catalog-name'); await page.click('#file-menu [data-act="manage"]'); // File menu -> Urus katalog
  await page.locator('#set-catalog:not([hidden])').waitFor();
  assert.match(await page.locator('#cat-name').textContent(), /Katalog utama/);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#cat-save')]);
  assert.equal(dl.suggestedFilename(), 'Katalog utama.fotolab');
  const file = await dl.path();
  assert.equal(readFileSync(file).subarray(0, 6).toString(), 'FLKAT1');

  // a new, empty catalog
  await page.click('#cat-new');
  await page.fill('.ask-dlg .ask-in', 'Majlis B');
  await Promise.all([page.waitForEvent('load'), page.click('.ask-dlg button[value="ok"]')]);
  await page.locator('#catalog-name', { hasText: 'Majlis B' }).waitFor();
  assert.equal(await tiles(page), 0);

  // open the saved file: a third catalog with both photos and the edit
  await page.click('#catalog-name'); await page.click('#file-menu [data-act="manage"]');
  await page.locator('#set-catalog:not([hidden])').waitFor();
  await Promise.all([page.waitForEvent('load'), page.setInputFiles('#cat-open', file)]);
  await page.waitForFunction(() => document.querySelectorAll('.tile').length === 2);
  const exp = await page.evaluate(async () => {
    const name = 'fotolab-' + localStorage.getItem('fotolab.catalog');
    const db = await new Promise((r, j) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); q.onerror = j; });
    const all = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result); });
    db.close(); return all.find(p => p.name === 'face.jpg').recipe.develop?.exposure;
  });
  assert.equal(exp, 0.5);
  await page.locator('.tile[data-name="face.jpg"] canvas[data-ready]').waitFor();

  // back to the main catalog from the list; Majlis B can be deleted
  await page.click('#catalog-name'); await page.click('#file-menu [data-act="manage"]');
  await page.locator('#set-catalog:not([hidden])').waitFor();
  assert.equal(await page.locator('#cat-list li').count(), 3);
  page.once('dialog', d => d.accept());
  await page.locator('#cat-list li', { hasText: 'Majlis B' }).locator('.cat-del').click();
  await page.waitForFunction(() => document.querySelectorAll('#cat-list li').length === 2);
  await Promise.all([page.waitForEvent('load'), page.locator('#cat-list li', { hasText: 'Katalog utama' }).locator('.cat-open-btn').click()]);
  await page.locator('#catalog-name', { hasText: 'Katalog utama' }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.tile').length === 2);
}
