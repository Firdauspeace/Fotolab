import assert from 'node:assert/strict';

// Photo folders above the grid: make one, move photos by menu and by dragging, open it, import into it, export it
export default async function ({ page, base, fx }) {
  const ask = async v => { await page.fill('.ask-dlg .ask-in', v); await page.click('.ask-dlg button[value="ok"]'); };
  const shown = () => page.$$eval('#grid .tile:not([hidden])', l => l.map(t => t.dataset.name).sort());
  await page.goto(base);
  await page.setInputFiles('#file-input', [fx('face.jpg'), fx('dust.jpg'), fx('portrait.jpg')]);
  await page.locator('.tile canvas[data-ready]').nth(2).waitFor();
  // + Folder with two photos selected: they go in, and the folder opens
  await page.click('.tile[data-name="face.jpg"]'); await page.click('.tile[data-name="dust.jpg"]', { modifiers: ['Control'] });
  await page.click('#folder-add'); await ask('Akad');
  await page.locator('.fchip.on[data-folder="Akad"]').waitFor();
  assert.deepEqual(await shown(), ['dust.jpg', 'face.jpg']);
  assert.equal(await page.locator('#library .lib-head h1').textContent(), 'Akad');
  // All photos again; move the portrait by the menu into a new folder
  await page.click('.fchip[data-folder=""] .fopen');
  assert.equal((await shown()).length, 3);
  await page.click('.tile[data-name="portrait.jpg"]');
  await page.selectOption('#lib-move', '__new'); await ask('Sanding');
  await page.locator('.fchip[data-folder="Sanding"] b', { hasText: '1' }).waitFor();
  // drag a photo from All onto Sanding
  await page.locator('.tile[data-name="face.jpg"]').dragTo(page.locator('.fchip[data-folder="Sanding"] .fopen'));
  await page.locator('.fchip[data-folder="Sanding"] b', { hasText: '2' }).waitFor();
  assert.equal(await page.locator('#drop').isHidden(), true, 'dragging a photo is not an import');
  // import while a folder is open: the new photo lands in it
  await page.click('.fchip[data-folder="Akad"] .fopen');
  await page.setInputFiles('#file-input', [fx('tilted.jpg')]);
  await page.locator('.tile[data-name="tilted.jpg"] canvas[data-ready]').waitFor();
  assert.deepEqual(await shown(), ['dust.jpg', 'tilted.jpg']);
  // editor arrows stay inside the folder
  await page.dblclick('.tile[data-name="dust.jpg"]');
  await page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
  assert.equal(await page.locator('#frames button').count(), 2);
  await page.keyboard.press('Escape');
  // export offers this folder
  await page.click('#btn-export'); await page.locator('#export[open]').waitFor();
  assert.ok(await page.locator('input[name="ex-w"][value="folder"]').isChecked());
  assert.match(await page.locator('#ex-summary').textContent(), /2 gambar/);
  await page.click('#ex-cancel');
  // rename and remove: photos stay
  await page.locator('.fchip[data-folder="Akad"]').hover(); await page.click('.fchip[data-folder="Akad"] .fren'); await ask('Akad Nikah');
  await page.locator('.fchip.on[data-folder="Akad Nikah"]').waitFor();
  page.once('dialog', d => d.accept());
  await page.locator('.fchip[data-folder="Akad Nikah"]').hover(); await page.click('.fchip[data-folder="Akad Nikah"] .fdel');
  await page.locator('.fchip.on[data-folder=""]').waitFor();
  assert.equal((await shown()).length, 4);
  // folders are kept with the catalog
  await page.reload(); await page.locator('.fchip[data-folder="Sanding"] b', { hasText: '2' }).waitFor();
}
