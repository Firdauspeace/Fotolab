import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import { FONT_LIST, FONTS, CATS } from '../public/js/core/fonts.js';

test('50 fonts, unique, each bundled as a real woff2 file', () => {
  assert.equal(FONT_LIST.length, 50);
  assert.equal(new Set(FONT_LIST.map(f => f.id)).size, 50);
  assert.equal(new Set(FONT_LIST.map(f => f.family)).size, 50);
  for (const f of FONT_LIST) {
    const p = new URL(`../public${f.url}`, import.meta.url);
    assert.ok(existsSync(p) && statSync(p).size > 3000, f.url);
    assert.ok(CATS[f.cat], f.cat);
  }
});

test('old text font ids still resolve', () => {
  assert.equal(FONTS.serif.name, 'Playfair Display');
  assert.equal(FONTS.sans.name, 'Montserrat');
  assert.equal(FONTS.script.name, 'Great Vibes');
});
