import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES, HERO, templatesFor, pickTemplate, buildAlbum, tplById, nextTemplate } from '../public/js/core/album/layout.js';

const P = 2 / 3, L = 3 / 2;
const moment = (prefix, aspects) => aspects.map((a, i) => ({ id: `${prefix}${i}`, aspect: a, score: i === 1 ? 10 : 1 }));
const pages = album => album.spreads.flatMap(s => s.pages);

test('every template slot is inside the page and slots do not overlap', () => {
  for (const t of [...TEMPLATES, HERO]) {
    assert.equal(t.slots.length, t.n, t.id);
    for (const s of t.slots) assert.ok(s.x >= 0 && s.y >= 0 && s.x + s.w <= 1 + 1e-9 && s.y + s.h <= 1 + 1e-9, t.id);
    for (let i = 0; i < t.slots.length; i++) for (let j = i + 1; j < t.slots.length; j++) {
      const a = t.slots[i], b = t.slots[j];
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      assert.ok(ox <= 1e-9 || oy <= 1e-9, `${t.id} slots ${i},${j} overlap`);
    }
  }
  for (const n of [1, 2, 3, 4]) assert.ok(templatesFor(n).length >= 1);
});

test('two portraits sit side by side, two landscapes on a tall page stack', () => {
  assert.equal(pickTemplate([P, P], 1.5).id, '2v');
  assert.equal(pickTemplate([L, L], 0.7).id, '2h');
});

test('every photo appears once, in order, and each moment opens with its best photo as a hero', () => {
  const m1 = moment('a', [P, L, P, L, P, P, L]), m2 = moment('b', [L, L, L, P]);
  const album = buildAlbum([m1, m2], 1.5);
  const ps = pages(album).filter(p => p.tpl !== 'blank');
  const ids = ps.flatMap(p => p.photos);
  assert.equal(new Set(ids).size, 11);
  assert.equal(ids.length, 11);
  assert.equal(ps[0].tpl, 'hero'); assert.deepEqual(ps[0].photos, ['a1']);
  const rest = ids.filter(id => id !== 'a1' && id !== 'b1');
  assert.deepEqual(rest, ['a0', 'a2', 'a3', 'a4', 'a5', 'a6', 'b0', 'b2', 'b3']);
  const heroB = ps.findIndex(p => p.photos.includes('b1'));
  assert.equal(ps[heroB].tpl, 'hero');
  for (const p of ps) if (p.tpl !== 'hero') assert.ok(p.photos.length >= 2 || ps.length <= 2, `page with ${p.photos.length}`);
  for (const s of album.spreads) assert.equal(s.pages.length, 2);
  for (const p of ps) assert.equal(tplById(p.tpl).n, p.photos.length);
});

test('tiny albums are valid', () => {
  assert.deepEqual(buildAlbum([moment('a', [L])], 1.5).spreads, [{ pages: [{ tpl: 'hero', photos: ['a0'] }, { tpl: 'blank', photos: [] }] }]);
  for (const n of [2, 3]) {
    const album = buildAlbum([moment('a', Array(n).fill(P))], 1.5);
    assert.equal(pages(album).flatMap(p => p.photos).length, n);
  }
  assert.deepEqual(buildAlbum([], 1.5).spreads, []);
});

test('page aspect only changes template choice, not order or grouping', () => {
  const ms = [moment('a', [P, L, P, L, P, P, L, L, P])];
  const a = pages(buildAlbum(ms, 1.5)), b = pages(buildAlbum(ms, 0.8));
  assert.deepEqual(a.map(p => p.photos), b.map(p => p.photos));
});

test('nextTemplate cycles through templates with the same photo count', () => {
  const page = { tpl: '2v', photos: ['a', 'b'] };
  const seen = new Set([page.tpl]);
  let tpl = page.tpl;
  for (let i = 0; i < 5; i++) { tpl = nextTemplate({ ...page, tpl }, [P, P], 1.5); seen.add(tpl); }
  assert.deepEqual([...seen].sort(), templatesFor(2).map(t => t.id).sort());
  assert.equal(nextTemplate({ tpl: 'hero', photos: ['a'] }, [P], 1.5), 'hero');
});

test('a lone portrait photo gets a portrait slot, a lone landscape the full page', () => {
  assert.equal(pickTemplate([2 / 3], 1.536).id, '1p');
  assert.equal(pickTemplate([1.5], 1.536).id, '1');
});

test('a portrait opener is shown whole on a portrait slot, not cropped to a full-bleed page', () => {
  const a = buildAlbum([[{ id: 'p', aspect: 2 / 3, score: 1 }, { id: 'l', aspect: 1.5, score: 0.5 }]], 1.536);
  assert.deepEqual(a.spreads[0].pages[0], { tpl: '1p', photos: ['p'] });
  const b = buildAlbum([[{ id: 'l', aspect: 1.5, score: 1 }]], 1.536);
  assert.equal(b.spreads[0].pages[0].tpl, 'hero');
});
