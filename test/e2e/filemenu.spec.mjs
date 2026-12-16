import assert from 'node:assert/strict';

// The catalog chip is a File menu; Ctrl+S saves the catalog to its file (asks where only the first time)
export default async function ({ page, base, fx }) {
  await page.addInitScript(() => {
    window.__picks = 0;
    window.showSaveFilePicker = async () => { window.__picks++; return (await navigator.storage.getDirectory()).getFileHandle('Ujian.fotolab', { create: true }); };
    window.showOpenFilePicker = async () => [await (await navigator.storage.getDirectory()).getFileHandle('Ujian.fotolab')];
  });
  await page.goto(base);
  await page.setInputFiles('#file-input', [fx('face.jpg')]);
  await page.locator('.tile canvas[data-ready]').waitFor();
  const saved = () => page.evaluate(async () => { const f = await (await (await navigator.storage.getDirectory()).getFileHandle('Ujian.fotolab')).getFile(); return [f.size, new TextDecoder().decode((await f.arrayBuffer()).slice(0, 6))]; });
  // Ctrl+S: where to save is asked once
  await page.keyboard.press('Control+s');
  await page.getByText('disimpan ke Ujian.fotolab').waitFor();
  let [size, magic] = await saved();
  assert.ok(size > 1000 && magic === 'FLKAT1', `${size} ${magic}`);
  assert.equal(await page.locator('#catalog-name.dirty').count(), 0);
  // a change: the chip shows a dot until the next Ctrl+S, which writes the same file without asking
  await page.click('#nav-pick'); await page.waitForTimeout(400); await page.keyboard.press('3'); // 3 stars in Cull
  await page.locator('#catalog-name.dirty').waitFor();
  await page.waitForTimeout(300);
  await page.keyboard.press('Control+s');
  await page.waitForFunction(() => !document.querySelector('#catalog-name').classList.contains('dirty'));
  assert.equal(await page.evaluate(() => window.__picks), 1, 'asked once');
  // the menu
  await page.click('#nav-photos');
  await page.click('#catalog-name');
  const items = await page.locator('#file-menu button').allTextContents();
  for (const w of ['Katalog baru', 'Buka katalog', 'Simpan katalog', 'Simpan katalog sebagai', 'Import gambar', 'Export', 'Urus katalog']) assert.ok(items.some(t => t.includes(w)), w);
  await page.click('#file-menu [data-act="new"]');
  await page.fill('.ask-dlg .ask-in', 'Majlis Baru');
  await Promise.all([page.waitForEvent('load'), page.click('.ask-dlg button[value="ok"]')]);
  await page.locator('#catalog-name', { hasText: 'Majlis Baru' }).waitFor();
  assert.equal(await page.locator('.tile').count(), 0, 'a new catalog is empty');
  // Ctrl+O opens the saved file as a catalog
  await Promise.all([page.waitForEvent('load'), page.keyboard.press('Control+o')]);
  await page.locator('.tile[data-name="face.jpg"]').waitFor();
  await page.locator('#catalog-name', { hasText: 'Katalog utama (2)' }).waitFor();
  // switch back from the menu
  await page.click('#catalog-name');
  await Promise.all([page.waitForEvent('load'), page.locator('#file-menu [data-cat="default"]').click()]);
  await page.locator('#catalog-name', { hasText: 'Katalog utama' }).waitFor();
}
