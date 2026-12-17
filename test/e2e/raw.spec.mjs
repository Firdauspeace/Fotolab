import assert from 'node:assert/strict';
import { exportNow } from './export-helper.mjs';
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
  const [dl] = await Promise.all([page.waitForEvent('download'), exportNow(page)]);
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

  // the original on disk is re-read for export (desktop app keeps its path); Develop exposure brightens it
  const meanOf = async file => page.evaluate(async b64 => {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/jpeg' }));
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data; let s = 0;
    for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
    return s / (d.length / 4) / 3;
  }, readFileSync(file).toString('base64'));
  const base0 = await meanOf(await dl.path());
  await page.evaluate(async ([path]) => {
    const db = await new Promise((r, j) => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); q.onerror = j; });
    const all = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result); });
    const rec = all[0]; rec.source = { path, folder: 'fixtures' }; rec.recipe = { ...rec.recipe, develop: { exposure: 1 } };
    await new Promise(r => { const t = db.transaction('photos', 'readwrite'); t.objectStore('photos').put(rec); t.oncomplete = r; });
  }, [fx('tiny.dng')]);
  let reads = 0;
  await page.route('**/api/file?**', r => { reads++; r.continue(); });
  const [dl2] = await Promise.all([page.waitForEvent('download'), exportNow(page)]);
  assert.equal(reads, 1, 'RAW original read from disk');
  assert.deepEqual(jpegSize(readFileSync(await dl2.path())), [160, 96]);
  const bright = await meanOf(await dl2.path());
  assert.ok(bright > base0 + 10, `exposure +1 brightens: ${base0} -> ${bright}`);
  // original gone (drive unplugged): export still works from the stored copy, still brighter
  await page.unroute('**/api/file?**');
  await page.route('**/api/file?**', r => r.fulfill({ status: 404, body: '{}' }));
  const [dl3] = await Promise.all([page.waitForEvent('download'), exportNow(page)]);
  const fallback = await meanOf(await dl3.path());
  assert.ok(fallback > base0 + 8, `fallback also developed: ${fallback}`);
  await page.unroute('**/api/file?**');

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
  }, b64);
  await page.locator('#prog-pause').waitFor({ state: 'visible' }); // import has started (it first saves its folders)
  await page.click('#prog-pause');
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
