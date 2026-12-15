import assert from 'node:assert/strict';

const FILES = ['face.jpg', 'pick/face_blur.jpg', 'album/a1_burst.jpg', 'album/a2_burst.jpg', 'album/a4.jpg'];
const current = page => page.locator('#pick-name').textContent();
const goTo = async (page, name) => {
  await page.click('#pick-filters [data-f="all"]');
  for (let i = 0; i < 10 && (await current(page)) !== name; i++) await page.keyboard.press('ArrowRight');
  assert.equal(await current(page), name);
};

export default async function ({ page, base, fx }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', FILES.map(fx));
  await page.waitForFunction(n => document.querySelectorAll('.tile').length === n, FILES.length);
  await page.click('#nav-pick');
  await page.click('#pick-analyse');
  await page.waitForFunction(() => document.querySelector('#pick-filters [data-f="todo"] .n')?.textContent === '0', null, { timeout: 120_000 });

  // stars by key, shown in the head, counted in "Ada bintang", on the grid tile
  await goTo(page, 'face.jpg');
  await page.keyboard.press('4');
  await page.waitForFunction(() => document.querySelectorAll('#pick-stars button.on').length === 4);
  assert.equal(await page.locator('#pick-filters [data-f="rated"] .n').textContent(), '1');

  // Protect: X refused, "Terima cadangan" keeps it even though it looks blurred
  await goTo(page, 'face_blur.jpg');
  await page.keyboard.press('l');
  await page.locator('#pick-lock.on').waitFor();
  await page.keyboard.press('x');
  await page.getByText('Gambar ni dilindungi').first().waitFor();
  assert.match(await page.locator('#pick-state').textContent(), /Cadangan: Simpan/);
  await page.click('#pick-accept');
  await page.getByText(/disimpan, \d+ dibuang/).first().waitFor();
  await goTo(page, 'face_blur.jpg');
  assert.match(await page.locator('#pick-state').textContent(), /Disimpan/);
  assert.equal(await page.locator('#pick-filters [data-f="protect"] .n').textContent(), '1');

  // Banding: the burst side by side, sharpest marked; P/X act on the highlighted one
  await goTo(page, 'a1_burst.jpg');
  await page.keyboard.press('c');
  await page.locator('#pick-compare:not([hidden]) figure').first().waitFor();
  assert.ok(await page.locator('#pick-compare figure').count() >= 2);
  assert.equal(await page.locator('#pick-compare .best').count(), 1);
  await page.click('#pick-compare figure[data-id] >> nth=1');
  const second = await current(page);
  await page.keyboard.press('3');
  await page.waitForFunction(() => /★★★/.test(document.querySelector('#pick-compare figure.on figcaption')?.textContent || ''));
  assert.notEqual(second, 'a1_burst.jpg');
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#pick-compare').isHidden());

  // grid: tags on the tile; a protected photo is not removed with Delete
  await page.click('#nav-photos');
  assert.match(await page.locator('.tile[data-name="face.jpg"] .tags').textContent(), /★★★★/);
  assert.match(await page.locator('.tile[data-name="face_blur.jpg"] .tags').textContent(), /🔒/);
  await page.click('.tile[data-name="face_blur.jpg"]');
  await page.keyboard.press('Delete');
  await page.getByText('dilindungi tak dibuang').first().waitFor();
  assert.equal(await page.locator('.tile').count(), FILES.length);
}
