import assert from 'node:assert/strict';

const rendered = page => page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
const settle = async page => { await page.waitForTimeout(450); await rendered(page); };
const title = (page, t) => page.waitForFunction(t => document.querySelector('#ed-title')?.textContent === t, t);
const all = page => page.evaluate(async () => {
  await new Promise(r => setTimeout(r, 300));
  const db = await new Promise((r, j) => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); q.onerror = j; });
  const a = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result); });
  db.close(); return Object.fromEntries(a.map(p => [p.name, p]));
});
const box = page => page.locator('#ed-local').boundingBox();
const drag = async (page, a, z, steps = 8) => { const b = await box(page); await page.mouse.move(b.x + b.width * a[0], b.y + b.height * a[1]); await page.mouse.down(); await page.mouse.move(b.x + b.width * z[0], b.y + b.height * z[1], { steps }); await page.mouse.up(); };

export default async function ({ page, base, fx, shots }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', [fx('face.jpg'), fx('dust.jpg'), fx('landscape-blue.jpg')]);
  await page.locator('.tile canvas[data-ready]').nth(2).waitFor();
  await page.locator('.tile[data-name="dust.jpg"]').dblclick(); await title(page, 'dust.jpg'); await rendered(page);

  // key bar under the picture; arrows change photo; Z zooms; tab keys; P / stars
  assert.match(await page.locator('#ed-shortcuts').textContent(), /Zoom.*Develop.*Mask/s);
  const order = await page.evaluate(() => [...document.querySelectorAll('#frames button')].map(b => b.title));
  const i = order.indexOf('dust.jpg');
  const [go, back] = i > 0 ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft'];
  await page.keyboard.press(go); await title(page, order[i + (i > 0 ? -1 : 1)]); await settle(page);
  await page.keyboard.press(back); await title(page, 'dust.jpg'); await settle(page);
  const w0 = (await page.locator('#ed-canvas').boundingBox()).width;
  await page.keyboard.press('z'); await page.waitForTimeout(200);
  assert.ok(Math.abs((await page.locator('#ed-canvas').boundingBox()).width - w0) > 20, 'Z changes the zoom (100% of the real size)');
  await page.keyboard.press('z');
  await page.keyboard.press('m'); assert.equal(await page.locator('#panel-mask').isVisible(), true);
  await page.keyboard.press('d'); assert.equal(await page.locator('#panel-develop').isVisible(), true);
  await page.keyboard.press('3'); await page.keyboard.press('p');
  let a = await all(page);
  assert.equal(a['dust.jpg'].rating, 3); assert.equal(a['dust.jpg'].pick, 'keep');

  // Buang auto: the dust dots on the wall are found, the purple box is not
  await page.keyboard.press('q'); await settle(page);
  await page.click('#heal-auto');
  await page.locator('#heal-count', { hasText: 'auto' }).waitFor({ timeout: 20000 }); await settle(page);
  a = await all(page);
  const spots = a['dust.jpg'].recipe.removes;
  assert.ok(spots.length >= 4 && spots.length <= 9, 'spots ' + spots.length);
  assert.ok(!spots.some(s => s.pts[0][0] > 0.66 && s.pts[0][0] < 0.77 && s.pts[0][1] > 0.63 && s.pts[0][1] < 0.94), 'object left alone');
  const dot = await page.locator('#ed-canvas').evaluate(c => [...c.getContext('2d').getImageData(Math.round(c.width * 150 / 900), Math.round(c.height * 120 / 600), 1, 1).data]);
  assert.ok(dot[0] > 140, 'dust gone ' + dot);
  // brush size keys
  await page.keyboard.press(']'); assert.equal(await page.locator('#heal-size').inputValue(), '5');
  await page.setViewportSize({ width: 1600, height: 1000 }); await settle(page);
  await page.screenshot({ path: `${shots}buang-auto.png` });

  // Mask on a photo with no people: Subjek finds the main thing; Berus + / − paint into the mask; Sapu objek
  await page.keyboard.press('m'); await settle(page);
  await page.selectOption('#mask-type', 'subject'); await page.click('#mask-add');
  await page.locator('#mask-parts li .nm', { hasText: 'Subjek' }).waitFor();
  await page.waitForFunction(() => !document.querySelector('#part-status')?.textContent, null, { timeout: 60000 }); await settle(page);
  await page.click('#mb-add');
  await drag(page, [0.1, 0.2], [0.3, 0.2]);
  await page.locator('#mask-parts li .nm', { hasText: 'Berus' }).waitFor(); await settle(page);
  await page.click('#mb-sub');
  await drag(page, [0.12, 0.2], [0.2, 0.2]);
  await page.locator('#mask-parts li .mode.subtract').waitFor(); await settle(page);
  a = await all(page);
  const parts = a['dust.jpg'].recipe.masks[0].parts.map(p => `${p.type}:${p.mode || 'add'}:${!!p.png}`);
  assert.deepEqual(parts.slice(1), ['brush:add:true', 'brush:subtract:true'], parts.join(' '));
  assert.ok(await page.locator('#brush-cursor').count(), 'brush circle');
  await page.click('#mb-off');
  await page.selectOption('#part-type', 'objscribble'); await page.click('#panel-mask .mask-ops [data-mode="add"]');
  await drag(page, [0.68, 0.7], [0.74, 0.85], 10);
  await page.locator('#mask-parts li .nm', { hasText: 'Objek disapu' }).waitFor({ timeout: 60000 }); await settle(page);
  a = await all(page);
  assert.ok(a['dust.jpg'].recipe.masks[0].parts.at(-1).png, 'scribble cut out');
  await page.screenshot({ path: `${shots}mask-brush.png` });
  await latar({ page, shots });
}

export async function latar({ page, shots }) {
  // Latar: Klik subjek keeps the clicked thing (the purple box), the wall goes
  await page.click('#ed-bg'); await page.waitForTimeout(500);
  await page.click('#ly-mode [data-m="pick"]');
  const b = await page.locator('#ed-canvas').boundingBox();
  await page.mouse.click(b.x + b.width * 0.716, b.y + b.height * 0.78);
  await page.waitForFunction(async () => {
    const db = await new Promise(r => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); });
    const a = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result); });
    db.close(); return a.find(p => p.name === 'dust.jpg').recipe.layers?.find(l => l.kind === 'base')?.mask;
  }, null, { timeout: 60000, polling: 500 });
  await page.waitForTimeout(800);
  const px = (fx, fy) => page.locator('#ed-canvas').evaluate((c, [fx, fy]) => [...c.getContext('2d').getImageData(Math.round(c.width * fx), Math.round(c.height * fy), 1, 1).data], [fx, fy]);
  const wall = await px(0.2, 0.3), box = await px(0.716, 0.78);
  assert.ok(box[3] > 200 && box[2] > box[1] + 30, 'box kept ' + box);
  assert.ok(wall[3] < 60 || Math.abs(wall[0] - 180) > 40, 'wall removed ' + wall);
  await page.screenshot({ path: `${shots}latar-klik.png` });
}
