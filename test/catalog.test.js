import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalogs, activeId, activeCatalog, setActive, addCatalog, renameCatalog, removeCatalog, dbNameFor, packCatalog, unpackCatalog } from '../public/js/core/catalog.js';

const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('catalog list: the main one always there, add, rename, switch, remove', () => {
  const s = mem();
  assert.deepEqual(catalogs(s).map(c => c.id), ['default']);
  assert.equal(dbNameFor('default'), 'fotolab');
  const c = addCatalog(s, 'Majlis Aisyah & Hakim', 1000);
  assert.equal(catalogs(s).length, 2);
  assert.equal(dbNameFor(c.id), `fotolab-${c.id}`);
  setActive(s, c.id); assert.equal(activeId(s), c.id);
  renameCatalog(s, c.id, 'Aisyah & Hakim'); assert.equal(activeCatalog(s).name, 'Aisyah & Hakim');
  assert.throws(() => removeCatalog(s, 'default'));
  removeCatalog(s, c.id);
  assert.equal(activeId(s), 'default');
  setActive(s, 'nope'); assert.equal(activeId(s), 'default', 'unknown id falls back');
});

test('.fotolab file: blobs, files and typed arrays come back the same', async () => {
  const lut = new Float32Array([0.1, 0.5, 0.9]);
  const data = { name: 'Ujian', stores: {
    photos: [{ id: 'p1', name: 'a.jpg', blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }), recipe: { fills: [{ patchPng: new Blob(['xy'], { type: 'image/png' }) }] } }],
    presets: [{ id: 'k', lut: { size: 1, data: lut } }],
    albums: [{ id: 'current', spreads: [] }],
    kv: [['export:watermark', { blob: new File(['logo'], 'logo.png', { type: 'image/png' }), name: 'logo.png' }], ['export:dir', { kind: 'directory', getFileHandle() {} }]],
  } };
  const file = packCatalog(data);
  const back = await unpackCatalog(file);
  assert.equal(back.name, 'Ujian');
  assert.deepEqual([...new Uint8Array(await back.stores.photos[0].blob.arrayBuffer())], [1, 2, 3]);
  assert.equal(back.stores.photos[0].blob.type, 'image/jpeg');
  assert.equal(await back.stores.photos[0].recipe.fills[0].patchPng.text(), 'xy');
  assert.deepEqual([...back.stores.presets[0].lut.data], [...lut]);
  assert.ok(back.stores.presets[0].lut.data instanceof Float32Array);
  assert.equal(back.stores.kv[0][1].blob.name, 'logo.png');
  assert.equal(back.stores.kv[1][1], null, 'folder handles are left out');
  await assert.rejects(unpackCatalog(new Blob(['hello world'])), /bukan fail katalog/);
});
