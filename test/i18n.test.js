import { test } from 'node:test';
import assert from 'node:assert/strict';
import { uiStrings, literals, pieces } from '../scripts/i18n-extract.mjs';
import { EN } from '../public/js/i18n-en.js';

test('every Malay text in the app has an English line (add it to public/js/i18n-en.js)', () => {
  const missing = [...uiStrings()].filter(([s]) => !(s in EN)).map(([s, f]) => `${f}: ${JSON.stringify(s)}`);
  assert.deepEqual(missing, [], `Teks tanpa English:\n${missing.join('\n')}`);
});
test('English keeps the same {0} parts as the Malay', () => {
  const bad = Object.entries(EN).filter(([k, v]) => v != null && [...k.matchAll(/\{\d+\}/g)].map(m => m[0]).sort().join() !== [...v.matchAll(/\{\d+\}/g)].map(m => m[0]).sort().join());
  assert.deepEqual(bad, []);
});
test('templates become patterns, HTML splits into pieces', () => {
  assert.deepEqual(literals("const a = `${n} gambar · ${m} dipilih`, b = 'Simpan';"), ['{0} gambar · {1} dipilih', 'Simpan']);
  assert.deepEqual(pieces('<p>Seret ke sini,<br>atau tekan <b>Import</b>.</p>'), ['Seret ke sini,', 'atau tekan', 'Import', '.']);
});
