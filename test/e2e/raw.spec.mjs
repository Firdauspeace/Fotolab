import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const tilePx = (page, name, fx, fy) => page.locator(`.tile[data-name="${name}"] canvas`).evaluate((c, [fx, fy]) => [...c.getContext('2d').getImageData(Math.round((c.width - 1) * fx), Math.round((c.height - 1) * fy), 1, 1).data].slice(0, 3), [fx, fy]);
function jpegSize(buf) {
  for (let i = 2; i < buf.length;) {
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return null;
}

export default async function ({ page, base, fx }) {
  await page.goto(base);
  // a RAW+JPEG pair (same name) keeps only the RAW
  await page.setInputFiles('#file-input', [{ name: 'tiny.dng', mimeType: 'image/x-adobe-dng', buffer: readFileSync(fx('tiny.dng')) }, { name: 'tiny.JPG', mimeType: 'image/jpeg', buffer: readFileSync(fx('landscape-blue.jpg')) }]);
  await page.locator('.tile[data-name="tiny.dng"] canvas[data-ready]').waitFor({ timeout: 60_000 });
  await page.getByText('JPEG kamera dilangkau').first().waitFor();
  assert.equal(await page.locator('.tile').count(), 1);
  const left = await tilePx(page, 'tiny.dng', 0.2, 0.5), right = await tilePx(page, 'tiny.dng', 0.8, 0.5);
  assert.ok(left[0] > left[2] + 60, `left half is red: ${left}`);
  assert.ok(right[2] > right[0] + 60, `right half is blue: ${right}`);

  // the developed photo edits and exports like a JPEG, at full size
  await page.click('.tile[data-name="tiny.dng"]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-export')]);
  assert.equal(dl.suggestedFilename(), 'tiny_fotolab.jpg');
  assert.deepEqual(jpegSize(readFileSync(await dl.path())), [160, 96]);

  // capture time from the RAW is used (album order / bursts)
  const time = await page.evaluate(async () => {
    const db = await new Promise((r, j) => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); q.onerror = j; });
    const all = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result); });
    return { time: all[0].time, raw: all[0].raw };
  });
  assert.equal(time.raw, true);
  assert.equal(new Date(time.time).getUTCFullYear(), 2026);

  // camera info is read from the RAW
  const info = await page.evaluate(async () => {
    const db = await new Promise((r, j) => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); q.onerror = j; });
    const all = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result); });
    return all[0].meta;
  });
  assert.equal(info.make, 'FotoLab');
  assert.equal(info.model, 'Test Cam');

  // Pause, then Batal: photos already being read finish, nothing after the cancel is added
  const b64 = readFileSync(fx('tiny.dng')).toString('base64');
  const before = await page.locator('.tile').count();
  await page.evaluate(b64 => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), dt = new DataTransfer();
    for (let i = 1; i <= 8; i++) dt.items.add(new File([bytes], `batch${i}.dng`, { type: 'image/x-adobe-dng' }));
    const input = document.querySelector('#file-input');
    input.files = dt.files;
    input.dispatchEvent(new Event('change'));
    document.querySelector('#prog-pause').click();
  }, b64);
  assert.equal(await page.locator('#prog-pause').textContent(), 'Sambung');
  await page.waitForTimeout(1500);
  const paused = await page.locator('.tile').count();
  assert.ok(paused - before <= 3, `only the files already started finish while paused (${paused - before})`);
  await page.click('#prog-cancel');
  await page.getByText('Import dibatalkan').first().waitFor();
  await page.waitForTimeout(800);
  assert.equal(await page.locator('.tile').count(), paused);
  assert.ok(await page.locator('#progress').isHidden());
}
