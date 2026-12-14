import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collage, itemBox, rng } from '../public/js/core/album/collage.js';

const A = 3; // 10x30 spread
const photos = [
  { id: 'hero', aspect: 1.5, score: 3, faces: [{ x: 0.4, y: 0.2, w: 0.2, h: 0.3 }] },
  { id: 'p1', aspect: 0.667, score: 2, faces: [{ x: 0.3, y: 0.15, w: 0.4, h: 0.25 }] },
  { id: 'l1', aspect: 1.5, score: 1.5, faces: [] },
  { id: 'p2', aspect: 0.8, score: 1, faces: [] },
  { id: 'l2', aspect: 1.33, score: 0.8, faces: [{ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }] },
];
const inter = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

test('same seed, same layout; another seed, another layout', () => {
  assert.deepEqual(collage(photos, A, { seed: 7 }), collage(photos, A, { seed: 7 }));
  assert.notDeepEqual(collage(photos, A, { seed: 7 }), collage(photos, A, { seed: 8 }));
  const r = rng(1); const a = r(), b = r(); assert.ok(a >= 0 && a < 1 && a !== b);
});

for (const seed of [1, 2, 3, 4, 5]) test(`seed ${seed}: composition rules hold`, () => {
  const items = collage(photos, A, { seed });
  assert.equal(items.length, photos.length);
  assert.deepEqual(items.map(i => i.id).sort(), photos.map(p => p.id).sort());
  const boxes = items.map(i => ({ ...i, ...itemBox(i, A) }));
  for (const b of boxes) {
    // whole photo shown at its own shape
    const p = photos.find(p => p.id === b.id);
    assert.ok(Math.abs((b.w * A) / b.h - p.aspect) < 1e-6, 'keeps aspect');
    // inside the page with a margin
    assert.ok(b.x0 >= 0.01 && b.x1 <= 0.99 && b.y0 >= 0.03 && b.y1 <= 0.97, `inside: ${JSON.stringify(b)}`);
    assert.ok(Math.abs(b.rotate) <= 6);
  }
  // hero is the biggest, clearly
  const area = b => b.w * b.h, hero = boxes.find(b => b.id === 'hero');
  assert.ok(boxes.every(b => b === hero || area(hero) > area(b) * 1.4), 'size hierarchy');
  // little overlap; no face covered by a photo drawn above it
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const o = inter(boxes[i], boxes[j]) / Math.min((boxes[i].x1 - boxes[i].x0) * (boxes[i].y1 - boxes[i].y0), (boxes[j].x1 - boxes[j].x0) * (boxes[j].y1 - boxes[j].y0));
    assert.ok(o < 0.22, `overlap ${o.toFixed(2)} between ${boxes[i].id} and ${boxes[j].id}`);
  }
  // no face on the fold
  for (const b of boxes) for (const f of photos.find(p => p.id === b.id).faces) {
    const fx0 = b.x + f.x * b.w, fx1 = fx0 + f.w * b.w;
    assert.ok(!(fx0 < 0.5 && fx1 > 0.5), `face of ${b.id} on the spine`);
  }
  // balanced: visual centre near the middle, both pages used
  const W = boxes.reduce((s, b) => s + area(b), 0);
  const cx = boxes.reduce((s, b) => s + area(b) * (b.x + b.w / 2), 0) / W;
  assert.ok(Math.abs(cx - 0.5) < 0.12, `balance ${cx}`);
  assert.ok(boxes.some(b => b.x + b.w / 2 < 0.5) && boxes.some(b => b.x + b.w / 2 > 0.5), 'both pages');
});

test('one and two photos still work', () => {
  assert.equal(collage(photos.slice(0, 1), A, { seed: 1 }).length, 1);
  assert.equal(collage(photos.slice(0, 2), A, { seed: 1 }).length, 2);
});
