import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoDpi, dpiLevel, safeAreas, sheetIssues } from '../public/js/core/print/check.js';
import { spreadPx, coverPx, sizeById } from '../public/js/core/album/geometry.js';

const sp = spreadPx(sizeById('10x15'));

test('effective DPI: pixels shown / inches on paper', () => {
  // a 6000 px wide photo, whole width shown on a 10 inch wide slot -> 600 DPI
  assert.equal(photoDpi(6000, 4000, { w: 1, h: 1 }, { w: 3000, h: 2000 }, 300), 600);
  // a 1500 px phone picture cropped to half its width on a 10 inch slot -> 75 DPI
  assert.equal(photoDpi(1500, 1000, { w: 0.5, h: 0.75 }, { w: 3000, h: 2250 }, 300), 75);
  assert.deepEqual([dpiLevel(120), dpiLevel(180), dpiLevel(250)], ['kabur', 'rendah', null]);
});

test('safe areas: inside the trim, spine kept clear on spreads only', () => {
  const s = safeAreas(sp);
  assert.equal(s.safe.x, sp.bleed + 75);
  assert.equal(Math.round(s.spine.x + s.spine.w / 2), Math.round(sp.bleed + sp.trimW / 2));
  assert.equal(safeAreas(coverPx(sizeById('10x15'))).spine, null);
});

test('sheetIssues: small photo, face in the spine or at the edge, text outside the safe area', () => {
  const mid = sp.bleed + sp.trimW / 2;
  const issues = sheetIssues(sp, [
    { name: 'a.jpg', dpi: 120, faces: [{ x: 1000, y: 1000, w: 300, h: 300 }] },
    { name: 'b.jpg', dpi: 400, faces: [{ x: mid - 100, y: 1000, w: 200, h: 200 }] },
    { name: 'c.jpg', dpi: 400, faces: [{ x: 10, y: 1000, w: 200, h: 200 }] },
  ], [{ text: 'Aisyah & Hakim', rect: { x: 40, y: 1500, w: 500, h: 100 } }, { text: 'ok', rect: { x: 1000, y: 1500, w: 300, h: 100 } }]);
  assert.deepEqual(issues.map(i => `${i.kind}:${i.name}`), ['kabur:a.jpg', 'lipatan:b.jpg', 'muka:c.jpg', 'teks:“Aisyah & Hakim”']);
});
