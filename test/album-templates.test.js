import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATE_LIBRARY, LAYOUTS, filterTemplates, templateOrient } from '../public/js/core/album/templates.js';
import { STYLES, themeOf, ornaments } from '../public/js/core/album/themes.js';

test('100 templates over the six styles', () => {
  assert.equal(TEMPLATE_LIBRARY.length, 100);
  assert.deepEqual(STYLES.map(s => s.id), ['minimalis', 'klasik', 'moden', 'romantik', 'melayu', 'mewah']);
  for (const s of STYLES) assert.ok(TEMPLATE_LIBRARY.filter(t => t.style === s.id).length >= 14, s.id);
  assert.equal(new Set(TEMPLATE_LIBRARY.map(t => t.id)).size, 100, 'ids unique');
});

test('every slot sits inside the spread; photo slots do not overlap (except rotated polaroids)', () => {
  for (const t of TEMPLATE_LIBRARY) {
    assert.ok(t.n >= 1 && t.n <= 8, t.id);
    for (const s of t.slots) {
      assert.ok(s.x >= -1e-9 && s.y >= -1e-9 && s.x + s.w <= 1 + 1e-9 && s.y + s.h <= 1 + 1e-9 && s.w > 0.01 && s.h > 0.01, `${t.id} ${JSON.stringify(s)}`);
    }
    const ph = t.slots.filter(s => s.kind === 'photo' && !s.rotate);
    for (let i = 0; i < ph.length; i++) for (let j = i + 1; j < ph.length; j++) {
      const a = ph[i], b = ph[j];
      const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      assert.ok(ix <= 1e-6 || iy <= 1e-6, `${t.id}: slots ${i} and ${j} overlap`);
    }
    for (const s of t.slots.filter(s => s.kind === 'text')) assert.ok(['names', 'date', 'title'].includes(s.role), t.id);
  }
});

test('filters: style, number of photos, orientation', () => {
  const mel = filterTemplates(TEMPLATE_LIBRARY, { style: 'melayu' });
  assert.ok(mel.length && mel.every(t => t.style === 'melayu'));
  assert.ok(filterTemplates(TEMPLATE_LIBRARY, { n: 4 }).every(t => t.n === 4));
  assert.ok(filterTemplates(TEMPLATE_LIBRARY, { n: 8 }).every(t => t.n >= 8));
  const port = filterTemplates(TEMPLATE_LIBRARY, { orient: 'portrait' }, 3);
  assert.ok(port.length > 0 && port.every(t => templateOrient(t, 3) === 'portrait'));
  assert.deepEqual(filterTemplates([...TEMPLATE_LIBRARY, { id: 'mine1', slots: [{ x: 0, y: 0, w: 1, h: 1, kind: 'photo' }] }], { style: 'mine' }).map(t => t.id), ['mine1']);
  assert.ok(LAYOUTS.length >= 18);
});

test('themes: colourways, frames in the accent colour, ornaments', () => {
  const t = themeOf('melayu', 1);
  assert.equal(t.bg, '#0f3b2e'); assert.equal(t.frame.color, '#c9a227'); assert.equal(t.pattern.type, 'songket');
  assert.equal(themeOf('mewah', 0).pattern, null); assert.equal(themeOf('mewah', 1).pattern.type, 'marble');
  const o = ornaments(t, 3);
  assert.ok(o.length >= 2 && o.every(s => s.kind === 'shape' && s.locked));
  assert.equal(themeOf('klasik', 4).colour, 1, 'wraps around');
});

test('templateDesign brings the style: background, pattern, ornaments, frames and role texts', async () => {
  const { templateDesign, applyTheme, fillRoles } = await import('../public/js/core/album/design.js');
  const t = TEMPLATE_LIBRARY.find(x => x.style === 'melayu' && x.slots.some(s => s.role === 'names'));
  const photos = Array.from({ length: t.n }, (_, i) => ({ id: `p${i}`, aspect: 1.5, score: i }));
  const d = templateDesign(t, photos, 3, { info: { names: 'Aisyah & Hakim', date: '12.12.2026' } });
  assert.equal(d.bg, themeOf('melayu', t.colour).bg);
  assert.equal(d.pattern.type, 'songket');
  assert.ok(d.items.some(i => i.kind === 'shape' && i.theme));
  const ph = d.items.filter(i => i.kind === 'photo' && !i.hidden);
  assert.equal(ph.length, t.n);
  assert.ok(ph.every(i => i.borderColor === themeOf('melayu', t.colour).accent && i.border > 0));
  const names = d.items.find(i => i.role === 'names');
  assert.equal(names.text, 'Aisyah & Hakim'); assert.equal(names.font, 'imperial-script');
  // new names flow into role texts; a theme swap keeps photos and replaces ornaments
  assert.equal(fillRoles(d, { names: 'Siti & Amir' }).items.find(i => i.role === 'names').text, 'Siti & Amir');
  const m = applyTheme(d, themeOf('minimalis', 0), 3);
  assert.equal(m.bg, '#ffffff'); assert.equal(m.pattern, null);
  assert.equal(m.items.filter(i => i.kind === 'photo').length, d.items.filter(i => i.kind === 'photo').length);
  assert.ok(!m.items.some(i => i.kind === 'shape' && i.shape === 'band'), 'songket bands gone');
  assert.equal(m.items.find(i => i.role === 'names').font, 'italiana');
  // old-style templates still work as before
  const old = templateDesign({ slots: [{ x: 0, y: 0, w: 1, h: 1, kind: 'photo' }] }, photos.slice(0, 1), 3, '#123456');
  assert.equal(old.bg, '#123456'); assert.equal(old.pattern, undefined);
});
