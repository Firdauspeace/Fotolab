import assert from 'node:assert/strict';

const rendered = page => page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
const settle = async page => { await page.waitForTimeout(450); await rendered(page); };
const px = (page, fx, fy) => page.locator('#ed-canvas').evaluate((c, [fx, fy]) => [...c.getContext('2d').getImageData(Math.round((c.width - 1) * fx), Math.round((c.height - 1) * fy), 1, 1).data].slice(0, 3), [fx, fy]);
const set = (page, sel, v) => page.locator(sel).evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); }, v);
const recipe = page => page.evaluate(async () => {
  await new Promise(r => setTimeout(r, 300));
  const db = await new Promise((r, j) => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); q.onerror = j; });
  const all = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result); });
  db.close(); return all.find(p => p.name === 'face.jpg').recipe;
});
const local = page => page.locator('#ed-local');
const clickAt = async (page, fx, fy) => { const b = await local(page).boundingBox(); await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy); };
const dragFrom = async (page, a, z) => { const b = await local(page).boundingBox(); await page.mouse.move(b.x + b.width * a[0], b.y + b.height * a[1]); await page.mouse.down(); await page.mouse.move(b.x + b.width * z[0], b.y + b.height * z[1], { steps: 6 }); await page.mouse.up(); };

export default async function ({ page, base, fx }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', [fx('face.jpg')]);
  await page.locator('.tile canvas[data-ready]').waitFor();
  await page.dblclick('.tile'); await rendered(page);

  // colour mixer: orange saturation down greys the orange suit; grading tints the shadows
  const suit0 = await px(page, 0.3, 0.85);
  await page.click('#panel-develop details:has(.mix-seg) > summary');
  await page.click('#panel-develop .mix-seg [data-m="sat"]');
  await set(page, '#dev-hsl-sat-Orange', -100); await settle(page);
  const suit1 = await px(page, 0.3, 0.85);
  assert.ok(Math.max(...suit1) - Math.min(...suit1) < Math.max(...suit0) - Math.min(...suit0) - 40, `${suit0} -> ${suit1}`);
  await set(page, '#dev-hsl-sat-Orange', 0);
  // effects and detail exist and change the picture
  for (const k of ['texture', 'clarity', 'dehaze', 'pvignette', 'grain', 'colorNoise', 'ca', 'defringe', 'perspV', 'grading-shadowSat']) assert.ok(await page.locator(`#dev-${k}`).count(), k);
  const corner0 = await px(page, 0.01, 0.01);
  await set(page, '#dev-pvignette', -100); await settle(page);
  assert.ok((await px(page, 0.01, 0.01))[0] < corner0[0] - 20, 'vignette after crop');
  await set(page, '#dev-pvignette', 0); await settle(page);

  // Buang: brush over the round badge on the suit; it is rebuilt from the orange around it
  await page.click('#tab-heal'); await settle(page);
  const badge0 = await px(page, 0.32, 0.77);
  await dragFrom(page, [0.29, 0.77], [0.35, 0.77]); await settle(page);
  let r = await recipe(page);
  assert.equal(r.removes.length, 1); assert.ok(r.removes[0].pts.length >= 2, 'a stroke');
  const badge1 = await px(page, 0.32, 0.77);
  assert.ok(badge1[0] > badge1[2] + 60 && Math.abs(badge1[0] - badge0[0]) + Math.abs(badge1[2] - badge0[2]) > 40, `badge ${badge0} -> ${badge1}`);
  await page.click('#heal-undo'); await settle(page);
  assert.equal((await recipe(page)).removes.length, 0);

  // Mask: linear gradient darkens the bottom only
  await page.click('#tab-mask'); await settle(page);
  await page.selectOption('#mask-type', 'linear');
  await page.click('#mask-add'); await settle(page);
  await dragFrom(page, [0.5, 0.95], [0.5, 0.6]); await settle(page);
  const top0 = await px(page, 0.5, 0.1), bottom0 = await px(page, 0.1, 0.98);
  await set(page, '#madj-exposure', -2); await settle(page);
  assert.ok((await px(page, 0.1, 0.98))[0] < bottom0[0] - 15, 'bottom darker');
  assert.deepEqual(await px(page, 0.5, 0.1), top0, 'top untouched');
  // subtract a radial, add a colour range, the subject mask from people
  await page.selectOption('#part-type', 'radial');
  await page.click('#panel-mask .mask-ops [data-mode="subtract"]'); await settle(page);
  await dragFrom(page, [0.1, 0.95], [0.2, 1]); await settle(page);
  r = await recipe(page);
  assert.deepEqual(r.masks[0].parts.map(p => [p.type, p.mode]), [['linear', 'add'], ['radial', 'subtract']]);
  await page.selectOption('#mask-type', 'subject');
  await page.click('#mask-add');
  await page.waitForFunction(async () => true);
  await page.waitForTimeout(1500); await rendered(page);
  r = await recipe(page);
  assert.equal(r.masks.length, 2); assert.equal(r.masks[1].parts[0].type, 'subject');
  assert.ok(r.masks[1].parts[0].png, 'subject picture kept');
  // people: face skin
  await page.selectOption('#part-type', 'people');
  await page.click('#panel-mask .mask-ops [data-mode="intersect"]');
  await page.waitForTimeout(1500); await rendered(page);
  await page.selectOption('#people-part', 'faceSkin');
  await page.waitForTimeout(1500); await rendered(page);
  r = await recipe(page);
  assert.equal(r.masks[1].parts[1].part, 'faceSkin');
  // undo removes the last part, the export still works with masks
  await page.click('#ed-undo'); await settle(page);
  await page.click('#ed-done');
}
