import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collageDesign, assignSlots, templateDesign, templateOf, chunkByTemplates, designFromSlots, designPhotos, photoSlots } from '../public/js/core/album/design.js';

const P = (id, aspect, score = 1) => ({ id, aspect, score, faces: [] });

test('collage design keeps every photo as a bordered, shadowed layer', () => {
  const d = collageDesign([P('a', 1.5, 3), P('b', 0.67, 2), P('c', 1.5, 1)], 3, 4);
  assert.equal(d.style, 'collage');
  assert.deepEqual(designPhotos(d).sort(), ['a', 'b', 'c']);
  for (const it of d.items) { assert.ok(it.border > 0); assert.equal(it.shadow, true); assert.ok(it.uid); }
  assert.deepEqual(collageDesign([P('a', 1.5, 3), P('b', 0.67, 2), P('c', 1.5, 1)], 3, 4).items.map(i => [i.x, i.y]), d.items.map(i => [i.x, i.y]));
});

test('assignSlots: biggest slot gets a top photo, shapes match', () => {
  const A = 3;
  const slots = [
    { x: 0.05, y: 0.1, w: 0.4, h: 0.8, kind: 'photo' },   // big landscape (0.4*3/0.8 = 1.5)
    { x: 0.55, y: 0.1, w: 0.12, h: 0.8, kind: 'photo' },  // tall (0.45)
    { x: 0.7, y: 0.4, w: 0.2, h: 0.05, kind: 'text' },
  ];
  const r = assignSlots(slots, [P('tall', 0.66, 2), P('wide', 1.5, 3), P('x', 1.5, 0.1)], A);
  assert.deepEqual(r.ids, ['wide', 'tall', null]);
  assert.deepEqual(r.extra, ['x']);
});

test('templateDesign: text slot becomes text, extra photos hidden, empty slots stay empty', () => {
  const tpl = { aspect: 3, slots: [{ x: 0, y: 0, w: 0.5, h: 1, kind: 'photo', shape: 'oval' }, { x: 0.6, y: 0.1, w: 0.3, h: 0.08, kind: 'text' }, { x: 0.6, y: 0.3, w: 0.3, h: 0.6, kind: 'photo' }] };
  const one = templateDesign(tpl, [P('a', 1.5)], 3);
  assert.equal(one.items[0].shape, 'oval');
  assert.equal(one.items[1].kind, 'text');
  assert.equal(one.items.filter(i => i.kind === 'photo' && !i.photo).length, 1);
  const many = templateDesign(tpl, [P('a', 1.5), P('b', 1), P('c', 1)], 3);
  assert.equal(many.items.filter(i => i.hidden).length, 1);
  assert.equal(designPhotos(many).length, 3);
});

test('templateOf round-trips photo boxes', () => {
  const tpl = { aspect: 3, slots: [{ x: 0.1, y: 0.1, w: 0.3, h: 0.8, kind: 'photo', shape: 'rect' }, { x: 0.6, y: 0.2, w: 0.3, h: 0.6, kind: 'photo', shape: 'oval' }] };
  const t = templateOf(templateDesign(tpl, [P('a', 1), P('b', 1)], 3), 3);
  assert.equal(photoSlots(t), 2);
  assert.ok(Math.abs(t.slots[0].x - 0.1) < 1e-9 && t.slots[1].shape === 'oval');
});

test('chunkByTemplates covers every photo, about 4 a spread', () => {
  const tpls = [{ slots: [{ kind: 'photo' }, { kind: 'photo' }, { kind: 'photo' }] }, { slots: [1, 2, 3, 4, 5].map(() => ({ kind: 'photo' })) }];
  const c = chunkByTemplates(13, tpls);
  assert.equal(c.reduce((a, b) => a + b, 0), 13);
  assert.ok(c.every(x => x <= 5));
  assert.deepEqual(chunkByTemplates(5, []), []);
});

test('designFromSlots maps print px to trim fractions', () => {
  const sp = { bleed: 35, trimW: 9000, trimH: 3000 };
  const d = designFromSlots([{ id: 'a', rect: { x: 35, y: 35, w: 4500, h: 3000 }, crop: { x: 0.1, y: 0, w: 0.8, h: 1 } }], [{ text: 'Hi', font: 'serif', color: '#fff', size: 0.07, cx: 35 + 4500, cy: 35 + 1500 }], sp);
  assert.deepEqual([d.items[0].x, d.items[0].y, d.items[0].w, d.items[0].h], [0, 0, 0.5, 1]);
  assert.ok(Math.abs(d.items[0].adj.cx - 0.5) < 1e-9);
  assert.deepEqual([d.items[1].x, d.items[1].y], [0.5, 0.5]);
});
