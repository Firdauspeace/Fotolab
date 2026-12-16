import assert from 'node:assert/strict';

export default async function ({ page, base, shots }) {
  await page.route('**/api/check', r => r.fulfill({ json: { ok: true, models: [{ label: 'Nano Banana', model: 'gemini-2.5-flash-image', found: true }, { label: 'Nano Banana Pro', model: 'x-pro', found: false }], suggest: ['gemini-3-pro-image-preview'] } }));
  // update waiting (desktop app): a notice card that stays, a red dot on the blue Tetapan button
  let st = { supported: true, status: 'downloading', version: '0.17.0', available: '0.17.1', percent: 40 }, installed = false;
  await page.route('**/api/update', r => { if (r.request().method() === 'POST' && JSON.parse(r.request().postData() || '{}').install) installed = true; return r.fulfill({ json: st }); });
  await page.goto(base);
  await page.locator('#update-card').waitFor({ timeout: 20000 });
  assert.match(await page.locator('#update-card').textContent(), /versi 0\.17\.1.*40%/s);
  st = { ...st, status: 'ready', percent: 100 };
  await page.locator('#update-card.ready').waitFor({ timeout: 10000 });
  assert.match(await page.locator('#update-card .uc-title').textContent(), /Update kecil sedia: versi 0\.17\.1/);
  assert.ok(await page.locator('#btn-settings.has-update').count(), 'dot on the gear');
  const bg = await page.locator('#btn-settings').evaluate(b => getComputedStyle(b).backgroundImage);
  assert.match(bg, /gradient/, 'blue Tetapan button');
  await page.screenshot({ path: `${shots}update-card.png` });
  await page.click('#update-card .uc-go');
  await page.waitForFunction(() => document.querySelector('#update-card .uc-go')?.disabled);
  assert.ok(installed, 'install asked');
  await page.reload();
  await page.locator('#update-card').waitFor({ timeout: 20000 });
  await page.click('#update-card .uc-later');
  assert.equal(await page.locator('#update-card').count(), 0, 'Nanti hides it');
  // with an update waiting, the gear opens Tentang with the version
  await page.click('#btn-settings');
  await page.locator('#set-about').waitFor();
  assert.match(await page.locator('#set-about').textContent(), /Versi \d+\.\d+\.\d+/);
  await page.screenshot({ path: `${shots}settings-about.png` });
  // Semak AI shows found and missing models, with what the key can use
  await page.click('.set-tabs [data-t="check"]');
  await page.click('.check-row[data-p="gemini"] button');
  await page.locator('.check-row[data-p="gemini"] .good').first().waitFor();
  const out = await page.locator('.check-row[data-p="gemini"] .check-out').textContent();
  assert.match(out, /Key sah/); assert.match(out, /tiada untuk key ni/); assert.match(out, /gemini-3-pro-image-preview/);
  await page.screenshot({ path: `${shots}settings-check.png` });
  // the gear opens the key tab; Esc closes
  await page.keyboard.press('Escape');
  st = { ...st, status: 'latest', available: null };
  await page.unroute('**/api/update'); await page.reload();
  await page.click('#btn-settings');
  await page.locator('#set-keys').waitFor();
  assert.equal(await page.locator('#set-about').isVisible(), false);
}
