import assert from 'node:assert/strict';

const NAMES = ['a1_burst.jpg', 'a2_burst.jpg', 'a3_burst.jpg', 'a4.jpg', 'b1.jpg', 'b2.jpg', 'b3.jpg'];
const waitDrawn = page => page.waitForFunction(() => document.querySelector('#album-canvas')?.dataset.drawn === '1');
const stored = page => page.evaluate(async () => {
  await new Promise(r => setTimeout(r, 300));
  const db = await new Promise((r, j) => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); q.onerror = j; });
  const a = await new Promise(r => { const q = db.transaction('albums').objectStore('albums').get('current'); q.onsuccess = () => r(q.result); });
  db.close(); return a;
});
const texts = a => a.spreads.flatMap(s => (s.design?.items ?? []).filter(i => i.kind === 'text').map(i => i.text));

export default async function ({ page, base, fx }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', NAMES.map(n => fx(`album/${n}`)));
  await page.waitForFunction(() => document.querySelectorAll('.tile').length === 7);
  // five stars on b3: it must be in the album even when only 3 photos are asked for
  await page.click('#nav-pick');
  for (let i = 0; i < 10 && (await page.locator('#pick-name').textContent()) !== 'b3.jpg'; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('5');
  await page.click('#nav-album');

  // details + theme, Template style, best 3 photos
  await page.fill('#album-names', 'Aisyah & Hakim');
  await page.fill('#album-date', '12 . 12 . 2026');
  await page.selectOption('#album-theme', 'melayu:0');
  await page.click('#album-style [data-v="template"]');
  await page.fill('#album-count', '3');
  await page.click('#album-build');
  await page.locator('#album-strip .spread-thumb').first().waitFor({ timeout: 90_000 });
  await waitDrawn(page);
  let a = await stored(page);
  const photos = new Set(a.spreads.flatMap(s => (s.design?.items ?? []).filter(i => i.kind === 'photo' && i.photo && !i.hidden).map(i => i.photo)));
  const ids = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.tile')].map(t => [t.dataset.name, t.dataset.id])));
  assert.ok(photos.has(ids['b3.jpg']), 'five stars always in');
  assert.ok(photos.size <= 4, `best few only: ${photos.size}`);
  assert.ok(a.spreads.every(s => s.design?.theme?.style === 'melayu'), 'Melayu templates');
  assert.ok(texts(a).includes('Aisyah & Hakim') || texts(a).length === 0);

  // names follow when changed
  await page.fill('#album-names', 'Siti & Amir');
  await page.waitForTimeout(600);
  a = await stored(page);
  assert.ok(!texts(a).includes('Aisyah & Hakim'));

  // template browser: filters and themed previews
  await page.click('#dz-tabs [data-t="tpl"]');
  await page.selectOption('#dz-f-style', 'romantik');
  await page.selectOption('#dz-f-n', '2');
  const cards = page.locator('#dz-tpl-grid .tpl');
  assert.ok(await cards.count() >= 1);
  assert.ok((await cards.locator('.tpl-meta span').allTextContents()).every(t => /2 gambar/.test(t)));
  await page.waitForFunction(() => document.querySelector('#dz-tpl-grid canvas')?.width > 0);
  await cards.first().locator('.tpl-use').click(); await waitDrawn(page);
  a = await stored(page);
  assert.equal(a.spreads[0].design.theme.style, 'romantik');
  await page.selectOption('#dz-f-style', 'all'); await page.selectOption('#dz-f-n', '0');
  assert.match(await page.locator('#dz-tpl-count').textContent(), /^10\d template/);

  // spread tools: copy, undo, lock, add, move
  const n0 = await page.locator('#album-strip .spread-thumb').count();
  await page.click('#sp-dup'); await waitDrawn(page);
  assert.equal(await page.locator('#album-strip .spread-thumb').count(), n0 + 1);
  await page.click('#album-undo'); await waitDrawn(page);
  assert.equal(await page.locator('#album-strip .spread-thumb').count(), n0);
  await page.click('#sp-add'); await waitDrawn(page);
  assert.equal(await page.locator('#album-strip .spread-thumb').count(), n0 + 1);
  assert.equal(await page.locator('#album-stage .ditem.k-photo').count(), 0, 'blank spread');

  // tray: drag an unused photo onto the blank spread
  const trayImg = page.locator('#album-tray img').first();
  await trayImg.waitFor();
  const name = await trayImg.getAttribute('title');
  await trayImg.dragTo(page.locator('#album-stage'));
  await waitDrawn(page);
  assert.equal(await page.locator('#album-stage .ditem.k-photo').count(), 1);
  assert.equal(await page.locator('#album-stage .ditem.k-photo').getAttribute('data-name'), name);

  // lock spread 1, build again: it stays
  await page.click('#album-strip .spread-thumb >> nth=0'); await waitDrawn(page);
  a = await stored(page);
  const keep = JSON.stringify(a.spreads[0].design.items.filter(i => i.kind === 'photo').map(i => i.photo));
  await page.click('#sp-lock');
  page.once('dialog', d => d.accept());
  await page.click('#album-build');
  await page.waitForTimeout(1500); await waitDrawn(page);
  a = await stored(page);
  assert.equal(a.spreads[0].locked, true);
  assert.equal(JSON.stringify(a.spreads[0].design.items.filter(i => i.kind === 'photo').map(i => i.photo)), keep);

  // theme on every spread
  await page.selectOption('#album-theme', 'mewah:0');
  await page.click('#album-theme-all');
  await page.getByText(/diguna pada \d+ spread/).first().waitFor();
  a = await stored(page);
  assert.ok(a.spreads.filter(s => s.design).every(s => s.design.bg === '#0d0d0d'));
}
