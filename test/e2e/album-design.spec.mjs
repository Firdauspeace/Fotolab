import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const NAMES = ['a1_burst.jpg', 'a2_burst.jpg', 'a3_burst.jpg', 'a4.jpg', 'b1.jpg', 'b2.jpg', 'b3.jpg'];
const waitDrawn = page => page.waitForFunction(() => document.querySelector('#album-canvas')?.dataset.drawn === '1');
const layers = page => page.locator('#dz-layers .layer-row .nm').allTextContents();
const toastLike = (page, re) => page.waitForFunction(r => [...document.querySelectorAll('.toast')].some(t => new RegExp(r).test(t.textContent)), re.source, { timeout: 60_000 });
function jpegSize(buf) {
  for (let i = 2; i < buf.length;) {
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return null;
}

export default async function ({ page, base, fx, shots }) {
  const png = `data:image/png;base64,${readFileSync(fx('magenta.png')).toString('base64')}`;
  const calls = { generate: [], fill: [], layout: 0 };
  await page.route('**/api/generate', async r => { calls.generate.push(r.request().postDataJSON()); await r.fulfill({ json: { image: png } }); });
  await page.route('**/api/fill', async r => { calls.fill.push(r.request().postDataJSON()); await r.fulfill({ json: { image: png } }); });
  await page.route('**/api/layout', async r => { calls.layout++; await r.fulfill({ json: { slots: [{ x: 0.05, y: 0.1, w: 0.4, h: 0.8, kind: 'photo', shape: 'rect' }, { x: 0.55, y: 0.1, w: 0.4, h: 0.5, kind: 'photo', shape: 'oval' }, { x: 0.55, y: 0.7, w: 0.4, h: 0.08, kind: 'text', shape: 'rect' }] } }); });

  await page.goto(base);
  // left rail
  assert.equal(await page.locator('.app-rail #nav-album').isVisible(), true);
  await page.setInputFiles('#file-input', NAMES.map(n => fx(`album/${n}`)));
  await page.waitForFunction(() => document.querySelectorAll('.tile').length === 7);
  await page.click('#nav-album');
  assert.equal(await page.locator('#view-title').textContent(), 'Album');

  // build in Collage style
  await page.click('#album-style [data-v="collage"]');
  await page.click('#album-build');
  await page.locator('#album-strip .spread-thumb').first().waitFor({ timeout: 90_000 });
  await waitDrawn(page);
  const n = await page.locator('#album-stage .ditem.k-photo').count();
  assert.ok(n >= 2, `collage photos: ${n}`);
  assert.equal(await page.locator('#dz-style .on').textContent(), 'Collage');
  assert.equal(await page.locator('#dz-shuffle').isVisible(), true);
  const tilted = await page.locator('#album-stage .ditem.k-photo').evaluateAll(els => els.filter(e => !/rotate\(0deg\)/.test(e.style.transform)).length);
  assert.ok(tilted >= 1, 'some photos are tilted');
  await page.screenshot({ path: `${shots}album-collage.png` });

  // Acak lagi gives another arrangement
  const pos = () => page.locator('#album-stage .ditem.k-photo').evaluateAll(els => els.map(e => e.style.left + e.style.top).sort().join());
  const p0 = await pos();
  await page.click('#dz-shuffle'); await waitDrawn(page);
  assert.notEqual(await pos(), p0);

  // select, move by dragging, undo
  const item = page.locator('#album-stage .ditem.k-photo').first();
  const uid = await item.getAttribute('data-uid');
  const box = await item.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 10, { steps: 6 }); await page.mouse.up();
  await waitDrawn(page);
  const moved = await page.locator(`#album-stage .ditem[data-uid="${uid}"]`).boundingBox();
  assert.ok(Math.abs(moved.x - box.x - 60) < 6, `moved ${moved.x - box.x}`);
  assert.equal(await page.locator(`#album-stage .ditem[data-uid="${uid}"]`).getAttribute('class').then(c => c.includes('on')), true);
  assert.equal(await page.locator('#dp-swap').isVisible(), true);
  await page.click('#album-undo'); await waitDrawn(page);
  const back = await page.locator(`#album-stage .ditem[data-uid="${uid}"]`).boundingBox();
  assert.ok(Math.abs(back.x - box.x) < 3, 'undo moves it back');
  await page.click('#album-redo'); await waitDrawn(page);

  // rotate and shape from the panel
  await page.locator(`#album-stage .ditem[data-uid="${uid}"]`).click();
  await page.locator('#dp-rot').fill('12'); await page.waitForTimeout(400); await waitDrawn(page);
  assert.match(await page.locator(`#album-stage .ditem[data-uid="${uid}"]`).getAttribute('style'), /rotate\(12deg\)/);
  await page.click('#dp-shape [data-v="oval"]'); await waitDrawn(page);

  // text layer with a wedding font
  const before = (await layers(page)).length;
  await page.click('#dz-add-text'); await waitDrawn(page);
  assert.equal((await layers(page)).length, before + 1);
  await page.locator('#dp-text').fill('Aina & Hakim'); await page.waitForTimeout(400);
  await page.click('#dp-font button[data-f]:not([data-f="script"]) >> nth=2');
  await waitDrawn(page);
  assert.ok((await layers(page)).some(t => /Aina & Hakim/.test(t)));
  await page.keyboard.press('Escape');

  // AI background (mocked): lands at the bottom, locked
  await page.click('#dz-tabs [data-t="ai"]');
  await page.locator('#dz-bg-prompt').fill('kertas krim, bunga halus');
  await page.click('#dz-gen-bg');
  await toastLike(page, /Latar AI ditambah/);
  assert.equal(calls.generate.length, 1);
  assert.match(calls.generate[0].prompt, /kertas krim/);
  assert.ok(Math.abs(calls.generate[0].aspect - 3) < 1e-6);
  await page.click('#dz-tabs [data-t="layer"]');
  const ls = await layers(page);
  assert.equal(ls[ls.length - 1], 'Latar AI');

  // AI fill on an area (mocked)
  await page.click('#dz-tabs [data-t="ai"]');
  await page.click('#dz-fill-mode');
  const st = await page.locator('#album-stage').boundingBox();
  await page.mouse.move(st.x + st.width * 0.6, st.y + st.height * 0.2); await page.mouse.down();
  await page.mouse.move(st.x + st.width * 0.75, st.y + st.height * 0.5, { steps: 5 }); await page.mouse.up();
  assert.equal(await page.locator('#album-stage .fill-rect').count(), 1);
  await page.locator('#dz-fill-prompt').fill('bunga ros putih');
  await page.click('#dz-fill-go');
  await page.waitForFunction(() => [...document.querySelectorAll('#dz-layers .nm')].some(e => /AI Fill/.test(e.textContent)), null, { timeout: 60_000 });
  assert.equal(calls.fill.length, 1);
  assert.match(calls.fill[0].image, /^data:image\/png/);
  await page.screenshot({ path: `${shots}album-design-ai.png` });

  // templates: built-in, from a paper sketch, from a design sample (AI, mocked)
  await page.click('#dz-tabs [data-t="tpl"]');
  await page.click('.tpl[data-id="b-klasik"] .tpl-use'); await waitDrawn(page);
  assert.equal(await page.locator('#dz-style .on').textContent(), 'Template');
  assert.equal(await page.locator('#album-stage .ditem.k-photo').count() - await page.locator('#album-stage .ditem.k-photo.vacant').count() >= 1, true);
  await page.setInputFiles('#dz-sketch', fx('sketch.jpg'));
  await toastLike(page, /Template "Sketch 1" disimpan \(4 gambar\)/);
  await waitDrawn(page);
  assert.equal(await page.locator('.tpl.on .tpl-meta span').textContent(), 'Sketch 1 · 4 gambar');
  assert.equal(await page.locator('#album-stage .ditem.k-text').count(), 1);
  await page.screenshot({ path: `${shots}album-sketch.png` });
  await page.setInputFiles('#dz-sample', fx('landscape-blue.jpg'));
  await toastLike(page, /Template "Contoh 1" disimpan/);
  assert.equal(calls.layout, 1);
  await page.click('#dz-tabs [data-t="ai"]');
  assert.equal(await page.locator('#dz-use-ref').isEnabled(), true);

  // back to Kemas, then Bebas keeps the same picture as layers
  await page.click('#dz-style [data-s="kemas"]'); await waitDrawn(page);
  assert.ok(await page.locator('#album-stage .slot').count() >= 1);
  const kemasCount = await page.locator('#album-stage .slot').count();
  await page.click('#dz-style [data-s="free"]'); await waitDrawn(page);
  assert.equal(await page.locator('#album-stage .ditem.k-photo').count(), kemasCount);

  // reload keeps design spreads and saved templates (first let the save land in IndexedDB)
  await page.waitForFunction(async () => {
    const db = await new Promise((r, j) => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); q.onerror = j; });
    const a = await new Promise(r => { const q = db.transaction('albums').objectStore('albums').get('current'); q.onsuccess = () => r(q.result); });
    db.close();
    return a?.spreads?.some(s => s.design?.style === 'free');
  });
  await page.reload();
  await page.click('#nav-album');
  await waitDrawn(page);
  await page.locator('#album-stage .ditem').first().waitFor(); // the saved album loads just after the first draw
  await page.click('#dz-tabs [data-t="tpl"]');
  assert.ok(await page.locator('.tpl[data-id^="t"]').count() >= 2);

  // export a design spread at full size
  const downloads = [];
  page.on('download', d => downloads.push(d));
  await page.click('#album-export'); await page.locator('#album-export-dlg[open]').waitFor(); await page.click('#ax-go');
  await toastLike(page, /siap export/);
  await page.waitForTimeout(500);
  const spreads = downloads.filter(d => d.suggestedFilename().startsWith('album_spread'));
  assert.ok(spreads.length >= 1);
  for (const d of spreads) assert.deepEqual(jpegSize(readFileSync(await d.path())), [9071, 3071]);
}
