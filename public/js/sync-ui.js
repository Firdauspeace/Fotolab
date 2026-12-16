// Editor "Sync…": copy ticked settings of this photo to others, or match their colour to it, or save them as a preset.
import { $, toast, ask } from './ui.js';
import { photos, selected } from './library.js';
import { GROUPS, DEFAULT_GROUPS, pickSettings, applySettings, describeGroups } from './core/sync.js';
import { statsOf, matchStep, applyMatch } from './core/match.js';
import { isDefaultDevelop } from './core/develop-raw.js';
import { groupPhotos } from './core/groups.js';
import { renderRecipe } from './render-browser.js';
import { openBulk, ensureFaces } from './bulk.js';
import { saveUserPreset } from './presets-ui.js';

const KEY = 'fotolab.syncGroups';
const savedGroups = () => { try { const g = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(g) && g.length ? g : DEFAULT_GROUPS; } catch { return DEFAULT_GROUPS; } };

let dlgEl = null;
const dialog = () => dlgEl ??= Object.assign(document.createElement('dialog'), { id: 'sync' });

function targets(id) {
  const others = ids => ids.filter(x => x !== id && photos.has(x));
  const scene = groupPhotos([...photos.values()], 'scene').find(g => g.ids.includes(id));
  return {
    sel: others([...selected]),
    scene: others(scene?.ids ?? []),
    all: others([...photos.keys()]),
  };
}

// Measure a photo as it would look with `recipe` (small render of its thumbnail, no layers).
async function measure(rec, recipe, faces) {
  const bmp = await createImageBitmap(rec.thumb);
  try {
    const c = await renderRecipe(bmp, { ...recipe, layers: null }, 320);
    return statsOf(c.getContext('2d').getImageData(0, 0, c.width, c.height), faces);
  } finally { bmp.close(); }
}

export async function matchRecipe(refStats, useFaces, id, recipe, snip) {
  let r = applySettings(recipe, snip);
  const faces = useFaces ? (recipe.faces ?? await ensureFaces(id)) : null;
  if (faces && !r.faces) r = { ...r, faces };
  for (let k = 0; k < 3; k++) { // the tone curve isn't linear: measure again after each step
    const m = matchStep(refStats, await measure(photos.get(id), r, faces?.length ? faces : null));
    if (Math.abs(m.exposure) < 0.03 && Math.abs(m.temp) < 1 && Math.abs(m.tint) < 1) break;
    const d = applyMatch(r.develop, m);
    r = { ...r, develop: isDefaultDevelop(d) ? null : d };
  }
  return r;
}

// "Sync semua": this photo's colour (Cahaya, White balance, Warna, Detail, Lensa, Preset warna) onto every other photo
export function syncAll(ctx) {
  const ids = [...photos.keys()].filter(x => x !== ctx.id);
  if (!ids.length) return toast('Tiada gambar lain.');
  const groups = [...DEFAULT_GROUPS, 'lens'], snip = pickSettings(ctx.recipe, groups);
  return openBulk({ title: 'Sync semua', ids, action: 'Sync', note: `Disalin: ${describeGroups(groups)}. Crop, retouch dan layer tak disalin.`, make: (id, r) => applySettings(r, snip) });
}

// ctx: {id, recipe} of the photo open in the editor
export function openSync(ctx) {
  const dlg = dialog(); if (!dlg.isConnected) document.body.append(dlg);
  const t = targets(ctx.id), groups = new Set(savedGroups());
  const def = t.sel.length ? 'sel' : t.scene.length ? 'scene' : 'all';
  dlg.innerHTML = `
    <div class="bulk-head"><h2>Sync dari gambar ini</h2><button class="x" id="sync-x" aria-label="Tutup">✕</button></div>
    <div class="seg sync-mode" role="tablist">
      <button data-m="copy" class="on">Salin setting</button><button data-m="match">Samakan warna</button></div>
    <p class="dim small" id="sync-help"></p>
    <h3>Apa yang disalin</h3>
    <div class="sync-groups">${GROUPS.map(g => `<label><input type="checkbox" value="${g.id}" ${groups.has(g.id) ? 'checked' : ''}> ${g.label}</label>`).join('')}</div>
    <p class="dim small">AI Fill dan luaskan guna AI tak pernah disalin (khas untuk satu gambar).</p>
    <h3>Ke gambar mana</h3>
    <div class="sync-targets">
      <label><input type="radio" name="sync-t" value="sel" ${t.sel.length ? '' : 'disabled'} ${def === 'sel' ? 'checked' : ''}> Dipilih di tab Gambar (${t.sel.length})</label>
      <label><input type="radio" name="sync-t" value="scene" ${t.scene.length ? '' : 'disabled'} ${def === 'scene' ? 'checked' : ''}> Babak yang sama (${t.scene.length})</label>
      <label><input type="radio" name="sync-t" value="all" ${t.all.length ? '' : 'disabled'} ${def === 'all' ? 'checked' : ''}> Semua gambar (${t.all.length})</label>
    </div>
    <div class="btns"><button id="sync-preset" class="outline">Simpan jadi preset…</button><span class="grow"></span>
      <button id="sync-cancel" class="outline">Batal</button><button id="sync-go" class="primary">Pratonton</button></div>`;
  let mode = 'copy';
  const help = () => {
    $('#sync-help').textContent = mode === 'copy'
      ? 'Setting yang ditanda disalin sama seperti gambar ini.'
      : 'Setting yang ditanda disalin dulu, kemudian Exposure, Temp dan Tint setiap gambar dilaras supaya kecerahan, white balance dan warna kulit sama dengan gambar ini.';
    $('#sync-preset').hidden = mode !== 'copy';
  };
  help();
  dlg.querySelector('.sync-mode').onclick = e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    mode = b.dataset.m;
    dlg.querySelectorAll('.sync-mode button').forEach(x => x.classList.toggle('on', x === b));
    help();
  };
  const chosen = () => [...dlg.querySelectorAll('.sync-groups input:checked')].map(i => i.value);
  const close = () => dlg.close();
  $('#sync-x').onclick = $('#sync-cancel').onclick = close;
  $('#sync-preset').onclick = async () => {
    const g = chosen(); if (!g.length) return toast('Tanda sekurang-kurangnya satu.', { error: true });
    const name = await ask(`Nama preset (${describeGroups(g)}):`, 'Preset saya'); if (!name?.trim()) return;
    await saveUserPreset(name.trim(), pickSettings(ctx.recipe, g));
    toast(`Preset "${name.trim()}" disimpan. Ada dalam senarai preset di tab Gambar dan Warna.`);
  };
  $('#sync-go').onclick = async () => {
    const g = chosen();
    if (!g.length && mode === 'copy') return toast('Tanda sekurang-kurangnya satu.', { error: true });
    localStorage.setItem(KEY, JSON.stringify(g));
    const which = dlg.querySelector('input[name="sync-t"]:checked')?.value;
    const ids = t[which] ?? [];
    if (!ids.length) return toast('Tiada gambar lain.');
    const snip = pickSettings(ctx.recipe, g);
    close();
    if (mode === 'copy') {
      const skin = g.includes('skin');
      return openBulk({ title: 'Sync', ids, action: 'Sync', note: `Disalin: ${describeGroups(g)}.`,
        make: async (id, r) => { const out = applySettings(r, snip); if (skin && !out.faces) out.faces = await ensureFaces(id); return out; } });
    }
    const refFaces = ctx.recipe.faces?.length ? ctx.recipe.faces : null;
    const refStats = await measure(photos.get(ctx.id), ctx.recipe, refFaces);
    return openBulk({ title: 'Samakan warna', ids, action: 'Samakan', note: `Rujukan: ${photos.get(ctx.id).name}.${refFaces ? ' Warna kulit dipadankan.' : ''}`,
      make: (id, r) => matchRecipe(refStats, !!refFaces, id, r, snip) });
  };
  dlg.showModal();
}
