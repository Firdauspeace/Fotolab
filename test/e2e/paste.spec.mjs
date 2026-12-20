import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rendered = page => page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
const recipes = page => page.evaluate(async () => {
  const db = await new Promise((r, j) => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); q.onerror = j; });
  const all = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result); });
  return Object.fromEntries(all.map(p => [p.name, { ...p.recipe, masks: p.recipe.masks?.map(m => ({ id: m.id, effect: m.effect, parts: m.parts.length })) }]));
});

// Ctrl + click holds photos in the editor filmstrip, Tampal pastes to all of them; Halation / masks / spots are copied too;
// colour presets can be deleted; leaving with an unsaved .fotolab file asks first
export default async function ({ page, base, fx }) {
  const blue = readFileSync(fx('landscape-blue.jpg'));
  await page.goto(base);
  await page.setInputFiles('#file-input', ['a', 'b', 'c'].map(n => ({ name: n + '.jpg', mimeType: 'image/jpeg', buffer: blue })));
  await page.waitForFunction(() => document.querySelectorAll('.tile canvas[data-ready]').length === 3);
  // photo a gets a Halation brush mask, a spot and exposure, as if drawn in the editor
  await page.evaluate(async () => {
    const lib = await import('/js/library.js'), a = [...lib.photos.values()].find(p => p.name === 'a.jpg');
    const png = await new Promise(r => { const c = document.createElement('canvas'); c.width = c.height = 8; c.getContext('2d').fillRect(0, 0, 8, 8); c.toBlob(r); });
    await lib.setRecipe(a.id, { ...a.recipe, develop: { exposure: 0.5 }, heals: [{ x: 0.3, y: 0.3, r: 0.02, sx: 0.5, sy: 0.5 }],
      masks: [{ id: 'fx1', parts: [{ type: 'brush', png, mode: 'add' }], effect: { kind: 'halation', strength: 40 }, adjust: {} }] });
  });
  await page.dblclick('.tile[data-name="a.jpg"]'); await rendered(page);
  // copy: every kind of edit has a tick box (none of them dropped), then copy all
  await page.click('#lp-copy');
  for (const g of ['brushfx', 'masks', 'spots', 'crop', 'layers', 'effects']) assert.equal(await page.locator(`.copy-groups input[value="${g}"]`).count(), 1, g);
  assert.equal((await page.locator('.copy-dlg [value="ok"]').textContent()).trim(), 'Salin pilihan', 'not "Duplicate"');
  await page.click('#cp-all'); await page.click('.copy-dlg [value="ok"]');
  // hold b and c with Ctrl + click; the open photo stays
  const others = page.locator('#frames button:not(.on)');
  await others.nth(0).click({ modifiers: ['Control'] }); await others.nth(1).click({ modifiers: ['Control'] });
  assert.equal(await page.locator('#frames button.sel').count(), 2);
  assert.equal(await page.locator('#frames button.on').count(), 1);
  assert.match(await page.locator('#film-count').textContent(), /3 dipilih/);
  assert.match(await page.locator('#film-paste').textContent(), /Tampal ke 3 gambar/);
  await page.click('#film-paste');
  await page.getByText('Tampal setting: 2 gambar diubah').waitFor();
  const r = await recipes(page);
  for (const n of ['b.jpg', 'c.jpg']) {
    assert.equal(r[n].develop.exposure, 0.5, n + ' exposure');
    assert.equal(r[n].masks?.[0]?.effect?.kind, 'halation', n + ' halation brush');
    assert.equal(r[n].heals?.length, 1, n + ' spot');
  }
  // paste again: same ids replace, nothing is doubled
  await page.click('#film-paste'); await page.getByText('Tampal setting: 2 gambar diubah').nth(1).waitFor().catch(() => {});
  await page.waitForTimeout(600);
  assert.equal((await recipes(page))['b.jpg'].masks.length, 1, 'pasting twice does not double');
  // Ctrl + C / Ctrl + V
  await page.keyboard.press('Control+c'); await page.getByText(/^Disalin:/).first().waitFor();
  // a plain click on a frame drops the held photos
  await others.nth(0).click();
  await page.waitForFunction(() => document.querySelectorAll('#frames button.sel').length === 0);
  await rendered(page);

  // colour presets: delete one, restore the built-in ones
  await page.click('#tab-color');
  const n0 = await page.locator('#looks button').count();
  const tile = page.locator('#looks button[data-id^="studio-"]').first();
  await tile.hover();
  page.once('dialog', d => d.accept());
  await tile.locator('.look-del').click();
  await page.waitForFunction(n => document.querySelectorAll('#looks button:not(.look-restore)').length === n - 1, n0);
  await page.locator('.look-restore').click();
  await page.waitForFunction(n => !document.querySelector('.look-restore') && document.querySelectorAll('#looks button').length === n, n0);
  // tiles keep their shape (they used to be squashed to the top strip)
  await page.waitForFunction(() => document.querySelectorAll('#looks button')[2]?.getBoundingClientRect().height > 70, null, { timeout: 5000 })
    .catch(async () => assert.fail('preset tile height ' + await page.locator('#looks button').nth(2).evaluate(b => b.getBoundingClientRect().height)));

  // leaving with changes that are not in the .fotolab file asks first (browser: its own box)
  await page.click('#ed-done');
  assert.equal(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('fotolab.catalogDirty') && localStorage.getItem(k) === '1')), true, 'catalog marked as changed');
  let prompt = null; page.on('dialog', d => { prompt = d.type(); d.dismiss(); });
  await page.close({ runBeforeUnload: true });
  await new Promise(r => setTimeout(r, 800));
  assert.equal(prompt, 'beforeunload');
}
