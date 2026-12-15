import assert from 'node:assert/strict';

export default async function ({ page, base, shots }) {
  await page.route('**/api/check', r => r.fulfill({ json: { ok: true, models: [{ label: 'Nano Banana', model: 'gemini-2.5-flash-image', found: true }, { label: 'Nano Banana Pro', model: 'x-pro', found: false }], suggest: ['gemini-3-pro-image-preview'] } }));
  await page.goto(base);
  // logo at the top left opens Tentang with the version
  await page.click('#btn-about');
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
  await page.click('#btn-settings');
  await page.locator('#set-keys').waitFor();
  assert.equal(await page.locator('#set-about').isVisible(), false);
}
