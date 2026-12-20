// Bulk change with a preview first and Undo after: Apply preset, Sync, preset of your own, Samakan warna.
import { $, toast, progress } from './ui.js';
import { photos, setRecipes } from './library.js';
import { renderRecipe } from './render-browser.js';
import { detectFaces } from './faces.js';
import { orientImage } from './render-browser.js';

const PREVIEW_N = 6, PREVIEW_PX = 220;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

let dlgEl = null;
function dialog() {
  if (dlgEl) return dlgEl;
  dlgEl = document.createElement('dialog');
  dlgEl.id = 'bulk';
  document.body.append(dlgEl);
  return dlgEl;
}

async function draw(canvas, rec, recipe) {
  const bmp = await createImageBitmap(rec.thumb);
  try {
    const out = await renderRecipe(bmp, recipe, PREVIEW_PX);
    canvas.width = out.width; canvas.height = out.height;
    canvas.getContext('2d').drawImage(out, 0, 0);
  } finally { bmp.close(); }
}

// Faces for retouch on photos never opened in the editor: found on the thumbnail (same normalised coords).
export async function ensureFaces(id) {
  const p = photos.get(id);
  if (p.recipe.faces) return p.recipe.faces;
  const bmp = await orientImage(await createImageBitmap(p.thumb), p.recipe.orient, p.recipe.flip);
  try { return (p.recipe = { ...p.recipe, faces: await detectFaces(bmp) }).faces; }
  catch (e) { console.warn('faces', e); return []; } finally { bmp.close(); }
}

// Same as openBulk but at once: no preview, a progress bar, and Undo after (Tampal ke gambar yang ditahan di filmstrip).
export async function applyDirect({ title, ids, make }) {
  ids = ids.filter(id => photos.has(id));
  if (!ids.length) return false;
  const prev = new Map(), next = new Map();
  progress(0, ids.length, title);
  let n = 0;
  for (const id of ids) {
    prev.set(id, photos.get(id).recipe);
    try { next.set(id, await make(id, photos.get(id).recipe)); } catch (e) { console.error(id, e); }
    progress(++n, ids.length, title);
  }
  progress(1, 1);
  await setRecipes(next);
  toast(`${title}: ${next.size} gambar diubah.`, { action: { label: 'Undo', onClick: async () => { await setRecipes(prev); toast('Dibatalkan. Gambar kembali seperti sebelum ni.'); } }, ms: 12000 });
  return true;
}

// make(id, recipe) -> new recipe (may be async). Resolves true when applied.
export function openBulk({ title, ids, make, action = 'Guna', note = '' }) {
  ids = ids.filter(id => photos.has(id));
  if (!ids.length) { toast('Tiada gambar untuk diubah.'); return Promise.resolve(false); }
  const dlg = dialog(), shown = ids.slice(0, PREVIEW_N);
  dlg.innerHTML = `
    <div class="bulk-head"><h2>${esc(title)}</h2><button class="x" id="bulk-x" aria-label="Tutup">✕</button></div>
    <p class="dim">${ids.length} gambar akan diubah.${note ? ' ' + esc(note) : ''} Pratonton ${shown.length === ids.length ? 'semua' : `${shown.length} yang pertama`}:</p>
    <div class="bulk-grid">${shown.map(id => `<figure data-id="${id}"><div class="pair"><canvas class="before"></canvas><canvas class="after"></canvas></div>
      <figcaption>${esc(photos.get(id).name)}</figcaption></figure>`).join('')}</div>
    <p class="dim small">Kiri: sekarang · Kanan: selepas. Fail asal tak disentuh, dan boleh Undo.</p>
    <div class="btns"><button id="bulk-cancel" class="outline">Batal</button><button id="bulk-go" class="primary" disabled>${esc(action)} ke ${ids.length} gambar</button></div>`;
  const cache = new Map();
  const after = async id => { if (!cache.has(id)) cache.set(id, Promise.resolve(make(id, photos.get(id).recipe))); return cache.get(id); };
  let closed = false;
  return new Promise(resolve => {
    const done = v => { if (closed) return; closed = true; dlg.close(); resolve(v); };
    $('#bulk-x').onclick = $('#bulk-cancel').onclick = () => done(false);
    dlg.oncancel = e => { e.preventDefault(); done(false); };
    (async () => {
      for (const id of shown) {
        if (closed) return;
        const fig = dlg.querySelector(`figure[data-id="${id}"]`), rec = photos.get(id);
        try { await draw(fig.querySelector('.before'), rec, rec.recipe); await draw(fig.querySelector('.after'), rec, await after(id)); }
        catch (e) { console.error(e); fig.classList.add('bad'); }
      }
      if (!closed) { $('#bulk-go').disabled = false; dlg.dataset.ready = '1'; }
    })();
    $('#bulk-go').onclick = async () => {
      $('#bulk-go').disabled = true;
      const prev = new Map(), next = new Map();
      progress(0, ids.length, title);
      let n = 0;
      for (const id of ids) {
        prev.set(id, photos.get(id).recipe);
        try { next.set(id, await after(id)); } catch (e) { console.error(id, e); }
        progress(++n, ids.length, title);
      }
      progress(1, 1);
      await setRecipes(next);
      done(true);
      toast(`${title}: ${next.size} gambar diubah.`, { action: { label: 'Undo', onClick: async () => { await setRecipes(prev); toast('Dibatalkan. Gambar kembali seperti sebelum ni.'); } }, ms: 12000 });
    };
    delete dlg.dataset.ready;
    dlg.showModal();
  });
}
