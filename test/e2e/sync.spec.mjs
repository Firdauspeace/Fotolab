import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rendered = page => page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
const slide = (page, k, v) => page.locator(`#dev-${k}`).evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); }, v);
const recipes = page => page.evaluate(async () => {
  const db = await new Promise((r, j) => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); q.onerror = j; });
  const all = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result); });
  return Object.fromEntries(all.map(p => [p.name, p.recipe]));
});
async function bulkGo(page) {
  await page.locator('#bulk[open]').waitFor();
  await page.waitForFunction(() => document.querySelector('#bulk')?.dataset.ready === '1', null, { timeout: 30_000 });
  const n = await page.locator('#bulk figure').count();
  assert.ok(n >= 1, 'preview shows the photos');
  assert.ok(await page.locator('#bulk figure canvas.after').first().evaluate(c => c.width > 0), 'after preview rendered');
  await page.click('#bulk-go');
  await page.locator('#bulk[open]').waitFor({ state: 'detached' }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector('#bulk')?.open);
}

export default async function ({ page, base, fx }) {
  await page.goto(base);
  const blue = readFileSync(fx('landscape-blue.jpg'));
  await page.setInputFiles('#file-input', [{ name: 'a.jpg', mimeType: 'image/jpeg', buffer: blue }, { name: 'b.jpg', mimeType: 'image/jpeg', buffer: blue }, { name: 'face.jpg', mimeType: 'image/jpeg', buffer: readFileSync(fx('face.jpg')) }]);
  await page.waitForFunction(() => document.querySelectorAll('.tile canvas[data-ready]').length === 3);

  // Sync: exposure +1 and a 1:1 crop on a.jpg; colour groups only are copied, crop is not
  await page.dblclick('.tile[data-name="a.jpg"]'); await rendered(page);
  await slide(page, 'exposure', '1'); await rendered(page);
  await page.click('#tab-compose'); await page.click('#ed-ratios [data-r="1:1"]'); await rendered(page);
  await page.click('#ed-sync');
  await page.locator('#sync[open]').waitFor();
  assert.equal(await page.locator('.sync-groups input[value="crop"]').isChecked(), false);
  await page.check('input[name="sync-t"][value="all"]');
  await page.click('#sync-go');
  await bulkGo(page);
  await page.getByText('Sync: 2 gambar diubah').waitFor();
  let r = await recipes(page);
  assert.equal(r['b.jpg'].develop.exposure, 1);
  assert.equal(r['face.jpg'].develop.exposure, 1);
  assert.equal(r['b.jpg'].frame ?? null, null, 'crop not copied');
  // Undo puts them back
  await page.click('.toast-act');
  await page.getByText('Dibatalkan').waitFor();
  r = await recipes(page);
  assert.equal(r['b.jpg'].develop ?? null, null);

  // Save the colour settings as a preset of your own
  await page.click('#ed-sync');
  await page.click('#sync-preset');
  await page.fill('.ask-dlg .ask-in', 'Majlis A'); await page.click('.ask-dlg button[value="ok"]');
  await page.getByText('Preset "Majlis A" disimpan').waitFor();
  await page.click('#sync-cancel');
  await page.click('#ed-done');
  await page.click('#lib-batch');
  const card = page.locator('.preset-card', { hasText: 'Majlis A' });
  await card.waitFor();
  assert.match(await card.textContent(), /Preset saya/);
  // Apply it to all from the library, with preview
  await card.locator('.pick').click();
  await page.click('#btn-apply-all');
  await bulkGo(page);
  r = await recipes(page);
  assert.equal(r['face.jpg'].develop.exposure, 1);
  assert.equal(r['a.jpg'].frame.w < 1 || r['a.jpg'].frame.h < 1, true, 'own crop of a.jpg kept');

  // Samakan warna: b.jpg is darker and warmer; matched to a.jpg it comes back
  await page.evaluate(async () => {
    const db = await new Promise((r, j) => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); q.onerror = j; });
    const all = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result); });
    const t = db.transaction('photos', 'readwrite');
    for (const p of all) {
      if (p.name === 'a.jpg') p.recipe = { ...p.recipe, develop: null, frame: null };
      if (p.name === 'b.jpg') p.recipe = { ...p.recipe, develop: { exposure: -1, temp: 30 } };
      t.objectStore('photos').put(p);
    }
    await new Promise(r => { t.oncomplete = r; });
  });
  await page.reload();
  await page.waitForFunction(() => document.querySelectorAll('.tile canvas[data-ready]').length === 3);
  await page.click('.tile[data-name="b.jpg"]');
  await page.dblclick('.tile[data-name="a.jpg"]', { modifiers: ['Control'] }); await rendered(page); // Ctrl: two clicks toggle a.jpg back off, b.jpg stays picked
  await page.click('#ed-sync');
  await page.click('.sync-mode [data-m="match"]');
  await page.locator('.sync-groups input').evaluateAll(xs => xs.forEach(x => { x.checked = false; }));
  await page.check('input[name="sync-t"][value="sel"]');
  await page.click('#sync-go');
  await bulkGo(page);
  r = await recipes(page);
  const d = r['b.jpg'].develop || { exposure: 0, temp: 0 };
  assert.ok(Math.abs(d.exposure) < 0.25, `exposure back near 0: ${d.exposure}`);
  assert.ok(Math.abs(d.temp) < 6, `temp back near 0: ${d.temp}`);
  await page.click('#ed-done');
}
