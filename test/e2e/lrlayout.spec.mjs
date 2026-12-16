import assert from 'node:assert/strict';

const rendered = page => page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
const settle = async page => { await page.waitForTimeout(450); await rendered(page); };
const set = (page, sel, v) => page.locator(sel).evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); }, v);
const px = (page, fx, fy) => page.locator('#ed-canvas').evaluate((c, [fx, fy]) => [...c.getContext('2d').getImageData(Math.round((c.width - 1) * fx), Math.round((c.height - 1) * fy), 1, 1).data].slice(0, 3), [fx, fy]);
const dev = page => page.evaluate(async () => {
  await new Promise(r => setTimeout(r, 300));
  const db = await new Promise((r, j) => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); q.onerror = j; });
  const all = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result); });
  db.close(); return Object.fromEntries(all.map(p => [p.name, p.recipe]));
});

export default async function ({ page, base, fx, shots }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', [fx('face.jpg'), fx('landscape-blue.jpg')]);
  await page.locator('.tile canvas[data-ready]').nth(1).waitFor();
  await page.locator('.tile[data-name="face.jpg"]').dblclick(); await rendered(page);

  // three columns + filmstrip, histogram drawn, camera line present
  for (const sel of ['.ed-left', '.desk', '.ed-side', '.film-wrap', '#ed-nav', '#ed-histo', '#lp-hist']) assert.ok(await page.locator(sel).isVisible(), sel);
  const lit = await page.locator('#ed-histo').evaluate(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; });
  assert.ok(lit > 500, 'histogram drawn ' + lit);
  assert.match(await page.locator('#film-count').textContent(), /2 gambar/);
  const lb = await page.locator('.ed-left').boundingBox(), sb = await page.locator('.ed-side').boundingBox(), cb = await page.locator('#ed-canvas').boundingBox();
  assert.ok(lb.x < cb.x && cb.x + cb.width <= sb.x + 1, 'left | picture | right');

  // History: each change is a step with a name; clicking the first step goes back
  await set(page, '#dev-exposure', 1); await settle(page);
  await set(page, '#dev-contrast', 30); await settle(page);
  const steps = await page.locator('#lp-hist li').allTextContents();
  assert.equal(steps.length, 3, steps.join('|'));
  assert.match(steps[0], /Contrast \+30/); assert.match(steps[1], /Exposure \+1\.00/); assert.equal(steps[2], 'Asal');
  await page.locator('#lp-hist li', { hasText: 'Asal' }).click(); await settle(page);
  assert.equal(await page.locator('#dev-exposure').inputValue(), '0');
  await page.locator('#lp-hist li', { hasText: 'Contrast' }).click(); await settle(page);
  assert.equal(await page.locator('#dev-contrast').inputValue(), '30');

  // Snapshot: keep this state, change it, go back to the snapshot
  await page.click('#lp-snap-add');
  await page.fill('.ask-dlg .ask-in', 'Versi A'); await page.click('.ask-dlg button[value="ok"]');
  await page.locator('#lp-snaps li', { hasText: 'Versi A' }).waitFor();
  await set(page, '#dev-exposure', -1); await settle(page);
  await page.locator('#lp-snaps li', { hasText: 'Versi A' }).click(); await settle(page);
  assert.equal(await page.locator('#dev-exposure').inputValue(), '1');

  // Treatment: black and white
  await page.click('#dev-treat [data-bw="1"]'); await settle(page);
  const [r, g, b] = await px(page, 0.3, 0.85);
  assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 2, `grey ${r},${g},${b}`);
  await page.click('#dev-treat [data-bw="0"]'); await settle(page);

  // Tone Auto sets the tone sliders; WB Auto and the eyedropper set temp / tint
  await set(page, '#dev-exposure', 0); await set(page, '#dev-contrast', 0); await settle(page);
  await page.click('#dev-auto'); await settle(page);
  const toned = ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks'].map(k => page.locator(`#dev-${k}`).inputValue());
  assert.ok((await Promise.all(toned)).some(v => +v !== 0), 'auto tone changed something');
  await page.selectOption('#dev-wb', 'auto'); await settle(page);
  await page.click('#dev-wb-pick');
  const cv = await page.locator('#ed-canvas').boundingBox();
  await page.mouse.click(cv.x + cv.width * 0.5, cv.y + cv.height * 0.1); await settle(page);
  assert.equal(await page.locator('#dev-wb').inputValue(), 'custom');

  // shot for the owner
  await page.setViewportSize({ width: 1600, height: 1000 });
  await settle(page);
  await page.screenshot({ path: `${shots}lr-editor.png` });

  // Copy, then paste on the other photo; Sebelumnya; Set semula
  await page.click('#lp-copy');
  await page.click('.copy-dlg button[value="ok"]');
  const mine = (await dev(page))['face.jpg'].develop;
  await page.locator('#frames button[title="landscape-blue.jpg"]').click();
  await page.waitForFunction(() => document.querySelector('#ed-title')?.textContent === 'landscape-blue.jpg'); await settle(page);
  await page.click('#lp-paste'); await settle(page);
  let all = await dev(page);
  assert.equal(all['landscape-blue.jpg'].develop.exposure, mine.exposure, 'pasted');
  await page.click('#ed-reset-all'); await settle(page);
  all = await dev(page);
  assert.ok(!all['landscape-blue.jpg'].develop, 'reset all');
  await page.click('#ed-prev'); await settle(page);
  all = await dev(page);
  assert.equal(all['landscape-blue.jpg'].develop?.exposure, mine.exposure, 'previous');
  await page.click('#ed-undo'); await settle(page);
  assert.ok(!(await dev(page))['landscape-blue.jpg'].develop, 'previous undone');
  await masks({ page });
}

export async function masks({ page }) {
  const local = () => page.locator('#ed-local');
  const masksOf = () => page.evaluate(async () => {
    await new Promise(r => setTimeout(r, 300));
    const db = await new Promise((r, j) => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); q.onerror = j; });
    const all = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result); });
    db.close(); return all.find(p => p.name === 'face.jpg').recipe.masks.map(m => m.parts.map(p => ({ type: p.type, label: p.label, png: !!p.png, who: p.who })));
  });
  await page.locator('#frames button[title="face.jpg"]').click();
  await page.waitForFunction(() => document.querySelector('#ed-title')?.textContent === 'face.jpg'); await settle(page);
  await page.click('#tab-mask'); await settle(page);
  // Objek: the found things are listed and outlined; clicking one cuts it out
  await page.selectOption('#mask-type', 'object'); await page.click('#mask-add');
  await page.locator('#part-props .obj-list button').first().waitFor({ timeout: 30000 });
  const names = await page.locator('#part-props .obj-list button').allTextContents();
  assert.ok(names.some(n => /^Orang/.test(n)), names.join(','));
  const b = await local().boundingBox();
  await page.mouse.click(b.x + b.width * 0.5, b.y + b.height * 0.55);
  await page.locator('#mask-parts li .nm', { hasText: '· Orang' }).waitFor({ timeout: 30000 }); await settle(page);
  let m = await masksOf();
  assert.ok(m[0][0].png && /^Orang/.test(m[0][0].label), JSON.stringify(m));
  const red = await local().evaluate(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 60) n++; return n / (d.length / 4); });
  assert.ok(red > 0.15 && red < 0.9, 'person shown ' + red);
  // a click outside every box picks the area of the same colour
  await page.locator('#part-props .obj-list').waitFor();
  // Kotak objek: drag a box round the helmet
  await page.selectOption('#part-type', 'objbox'); await page.click('#panel-mask .mask-ops [data-mode="add"]');
  await page.mouse.move(b.x + b.width * 0.62, b.y + b.height * 0.72); await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.99, b.y + b.height * 0.99, { steps: 6 }); await page.mouse.up();
  await page.locator('#mask-parts li .nm', { hasText: 'Kotak objek ·' }).waitFor({ timeout: 30000 }); await settle(page);
  m = await masksOf();
  assert.equal(m[0][1].type, 'objbox'); assert.ok(m[0][1].png, 'box cut out');
  // Orang: pick one person
  await page.selectOption('#part-type', 'people'); await page.click('#panel-mask .mask-ops [data-mode="add"]'); await settle(page);
  await page.locator('#people-who option').nth(1).waitFor({ state: 'attached', timeout: 30000 });
  await page.selectOption('#people-who', '0'); await settle(page);
  m = await masksOf();
  assert.equal(m[0][2].who, 0);
  await page.setViewportSize({ width: 1600, height: 1000 }); await settle(page);
  await page.click('#mask-parts li >> nth=0'); await settle(page);
  await page.screenshot({ path: new URL('./shots/lr-mask.png', import.meta.url).pathname });
}
