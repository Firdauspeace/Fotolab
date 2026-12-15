// Open the Export screen, press "Semak & export", and accept "Export semua" if the check shows flagged photos.
export async function exportNow(page) {
  await page.click('#btn-export');
  await page.locator('#export[open]').waitFor();
  await page.click('#ex-go');
  await page.waitForFunction(() => !document.querySelector('#export')?.open || document.querySelector('#ex-all'));
  if (await page.locator('#ex-all').count()) await page.click('#ex-all');
}
