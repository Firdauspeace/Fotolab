import assert from 'node:assert/strict';
import { exportNow } from './export-helper.mjs';
import { readFileSync } from 'node:fs';

function jpegSize(buf) {
  for (let i = 2; i < buf.length;) {
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return null;
}
const tileAspect = page => page.locator('.tile[data-name="landscape-blue.jpg"] canvas').evaluate(c => c.width / c.height);
const waitTileAspect = (page, a) => page.waitForFunction(a => {
  const c = document.querySelector('.tile[data-name="landscape-blue.jpg"] canvas[data-ready]');
  return c && Math.abs(c.width / c.height - a) < 0.03;
}, a);
const pixel = (page, fx, fy) => page.locator('#ed-canvas').evaluate((c, [fx, fy]) => [...c.getContext('2d').getImageData(Math.round((c.width - 1) * fx), Math.round((c.height - 1) * fy), 1, 1).data].slice(0, 3), [fx, fy]);
const rendered = page => page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');

export default async function ({ page, base, fx, shots }) {
  const magenta = 'data:image/png;base64,' + readFileSync(fx('magenta.png')).toString('base64');
  await page.goto(base);
  await page.setInputFiles('#file-input', [fx('landscape-blue.jpg')]);
  await page.locator('.tile canvas[data-ready]').waitFor();
  assert.ok(Math.abs(await tileAspect(page) - 1.5) < 0.03);

  // crop 1:1
  await page.dblclick('.tile[data-name="landscape-blue.jpg"]');
  await page.click('#tab-compose');
  await page.click('#ed-ratios [data-r="1:1"]');
  await rendered(page);
  const cv = await page.locator('#ed-canvas').evaluate(c => [c.width, c.height]);
  assert.ok(Math.abs(cv[0] / cv[1] - 1.5) < 0.03, 'crop view shows the whole photo');
  await page.click('#ed-done');
  await waitTileAspect(page, 1);
  await page.click('.tile[data-name="landscape-blue.jpg"]');
  const [dl] = await Promise.all([page.waitForEvent('download'), exportNow(page)]);
  assert.deepEqual(jpegSize(readFileSync(await dl.path())), [160, 160]);
  await page.click('.tile[data-name="landscape-blue.jpg"]');

  // expand to 2:3 with AI (mocked)
  let sent = null;
  await page.route('**/api/fill', async route => { sent = route.request().postDataJSON(); await route.fulfill({ json: { image: magenta } }); });
  await page.dblclick('.tile[data-name="landscape-blue.jpg"]');
  await page.click('#tab-compose');
  assert.equal(await page.locator('#ed-ratios [data-r="1:1"]').getAttribute('class'), 'on');
  await page.click('#ed-mode-expand');
  await page.click('#ed-ratios [data-r="2:3"]');
  await rendered(page);
  const ev = await page.locator('#ed-canvas').evaluate(c => c.width / c.height);
  assert.ok(Math.abs(ev - 2 / 3) < 0.03, `expand view is 2:3, got ${ev}`);
  await page.fill('#ed-expand-prompt', 'langit biru');
  await page.click('#ed-expand-gen');
  await page.locator('#ed-expand-accept').waitFor({ state: 'visible' });
  assert.match(sent.prompt, /langit biru/);
  const check = await page.evaluate(async ({ image, mask }) => {
    const load = async u => createImageBitmap(await (await fetch(u)).blob());
    const im = await load(image), mk = await load(mask);
    const c = new OffscreenCanvas(mk.width, mk.height), g = c.getContext('2d'); g.drawImage(mk, 0, 0);
    const at = (fx, fy) => g.getImageData(Math.round((mk.width - 1) * fx), Math.round((mk.height - 1) * fy), 1, 1).data[0];
    return { ia: im.width / im.height, same: im.width === mk.width && im.height === mk.height, top: at(0.5, 0.05), mid: at(0.5, 0.5), bottom: at(0.5, 0.95) };
  }, sent);
  assert.ok(Math.abs(check.ia - 2 / 3) < 0.03 && check.same, JSON.stringify(check));
  assert.deepEqual([check.top, check.mid, check.bottom], [255, 0, 255]);
  await page.click('#ed-expand-accept');
  await page.click('#tab-color');
  await rendered(page);
  const top = await pixel(page, 0.5, 0.05), mid = await pixel(page, 0.5, 0.5);
  assert.ok(top[0] > 200 && top[1] < 80 && top[2] > 200, `top is AI (magenta): ${top}`);
  assert.ok(mid[2] > mid[0] + 40, `centre is the original (blue): ${mid}`);
  await page.screenshot({ path: `${shots}compose.png` });
  await page.click('#ed-done');
  await waitTileAspect(page, 2 / 3);

  // reload keeps it; export is 240 x 360
  await page.reload();
  await waitTileAspect(page, 2 / 3);
  await page.click('.tile[data-name="landscape-blue.jpg"]');
  const [dl2] = await Promise.all([page.waitForEvent('download'), exportNow(page)]);
  assert.deepEqual(jpegSize(readFileSync(await dl2.path())), [240, 360]);
  await page.click('.tile[data-name="landscape-blue.jpg"]');

  // album sees the portrait framing: a portrait opener gets the portrait slot
  await page.click('#nav-album');
  await page.click('#album-build');
  await page.waitForFunction(() => document.querySelector('#album-canvas')?.dataset.drawn === '1', null, { timeout: 60_000 });
  assert.equal(await page.locator('#album-stage .page-L').getAttribute('data-tpl'), '1p');
  await page.click('#nav-photos');

  // remove the composition
  await page.dblclick('.tile[data-name="landscape-blue.jpg"]');
  await page.click('#tab-compose');
  await page.click('#ed-compose-reset');
  await page.click('#ed-done');
  await waitTileAspect(page, 1.5);

  // straighten: a diagonal-free test photo with a hard edge; rotation changes pixels, corners stay filled, size kept
  await page.setInputFiles('#file-input', [fx('face.jpg')]);
  await page.locator('.tile[data-name="face.jpg"] canvas[data-ready]').waitFor();
  await page.dblclick('.tile[data-name="face.jpg"]');
  await page.click('#tab-compose');
  await rendered(page);
  const hash = () => page.locator('#ed-canvas').evaluate(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) >>> 0; return h; });
  const before = await hash(), size0 = await page.locator('#ed-canvas').evaluate(c => [c.width, c.height]);
  await page.locator('#ed-rotate').fill('6');
  await page.waitForFunction(() => document.querySelector('#ed-rotate-out').textContent === '6°');
  await page.waitForTimeout(300); await rendered(page);
  assert.notEqual(await hash(), before, 'rotation changed the picture');
  assert.deepEqual(await page.locator('#ed-canvas').evaluate(c => [c.width, c.height]), size0, 'size kept');
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const a = await page.locator('#ed-canvas').evaluate((c, [x, y]) => c.getContext('2d').getImageData(Math.round((c.width - 1) * x), Math.round((c.height - 1) * y), 1, 1).data[3], [x, y]);
    assert.equal(a, 255, `corner ${x},${y} filled`);
  }
  await page.click('#ed-done');
  await page.reload();
  await page.locator('.tile[data-name="face.jpg"] canvas[data-ready]').waitFor();
  await page.dblclick('.tile[data-name="face.jpg"]');
  await page.click('#tab-compose');
  assert.equal(await page.locator('#ed-rotate').inputValue(), '6', 'kept after reload');
  await page.click('#ed-compose-reset');
  assert.equal(await page.locator('#ed-rotate').inputValue(), '0');
  await page.click('#ed-done');
}
