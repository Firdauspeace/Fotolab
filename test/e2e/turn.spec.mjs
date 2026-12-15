import assert from 'node:assert/strict';
import { exportNow } from './export-helper.mjs';
import { readFileSync } from 'node:fs';

const rendered = page => page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
const settle = async page => { await page.waitForTimeout(400); await rendered(page); };
const size = page => page.locator('#ed-canvas').evaluate(c => [c.width, c.height]);
const px = (page, fx, fy) => page.locator('#ed-canvas').evaluate((c, [fx, fy]) => [...c.getContext('2d').getImageData(Math.round((c.width - 1) * fx), Math.round((c.height - 1) * fy), 1, 1).data].slice(0, 3), [fx, fy]);
const slide = (page, k, v) => page.locator(`#dev-${k}`).evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); }, v);
const jpegSize = buf => { for (let i = 2; i < buf.length;) { const m = buf[i + 1], len = buf.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)]; i += 2 + len; } return null; };

export default async function ({ page, base, fx }) {
  await page.goto(base);
  await page.setInputFiles('#file-input', [fx('landscape-blue.jpg'), fx('face.jpg')]);
  await page.waitForFunction(() => document.querySelectorAll('.tile canvas[data-ready]').length === 2);
  await page.dblclick('.tile[data-name="landscape-blue.jpg"]'); await rendered(page);
  const [w0, h0] = await size(page);
  assert.ok(w0 > h0, 'landscape to start');
  // Putar kanan: portrait; library tile and export follow
  await page.click('#tab-compose');
  await page.click('#ed-turn-right'); await settle(page);
  const [w1, h1] = await size(page);
  assert.equal(w1, h0); assert.equal(h1, w0);
  assert.match(await page.locator('#dimensions').textContent(), /160 × 240/);
  // undo turns it back, redo turns again
  await page.click('#ed-undo'); await settle(page);
  assert.deepEqual(await size(page), [w0, h0]);
  await page.click('#ed-redo'); await settle(page);
  assert.deepEqual(await size(page), [h0, w0]);
  await page.click('#ed-done');
  await page.waitForFunction(() => { const c = document.querySelector('.tile[data-name="landscape-blue.jpg"] canvas[data-ready]'); return c && c.height > c.width; });
  await page.click('.tile[data-name="landscape-blue.jpg"]');
  const [dl] = await Promise.all([page.waitForEvent('download'), exportNow(page)]);
  assert.deepEqual(jpegSize(readFileSync(await dl.path())), [160, 240]);
  await page.click('.tile[data-name="landscape-blue.jpg"]');

  // Lensa: corner shading and distortion on the face photo
  await page.dblclick('.tile[data-name="face.jpg"]'); await rendered(page);
  const corner0 = await px(page, 0.02, 0.02), centre0 = await px(page, 0.5, 0.5);
  await slide(page, 'vignette', 100); await settle(page);
  const corner1 = await px(page, 0.02, 0.02), centre1 = await px(page, 0.5, 0.5);
  assert.ok(corner1[0] > corner0[0] + 10, `corner lighter: ${corner0} -> ${corner1}`);
  assert.ok(Math.abs(centre1[0] - centre0[0]) <= 2, 'centre unchanged');
  await slide(page, 'vignette', 0); await slide(page, 'distortion', 100); await settle(page);
  const edge = await px(page, 0.02, 0.5);
  assert.notDeepEqual(edge, await (async () => { await slide(page, 'distortion', 0); await settle(page); return px(page, 0.02, 0.5); })());
  await page.click('#ed-done');
}
