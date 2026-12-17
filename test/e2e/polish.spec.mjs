import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rendered = page => page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
const recipes = page => page.evaluate(async () => {
  await new Promise(r => setTimeout(r, 300));
  const db = await new Promise((r, j) => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); q.onerror = j; });
  const all = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result); });
  db.close(); return Object.fromEntries(all.map(p => [p.name, p]));
});
const bulkGo = async page => { await page.waitForFunction(() => document.querySelector('#bulk')?.dataset.ready === '1'); await page.click('#bulk-go'); await page.waitForFunction(() => !document.querySelector('#bulk')?.open); };

export default async function ({ page, base, fx }) {
  await page.goto(base);
  const files = ['face.jpg', 'pick/face_blur.jpg', 'album/a1_burst.jpg', 'album/a2_burst.jpg', 'album/a4.jpg', 'album/b2.jpg', 'landscape-blue.jpg'];
  await page.setInputFiles('#file-input', files.map(fx));
  await page.waitForFunction(n => document.querySelectorAll('.tile canvas[data-ready]').length === n, files.length);

  // grid zoom
  const w0 = await page.locator('.tile').first().evaluate(e => e.getBoundingClientRect().width);
  await page.click('#lib-zoom-in'); await page.click('#lib-zoom-in');
  assert.ok(await page.locator('.tile').first().evaluate(e => e.getBoundingClientRect().width) > w0 + 20);

  // preset folders: new folder, move an imported preset into it (the colour presets now live in Edit pukal)
  await page.click('#lib-batch'); await page.locator('#lib-presets[open]').waitFor();
  await page.setInputFiles('#preset-input', [fx('warm.cube')]);
  await page.locator('.preset-card', { hasText: 'Warm Test' }).waitFor();
  await page.click('#btn-preset-folder');
  await page.fill('.ask-dlg .ask-in', 'Wedding'); await page.click('.ask-dlg button[value="ok"]');
  await page.locator('.pfolder[data-folder="Wedding"]').waitFor();
  await page.locator('.preset-card', { hasText: 'Warm Test' }).locator('.pmove').selectOption('Wedding');
  await page.waitForFunction(() => { const h = document.querySelector('.pfolder[data-folder="Wedding"] .n'); return h?.textContent === '1'; });
  assert.ok(await page.locator('.pfolder[data-folder="FotoLab"]').count());
  await page.click('#lib-presets-close');

  // editor: Sebelah shows the before picture on the left of the edited one; Sync semua copies the colour to the others
  await page.dblclick('.tile[data-name="face.jpg"]'); await rendered(page);
  await page.click('#ed-split'); await page.waitForTimeout(300); await rendered(page);
  const bb = await page.locator('#ed-before-cv').boundingBox(), ab = await page.locator('#ed-canvas').boundingBox();
  assert.ok(bb && bb.x + bb.width <= ab.x && Math.abs(bb.height - ab.height) < 2, 'before and after side by side');
  await page.click('#ed-split'); await rendered(page);
  await page.locator('#dev-exposure').evaluate(el => { el.value = 0.7; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); });
  await page.waitForTimeout(300);
  // retouch region size
  await page.click('#tab-skin');
  await page.locator('#ed-faces', { hasText: 'muka dikesan' }).waitFor({ timeout: 60_000 });
  await page.locator('#ed-area').evaluate(el => { el.value = 140; el.dispatchEvent(new Event('input')); });
  await page.locator('#ed-smooth').evaluate(el => { el.value = 40; el.dispatchEvent(new Event('input')); });
  await page.waitForTimeout(400);
  await page.click('#ed-sync-all');
  await bulkGo(page);
  let r = await recipes(page);
  assert.equal(r['a4.jpg'].recipe.develop.exposure, 0.7);
  assert.equal(r['face.jpg'].recipe.retouch.area, 140);
  assert.equal(r['a4.jpg'].recipe.retouch ?? null, null, 'retouch not part of Sync semua');
  await page.click('#ed-done');

  // Set semula edit: everything back to the original (Undo exists)
  await page.click('#lib-reset');
  await bulkGo(page);
  r = await recipes(page);
  assert.ok(Object.values(r).every(p => !p.recipe.develop && !p.recipe.retouch));

  // Padam: a selected photo leaves the list
  await page.click('.tile[data-name="landscape-blue.jpg"]');
  page.once('dialog', d => d.accept());
  await page.click('#lib-delete');
  await page.waitForFunction(n => document.querySelectorAll('.tile').length === n, files.length - 1);

  // AI pilih terbaik: the blurred and the repeated burst frame are left out
  await page.click('#nav-pick');
  await page.click('#pick-best');
  await page.getByText(/AI pilih \d+ gambar terbaik/).first().waitFor({ timeout: 120_000 });
  r = await recipes(page);
  assert.equal(r['face_blur.jpg'].pick, 'reject');
  assert.equal(r['face.jpg'].pick, 'keep');
  assert.ok(r['face.jpg'].cull.best);
  assert.ok([r['a1_burst.jpg'].pick, r['a2_burst.jpg'].pick].includes('reject'), 'one of the burst left out');
  assert.equal(await page.locator('#pick-filters .chip.on').getAttribute('data-f'), 'best');
  await page.locator('.toast', { hasText: 'AI pilih' }).locator('.toast-act').click();
  await page.getByText('Pilihan lama dikembalikan').waitFor();
  r = await recipes(page);
  assert.equal(r['face_blur.jpg'].pick ?? null, null);

  // album templates: delete a built-in one, restore it; change one and save as your own
  await page.click('#nav-album');
  await page.click('#album-style [data-v="template"]');
  await page.click('#album-build');
  await page.locator('#album-strip .spread-thumb').first().waitFor({ timeout: 90_000 });
  await page.click('#dz-tabs [data-t="tpl"]');
  const count = async () => +(await page.locator('#dz-tpl-count').textContent()).match(/^\d+/)[0];
  const n0 = await count();
  page.once('dialog', d => d.accept());
  await page.locator('#dz-tpl-grid .tpl').nth(2).locator('.tpl-del').click();
  await page.waitForFunction(n => +document.querySelector('#dz-tpl-count').textContent.match(/^\d+/)[0] === n - 1, n0);
  await page.click('#dz-tpl-restore');
  await page.waitForFunction(n => +document.querySelector('#dz-tpl-count').textContent.match(/^\d+/)[0] === n, n0);
  await page.locator('#dz-tpl-grid .tpl').first().locator('.tpl-edit').click();
  await page.locator('#dz-tpl-edit:not([hidden])').waitFor();
  await page.click('#dz-tpl-edit-save');
  await page.fill('.ask-dlg .ask-in', 'Template saya 1'); await page.click('.ask-dlg button[value="ok"]');
  await page.getByText('Template "Template saya 1" disimpan').waitFor();
  await page.selectOption('#dz-f-style', 'mine');
  assert.match(await page.locator('#dz-tpl-grid').textContent(), /Template saya 1/);
}
