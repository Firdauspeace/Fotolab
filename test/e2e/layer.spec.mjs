import assert from 'node:assert/strict';
import { exportNow } from './export-helper.mjs';
import { readFileSync } from 'node:fs';

const rendered = page => page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
const settle = async page => { await page.waitForTimeout(400); await rendered(page); };
const px = (page, fx, fy) => page.locator('#ed-canvas').evaluate((c, [fx, fy]) => [...c.getContext('2d').getImageData(Math.round((c.width - 1) * fx), Math.round((c.height - 1) * fy), 1, 1).data].slice(0, 3), [fx, fy]);
const hash = page => page.locator('#ed-canvas').evaluate(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) >>> 0; return h; });
const isMagenta = p => p[0] > 200 && p[1] < 80 && p[2] > 200;
const rows = page => page.locator('#ly-list .layer-row span:nth-child(2)').allTextContents();

export default async function ({ page, base, fx, shots }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', [fx('face.jpg'), fx('landscape-blue.jpg')]);
  await page.waitForFunction(() => document.querySelectorAll('.tile canvas[data-ready]').length === 2);
  await page.dblclick('.tile[data-name="face.jpg"]');
  await page.click('#tab-layer');
  await rendered(page);
  const h0 = await hash(page);
  assert.equal(await page.locator('#ly-list .layer-row').count(), 0);

  // text layer, other font
  await page.click('#ly-add-text');
  await page.fill('#ly-text', 'Selamat Pengantin Baru');
  await page.click('#ly-font [data-f="cinzel"]');
  await settle(page);
  assert.notEqual(await hash(page), h0, 'text drawn');
  assert.deepEqual(await rows(page), ['Teks: Selamat Pengantin Baru', 'Gambar asal']);

  // image layer (magenta PNG), centred
  await page.setInputFiles('#ly-file', fx('magenta.png'));
  await settle(page);
  assert.ok(isMagenta(await px(page, 0.5, 0.5)), 'image on top');
  assert.equal((await rows(page))[0], 'magenta.png');
  // opacity 50% mixes with the photo; multiply darkens
  await page.locator('#ly-opacity').fill('50'); await settle(page);
  const half = await px(page, 0.5, 0.5);
  assert.ok(!isMagenta(half), `half opacity: ${half}`);
  await page.locator('#ly-opacity').fill('100');
  await page.selectOption('#ly-blend', 'multiply'); await settle(page);
  await page.selectOption('#ly-blend', 'normal'); await settle(page);

  // drag it to the right
  const cv = await page.locator('#ed-canvas').boundingBox();
  await page.mouse.move(cv.x + cv.width / 2, cv.y + cv.height / 2); await page.mouse.down();
  await page.mouse.move(cv.x + cv.width * 0.8, cv.y + cv.height / 2, { steps: 6 }); await page.mouse.up();
  await settle(page);
  assert.ok(isMagenta(await px(page, 0.8, 0.5)), 'moved right');
  assert.ok(!isMagenta(await px(page, 0.3, 0.5)), 'left of it is the photo again');

  // background swap: fill the canvas, move under the photo, cut the person out of the photo
  await page.click('#ly-cover'); await settle(page);
  assert.ok(isMagenta(await px(page, 0.05, 0.05)));
  await page.click('#ly-down'); await page.click('#ly-down'); await settle(page);
  assert.deepEqual(await rows(page), ['Teks: Selamat Pengantin Baru', 'Gambar asal', 'magenta.png']);
  assert.ok(!isMagenta(await px(page, 0.05, 0.05)), 'photo covers the layer below');
  await page.click('#ly-list .layer-row:has-text("Gambar asal")');
  await page.click('#ly-auto');
  await page.waitForFunction(() => document.querySelector('#ly-auto')?.textContent === 'Buang latar' && !document.querySelector('#ly-auto').disabled, null, { timeout: 120_000 });
  await settle(page);
  const corner = await px(page, 0.03, 0.97), face = await px(page, 0.45, 0.22);
  assert.ok(isMagenta(corner), `background replaced: ${corner}`);
  assert.ok(!isMagenta(face), `person kept: ${face}`);
  await page.screenshot({ path: `${shots}layer.png` });

  // brush "tunjuk" brings the photo back at the corner
  await page.click('#ly-mode [data-m="show"]');
  await page.locator('#ly-brush').fill('200');
  await page.mouse.move(cv.x + cv.width * 0.03, cv.y + cv.height * 0.97); await page.mouse.down();
  await page.mouse.move(cv.x + cv.width * 0.06, cv.y + cv.height * 0.95, { steps: 3 }); await page.mouse.up();
  await settle(page);
  assert.ok(!isMagenta(await px(page, 0.03, 0.97)), 'painted back');

  // hide the text layer with the eye, then show it again
  const withText = await hash(page);
  await page.click('#ly-list .layer-row:has-text("Teks") .eye'); await settle(page);
  assert.notEqual(await hash(page), withText);
  await page.click('#ly-list .layer-row:has-text("Teks") .eye'); await settle(page);

  // text on every photo
  await page.click('#ly-list .layer-row:has-text("Teks")');
  page.once('dialog', d => d.accept());
  await page.click('#ly-all');
  await page.locator('.toast:has-text("Layer diletak di 1 gambar")').waitFor();
  await page.click('#ed-done');

  // reload: layers kept; the other photo has the text
  await page.reload();
  await page.waitForFunction(() => document.querySelectorAll('.tile canvas[data-ready]').length === 2);
  await page.dblclick('.tile[data-name="landscape-blue.jpg"]');
  await page.click('#tab-layer'); await rendered(page);
  assert.deepEqual(await rows(page), ['Teks: Selamat Pengantin Baru', 'Gambar asal']);
  await page.click('#ed-done');
  await page.dblclick('.tile[data-name="face.jpg"]');
  await page.click('#tab-layer'); await rendered(page);
  assert.equal((await rows(page)).length, 3);
  assert.ok(isMagenta(await px(page, 0.97, 0.03)), 'mask kept after reload');
  await page.click('#ed-done');

  // export (worker) has the layers too: magenta background, and the text band differs from a no-text render
  await page.click('.tile[data-name="face.jpg"]');
  const [dl] = await Promise.all([page.waitForEvent('download'), exportNow(page)]);
  const bytes = readFileSync(await dl.path()).toString('base64');
  const probe = await page.evaluate(async b64 => {
    const bmp = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + b64)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
    const at = (fx, fy) => [...g.getImageData(Math.round((bmp.width - 1) * fx), Math.round((bmp.height - 1) * fy), 1, 1).data].slice(0, 3);
    let white = 0; const row = g.getImageData(0, Math.round(bmp.height * 0.5), bmp.width, 1).data;
    for (let i = 0; i < row.length; i += 4) if (row[i] > 235 && row[i + 1] > 235 && row[i + 2] > 235) white++;
    return { corner: at(0.97, 0.03), white };
  }, bytes);
  assert.ok(isMagenta(probe.corner), `export has the new background: ${probe.corner}`);
  assert.ok(probe.white > 20, `export has the white text: ${probe.white} white px on the middle row`);
}
