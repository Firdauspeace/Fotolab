// Tetapan -> Katalog: which catalog is open, the others, where things are kept (originals in their folders, the catalog in
// the app's data folder), originals that went missing and finding them again, and the .fotolab file (save / open).
import { $, toast, progress, ask } from './ui.js';
import { photos, proxyPct } from './library.js';
import { getPhoto, putPhoto, readAll, writeAll, deleteDb } from './store.js';
import { catalogs, activeId, activeCatalog, setActive, addCatalog, renameCatalog, removeCatalog, dbNameFor, packCatalog, unpackCatalog } from './core/catalog.js';

const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const dirOf = p => p.replace(/[\\/][^\\/]*$/, '');
const mb = n => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
const switchTo = id => { setActive(localStorage, id); location.reload(); };

export function catalogHtml(config) {
  const cur = activeCatalog(localStorage);
  return `
    <div class="cat-now"><div><span class="dim small">Katalog yang dibuka</span><b id="cat-name">${esc(cur.name)}</b></div><button id="cat-rename" class="outline">Tukar nama</button></div>
    <div class="cat-where">
      <div><b>Gambar asal</b><span class="dim small">Kekal dalam folder asal di komputer awak. Tak disalin dan tak pernah diubah. (Import dari browser disimpan sebagai salinan dalam katalog.)</span></div>
      <div><b>Katalog</b><span class="dim small">Suntingan, album, preset, bintang dan pratonton kecil disimpan di sini${config.dataDir ? `: <code>${esc(config.dataDir)}</code>` : ' (dalam app)'}. <span id="cat-size"></span></span></div>
    </div>
    <div class="cat-proxy"><div><b>Proxy untuk gambar baru</b><span class="dim small">Masa import, app simpan salinan ringan untuk edit, grid dan album. Export sentiasa guna gambar asal penuh: pilih saiz dan DPI dalam skrin Export.</span></div>
      <select id="cat-proxy" aria-label="Saiz proxy"><option value="40">40% (paling ringan)</option><option value="60">60% (cadangan)</option><option value="80">80%</option><option value="100">100% (tiada proxy)</option></select></div>
    <h3>Folder gambar asal</h3>
    <div id="cat-folders" class="cat-folders"><p class="dim small">Menyemak…</p></div>
    <input id="cat-relink-input" type="file" webkitdirectory multiple hidden>
    <h3>Semua katalog</h3>
    <ul id="cat-list" class="cat-list"></ul>
    <div class="cat-btns">
      <button id="cat-new" class="outline">+ Katalog baru</button>
      <button id="cat-save" class="outline">Simpan katalog ke fail (.fotolab)</button>
      <label class="outline btn-like">Buka katalog dari fail<input id="cat-open" type="file" accept=".fotolab" hidden></label>
    </div>
    <p class="dim small">Satu katalog untuk satu majlis atau satu tahun: lebih kemas dan lebih laju. Fail .fotolab untuk simpanan (backup) atau pindah ke komputer lain; gambar asal perlu disalin berasingan.</p>`;
}

export async function wireCatalog() {
  const list = () => {
    const cur = activeId(localStorage);
    $('#cat-list').replaceChildren(...catalogs(localStorage).map(c => {
      const li = document.createElement('li'); li.className = c.id === cur ? 'on' : '';
      li.innerHTML = `<b></b><span class="dim small">${c.id === cur ? 'Sedang dibuka' : ''}</span>${c.id === cur ? '' : '<button class="outline cat-open-btn">Buka</button>'}${c.id === 'default' || c.id === cur ? '' : '<button class="danger cat-del">Padam</button>'}`;
      li.querySelector('b').textContent = c.name;
      li.querySelector('.cat-open-btn')?.addEventListener('click', () => switchTo(c.id));
      li.querySelector('.cat-del')?.addEventListener('click', async () => {
        if (!confirm(`Padam katalog "${c.name}"? Suntingan dan album di dalamnya hilang. Gambar asal di komputer tak disentuh.`)) return;
        removeCatalog(localStorage, c.id); await deleteDb(dbNameFor(c.id)); list(); toast(`Katalog "${c.name}" dipadam.`);
      });
      return li;
    }));
  };
  list();
  $('#cat-rename').onclick = async () => {
    const c = activeCatalog(localStorage), name = (await ask('Nama katalog:', c.name))?.trim(); if (!name) return;
    renameCatalog(localStorage, c.id, name); $('#cat-name').textContent = name; list(); showName();
  };
  $('#cat-new').onclick = async () => {
    const name = (await ask('Nama katalog baru (contoh: Majlis Aisyah & Hakim):'))?.trim(); if (!name) return;
    switchTo(addCatalog(localStorage, name).id);
  };
  $('#cat-save').onclick = saveFile;
  $('#cat-proxy').value = String(proxyPct());
  $('#cat-proxy').onchange = e => { localStorage.setItem('fotolab.proxy', e.target.value); toast(`Gambar yang diimport selepas ni: proxy ${e.target.value === '100' ? 'tiada' : e.target.value + '%'}.`); };
  $('#cat-open').onchange = async e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) await openFile(f); };
  navigator.storage?.estimate?.().then(e => { const el = $('#cat-size'); if (el && e?.usage) el.textContent = `Saiz sekarang: ${mb(e.usage)}.`; });
  await folders();
}

// originals grouped by folder, each checked on disk; a folder that went missing can be found again
async function folders() {
  const box = $('#cat-folders'); if (!box) return;
  const linked = [...photos.values()].filter(p => p.source?.path);
  if (!linked.length) { box.innerHTML = '<p class="dim small">Tiada gambar yang dirujuk dari folder (import dalam app desktop untuk guna fail asal terus).</p>'; return; }
  let exists = [];
  try { exists = (await (await fetch('/api/exists', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ paths: linked.map(p => p.source.path) }) })).json()).exists; } catch { /* treat as unknown */ }
  const byDir = new Map();
  linked.forEach((p, i) => { const d = dirOf(p.source.path); if (!byDir.has(d)) byDir.set(d, { n: 0, missing: 0 }); const g = byDir.get(d); g.n++; if (exists[i] === false) g.missing++; });
  box.replaceChildren(...[...byDir].map(([dir, g]) => {
    const row = document.createElement('div'); row.className = 'cat-folder' + (g.missing ? ' missing' : '');
    row.innerHTML = `<code></code><span class="small">${g.n} gambar${g.missing ? ` · <b>${g.missing} tak dijumpai</b>` : ' · ✓ ada'}</span>${g.missing ? '<button class="outline">Cari semula…</button>' : ''}`;
    row.querySelector('code').textContent = dir;
    row.querySelector('button')?.addEventListener('click', () => relink(dir));
    return row;
  }));
}

// the owner picks the folder where the photos are now: matched by file name, the catalog points there from then on
function relink(oldDir) {
  const input = $('#cat-relink-input');
  input.onchange = async () => {
    const files = [...input.files]; input.value = '';
    const byName = new Map(files.map(f => [f.name.toLowerCase(), f]));
    let n = 0;
    for (const p of [...photos.values()].filter(p => p.source?.path && dirOf(p.source.path) === oldDir)) {
      const f = byName.get(p.name.toLowerCase()), path = f && window.fotolabDesktop?.pathFor?.(f);
      if (!path) continue;
      const folder = dirOf(path).replace(/^.*[\\/]/, '');
      p.source = { path, folder };
      const full = await getPhoto(p.id); full.source = p.source; await putPhoto(full); n++;
    }
    toast(n ? `${n} gambar dijumpai di folder baru.` : 'Tiada nama fail yang sepadan dalam folder tu.', { error: !n });
    folders();
  };
  input.click();
}

async function saveFile() {
  const cur = activeCatalog(localStorage);
  progress(0, 1, 'Simpan katalog');
  try {
    const blob = packCatalog({ name: cur.name, stores: await readAll() }), name = `${cur.name.replace(/[\\/:*?"<>|]/g, '_')}.fotolab`;
    if (window.showSaveFilePicker) {
      try {
        const h = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: 'Katalog FotoLab', accept: { 'application/octet-stream': ['.fotolab'] } }] });
        const w = await h.createWritable(); await w.write(blob); await w.close();
      } catch (e) { if (e.name === 'AbortError') return; throw e; }
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    }
    toast(`Katalog "${cur.name}" disimpan (${mb(blob.size)}).`);
  } catch (e) { toast(`Gagal simpan katalog: ${e.message}`, { error: true }); }
  finally { progress(1, 1); }
}

async function openFile(f) {
  progress(0, 1, 'Buka katalog');
  try {
    const data = await unpackCatalog(f);
    const c = addCatalog(localStorage, data.name || f.name.replace(/\.fotolab$/i, ''));
    await writeAll(dbNameFor(c.id), data.stores || {});
    toast(`Katalog "${c.name}" dibuka.`);
    switchTo(c.id);
  } catch (e) { toast(`${f.name}: ${e.message}`, { error: true }); }
  finally { progress(1, 1); }
}

// catalog name in the top bar
export function showName() {
  const el = document.querySelector('#catalog-name'); if (!el) return;
  el.textContent = activeCatalog(localStorage).name;
}
