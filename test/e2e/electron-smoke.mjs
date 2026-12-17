// Drives the real Electron app: library import, persistence across restart, editor face detection, export.
import { createRequire } from 'node:module';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const { _electron } = createRequire(import.meta.url)('playwright');
const fx = f => fileURLToPath(new URL(`../fixtures/${f}`, import.meta.url));
const root = fileURLToPath(new URL('../../', import.meta.url));
const userData = mkdtempSync(join(tmpdir(), 'fotolab-ud-'));
const electronPath = process.env.FOTOLAB_EXE || createRequire(import.meta.url)(join(root, 'node_modules/electron'));
const launch = () => _electron.launch({ executablePath: electronPath, args: [...(process.env.FOTOLAB_EXE ? [] : [root]), `--user-data-dir=${userData}`, '--no-sandbox'], cwd: root });

let app = await launch();
let page = await app.firstWindow();
await page.waitForFunction(() => document.querySelector('#file-input')?.onchange, null, { timeout: 30_000 }); // app modules finished loading
const errors = []; page.on('pageerror', e => errors.push(e.message)); 
assert.equal(new URL(page.url()).protocol, 'fotolab:');
await page.setInputFiles('#file-input', [fx('face.jpg'), fx('portrait-orient6.jpg')]);
await page.locator('.tile[data-name="face.jpg"] canvas[data-ready]').waitFor();
// catalog: a JPEG from disk stays in its folder; the catalog keeps a reference and a preview
const linked = await page.evaluate(async () => {
  const db = await new Promise((r, j) => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); q.onerror = j; });
  const all = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result); });
  const f = all.find(x => x.name === 'face.jpg'); return { linked: f.linked, path: f.source?.path, w: f.w };
});
assert.equal(linked.linked, true);
assert.equal(linked.path, fx('face.jpg'));
assert.equal(linked.w, 512);
await page.dblclick('.tile[data-name="face.jpg"]');
await page.locator('#ed-dev-src.ok', { hasText: 'Fail asal dari folder fixtures' }).waitFor({ timeout: 30_000 });
await page.click('#ed-done');
// RAW: the app remembers where the original is and develops from it
assert.equal(await page.evaluate(() => typeof window.fotolabDesktop?.pathFor), 'function', 'preload bridge');
await page.setInputFiles('#file-input', [fx('tiny.dng')]);
await page.locator('.tile[data-name="tiny.dng"] canvas[data-ready]').waitFor({ timeout: 60_000 });
const src = await page.evaluate(async () => {
  const db = await new Promise((r, j) => { const q = indexedDB.open('fotolab'); q.onsuccess = () => r(q.result); q.onerror = j; });
  const all = await new Promise(r => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => r(q.result); });
  return all.find(x => x.name === 'tiny.dng').source;
});
assert.equal(src.path, fx('tiny.dng'));
assert.equal(src.folder, 'fixtures');
await page.dblclick('.tile[data-name="tiny.dng"]');
await page.locator('#ed-dev-src.ok').waitFor({ timeout: 30_000 });
await page.click('#ed-done');
page.once('dialog', d => d.accept());
await page.click('.tile[data-name="tiny.dng"]'); await page.keyboard.press('Delete');
await page.waitForFunction(() => !document.querySelector('.tile[data-name="tiny.dng"]'));
  await page.click('#lib-batch');
await page.setInputFiles('#preset-input', [fx('warm.cube')]);
await page.click('#btn-apply-all');
await page.waitForFunction(() => document.querySelector('#bulk')?.dataset.ready === '1');
await page.click('#bulk-go');
await page.getByText('gambar diubah').first().waitFor();
const saved = await page.evaluate(async () => (await fetch('/api/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ falKey: 'test' }) })).json());
assert.deepEqual(saved, { gemini: false, fal: true }, 'settings POST works inside the app');
await page.dblclick('.tile[data-name="face.jpg"]');
await page.click('#tab-skin');
await page.locator('#ed-faces', { hasText: '1 muka dikesan' }).waitFor({ timeout: 60_000 }).catch(async e => { console.log('FACES:', await page.locator('#ed-faces').textContent(), await page.locator('#ed-title').textContent(), errors); throw e; });
await page.keyboard.press('Escape');
await page.evaluate(() => { window.showDirectoryPicker = undefined; });
const dlDir = mkdtempSync(join(tmpdir(), 'fotolab-dl-'));
await app.evaluate(({ app }, d) => app.setPath('downloads', d), dlDir);
await page.click('#btn-export');
await page.locator('#export[open]').waitFor();
await page.click('#ex-go');
await page.waitForFunction(() => !document.querySelector('#export')?.open || document.querySelector('#ex-all'));
if (await page.locator('#ex-all').count()) await page.click('#ex-all');
await page.getByText('gambar siap export').waitFor();
await page.waitForTimeout(500);
assert.deepEqual(readdirSync(dlDir).sort(), ['face_fotolab.jpg', 'portrait-orient6_fotolab.jpg']);
await page.screenshot({ path: fileURLToPath(new URL('./shots/electron.png', import.meta.url)) });
await app.close();

app = await launch();
page = await app.firstWindow();
await page.waitForFunction(() => document.querySelector('#file-input')?.onchange, null, { timeout: 30_000 }); // app modules finished loading
await page.locator('.tile[data-name="portrait-orient6.jpg"] canvas[data-ready]').waitFor();
assert.equal(await page.locator('.tile').count(), 2, 'library survives restart');
assert.ok((await page.locator('.preset-card .pname').allTextContents()).includes('Warm Test'), 'presets survive restart');
await app.close();
assert.deepEqual(errors, []);
console.log('ok - electron');
