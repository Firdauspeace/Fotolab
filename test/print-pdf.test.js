import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makePdf } from '../public/js/core/print/pdf.js';
import { buildIcc } from '../public/js/core/print/icc.js';

const jpeg = new Uint8Array(readFileSync(new URL('./fixtures/face.jpg', import.meta.url)));
const join = parts => Buffer.concat(parts.map(p => Buffer.from(p)));

test('PDF: pages, boxes, xref offsets and the JPEG bytes unchanged', () => {
  const page = { jpeg, wPx: 512, hPx: 512, wPt: 2177.01, hPt: 737.01, bleedPt: 8.5 };
  const pdf = join(makePdf([page, page], { icc: buildIcc('srgb') })), s = pdf.toString('latin1');
  assert.ok(s.startsWith('%PDF-1.4'));
  assert.ok(s.trimEnd().endsWith('%%EOF'));
  assert.equal((s.match(/\/Type \/Page /g) || []).length, 2);
  assert.match(s, /\/Count 2/);
  assert.match(s, /\/TrimBox \[8\.5 8\.5 2168\.51 728\.51\]/);
  assert.match(s, /\/ColorSpace \[\/ICCBased 4 0 R\]/);
  assert.ok(pdf.includes(Buffer.from(jpeg)), 'JPEG embedded as is');
  // every xref entry points at its object
  const startxref = +s.match(/startxref\n(\d+)/)[1];
  assert.ok(s.slice(startxref).startsWith('xref'));
  const entries = s.slice(startxref).split('\n').slice(3).filter(l => / n $/.test(l)).map(l => +l.slice(0, 10));
  entries.forEach((off, i) => assert.ok(s.slice(off).startsWith(`${i + 1} 0 obj`), `object ${i + 1}`));
  assert.match(s, /\/Size 10 /);
});

test('PDF without a profile uses DeviceRGB', () => {
  const s = join(makePdf([{ jpeg, wPx: 512, hPx: 512, wPt: 100, hPt: 100, bleedPt: 0 }])).toString('latin1');
  assert.match(s, /\/ColorSpace \/DeviceRGB/);
  assert.doesNotMatch(s, /ICCBased/);
});
