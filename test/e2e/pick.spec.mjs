import assert from 'node:assert/strict';
import { exportNow } from './export-helper.mjs';

const FILES = ['face.jpg', 'pick/face_blur.jpg', 'album/a1_burst.jpg', 'album/a2_burst.jpg', 'album/a4.jpg', 'album/b2.jpg'];
const countIs = (page, f, n) => page.waitForFunction(([f, n]) => document.querySelector(`#pick-filters [data-f="${f}"] .n`)?.textContent === String(n), [f, n]);
const count = (page, f) => page.locator(`#pick-filters [data-f="${f}"] .n`).textContent().then(Number);
const current = page => page.locator('#pick-name').textContent();
const labelsOf = async (page, name) => {
  await page.click('#pick-filters [data-f="all"]');
  for (let i = 0; i < 10 && (await current(page)) !== name; i++) await page.keyboard.press('ArrowRight');
  assert.equal(await current(page), name);
  return page.locator('#pick-labels .lab').allTextContents();
};

export default async function ({ page, base, fx, shots }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', FILES.map(fx));
  await page.waitForFunction(n => document.querySelectorAll('.tile').length === n, FILES.length);

  await page.click('#nav-pick');
  await countIs(page, 'todo', 6);
  await page.click('#pick-analyse');
  await page.waitForFunction(() => document.querySelector('#pick-filters [data-f="todo"] .n')?.textContent === '0', null, { timeout: 120_000 });

  assert.deepEqual(await labelsOf(page, 'face.jpg'), []);
  assert.ok((await labelsOf(page, 'face_blur.jpg')).includes('Kabur'));
  assert.ok((await labelsOf(page, 'a1_burst.jpg')).includes('Berulang'));
  assert.ok(!(await labelsOf(page, 'a2_burst.jpg')).includes('Berulang'));
  assert.equal(await count(page, 'mata'), 0);

  // keyboard decisions; P/X move on to the next photo
  const nameIs = n => page.waitForFunction(n => document.querySelector('#pick-name').textContent === n, n);
  const stateHas = t => page.waitForFunction(t => document.querySelector('#pick-state').textContent.includes(t), t);
  await labelsOf(page, 'face.jpg');
  await page.keyboard.press('x');
  await page.waitForFunction(() => document.querySelector('#pick-name').textContent !== 'face.jpg');
  await page.keyboard.press('ArrowLeft');
  await nameIs('face.jpg'); await stateHas('Dibuang');
  await page.keyboard.press('u');
  await stateHas('Cadangan: Simpan');
  await page.keyboard.press('p');
  await page.waitForFunction(() => document.querySelector('#pick-name').textContent !== 'face.jpg');
  await page.keyboard.press('ArrowLeft');
  await nameIs('face.jpg'); await stateHas('Disimpan');

  // accept suggestions: labelled -> rejected, the rest kept; face.jpg (already kept) untouched
  await page.click('#pick-accept');
  await page.getByText('Boleh ubah bila-bila').waitFor();
  const rejected = await count(page, 'reject'), kept = await count(page, 'keep');
  assert.ok(rejected >= 2, `rejected ${rejected}`);
  assert.equal(rejected + kept, 6);
  await page.screenshot({ path: `${shots}pick.png` });

  // reload keeps decisions; Gambar shows rejected tiles
  await page.reload();
  await page.waitForFunction(n => document.querySelectorAll('.tile').length === n, FILES.length);
  assert.equal(await page.locator('.tile.rejected').count(), rejected);
  await page.click('#nav-pick');
  await countIs(page, 'reject', rejected);

  // export "all" skips rejected; an explicit selection of a rejected photo still exports
  await page.click('#nav-photos');
  const downloads = [];
  page.on('download', d => downloads.push(d));
  await exportNow(page);
  await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /siap export/.test(t.textContent)));
  await page.waitForTimeout(300);
  assert.equal(downloads.length, kept);
  assert.ok(!downloads.some(d => d.suggestedFilename().startsWith('face_blur')));
  await page.click('.tile[data-name="face_blur.jpg"]');
  const [one] = await Promise.all([page.waitForEvent('download'), exportNow(page)]);
  assert.equal(one.suggestedFilename(), 'face_blur_fotolab.jpg');
  await page.click('.tile[data-name="face_blur.jpg"]');

  // album "Semua" leaves rejected photos out
  await page.click('#nav-album');
  await page.locator('#album-source [data-v="all"]', { hasText: `Semua (${kept})` }).waitFor();

  // a new photo shows as not analysed; analysing again keeps decisions
  await page.click('#nav-photos');
  await page.setInputFiles('#file-input', [fx('album/b1.jpg')]);
  await page.waitForFunction(() => document.querySelectorAll('.tile').length === 7);
  await page.click('#nav-pick');
  await countIs(page, 'todo', 1);
  await page.click('#pick-analyse');
  await page.waitForFunction(() => document.querySelector('#pick-filters [data-f="todo"] .n')?.textContent === '0', null, { timeout: 60_000 });
  await countIs(page, 'reject', rejected);
}
