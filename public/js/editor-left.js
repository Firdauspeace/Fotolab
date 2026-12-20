// Editor left panel, like Lightroom's Develop module: Navigator, Presets, Snapshots, History, Copy / Paste.
import { $, toast, ask } from './ui.js';
import { getKv, setKv } from './store.js';
import { presets, folders, folderOf, addFolder, importPresetFiles, saveUserPreset, removePreset } from './presets-ui.js';
import { GROUPS, DEFAULT_GROUPS, pickSettings, applySettings, describeGroups } from './core/sync.js';
import { photos, selected } from './library.js';
import { applyDirect, ensureFaces } from './bulk.js';
import { SLIDERS } from './editor-develop.js';
import { DEVELOP_DEFAULTS } from './core/develop-raw.js';
import { SELECTION_TYPES } from './core/mask.js';

export const leftPanelHtml = `
<aside class="ed-left">
  <details class="lp" open><summary>Navigator</summary>
    <div class="nav-box"><canvas id="ed-nav" width="226" height="150"></canvas><div id="ed-nav-view"></div></div>
    <div class="seg nav-zoom"><button data-z="fit" class="on">Muat</button><button data-z="100">100%</button><button data-z="200">200%</button><button data-z="300">300%</button></div>
  </details>
  <details class="lp" open><summary>Preset</summary>
    <div class="lp-tools"><button id="lp-preset-add" class="outline" title="Simpan setting gambar ni sebagai preset">+ Preset</button><button id="lp-folder-add" class="outline" title="Buat folder preset sendiri">+ Folder</button><button id="lp-preset-import" class="outline" title="Import preset Lightroom (.xmp) atau LUT (.cube)">Import</button></div>
    <input id="lp-import-file" type="file" accept=".cube,.xmp" multiple hidden>
    <div id="lp-presets" class="lp-presets"></div></details>
  <details class="lp"><summary>Snapshot <button id="lp-snap-add" class="lp-add" title="Simpan keadaan sekarang sebagai snapshot">+</button></summary><ul id="lp-snaps" class="lp-list"></ul></details>
  <details class="lp" open><summary>Sejarah</summary><ul id="lp-hist" class="lp-list"></ul></details>
  <div class="lp-copy"><button id="lp-copy" class="outline" title="Salin setting gambar ni">Salin…</button><button id="lp-paste" class="outline" title="Tampal setting yang disalin ke gambar ni">Tampal</button></div>
</aside>`;

// ---- History labels: what changed between two steps ----
const DEV_LABEL = Object.fromEntries(SLIDERS.flatMap(([, , list]) => list).filter(Array.isArray).map(([k, l]) => [k.split('.')[0], l.split(' · ')[0]]));
Object.assign(DEV_LABEL, { hsl: 'HSL', grading: 'Color grading', bw: 'Hitam putih' });
const TOP_LABEL = { presetId: 'Preset', amount: 'Kekuatan preset', retouch: 'Retouch kulit', fills: 'AI Fill', frame: 'Crop', expand: 'Luaskan', rotate: 'Luruskan', orient: 'Putar', flip: 'Flip', layers: 'Layer', heals: 'Buang tompok', removes: 'Buang objek', masks: 'Mask', blurSubject: 'Lens blur', adjustments: 'Pelarasan lama' };
const norm = v => (Array.isArray(v) && !v.length ? null : v ?? null); // an empty list is the same as none
const same = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
const PART = { ...SELECTION_TYPES, subject: 'Subjek', object: 'Objek', objbox: 'Kotak objek', sky: 'Langit', background: 'Latar', people: 'Orang', brush: 'Berus', linear: 'Linear', radial: 'Radial', color: 'Julat warna', luminance: 'Julat kecerahan' };
function maskLabel(a, b) {
  if (b.length > a.length) return `Mask baru: ${PART[b.at(-1).parts[0]?.type] || ''}`.trim();
  if (b.length < a.length) return 'Padam mask';
  for (let i = 0; i < b.length; i++) {
    const x = a[i], y = b[i];
    if (y.parts.length > x.parts.length) {
      const part = y.parts.at(-1);
      if (Object.hasOwn(SELECTION_TYPES, part.type) && part.mode === 'subtract') return `Mask: tolak ${PART[part.type]}`;
      return `Mask: tambah ${PART[part.type] || 'bahagian'}`;
    }
    if (y.parts.length < x.parts.length) return 'Mask: buang bahagian';
    if (!same(x.adjust, y.adjust)) return `Laras ${y.name || 'mask'}`;
  }
  return 'Mask';
}
export function stepLabel(prev, cur) {
  if (!prev) return 'Asal';
  const out = [];
  const dp = { ...DEVELOP_DEFAULTS, ...(prev.develop || {}) }, dc = { ...DEVELOP_DEFAULTS, ...(cur.develop || {}) };
  for (const k of new Set([...Object.keys(dp), ...Object.keys(dc)])) {
    if (!same(dp[k], dc[k])) {
      const v = dc[k];
      out.push(typeof v === 'number' ? `${DEV_LABEL[k] || k} ${v > 0 && k !== 'bw' ? '+' : ''}${k === 'exposure' ? v.toFixed(2) : v}` : DEV_LABEL[k] || k);
    }
  }
  for (const k of Object.keys(TOP_LABEL)) if (!same(prev[k], cur[k])) out.push(k === 'presetId' ? `Preset: ${presets.find(p => p.id === cur.presetId)?.name || 'tiada'}` : k === 'masks' ? maskLabel(prev.masks || [], cur.masks || []) : TOP_LABEL[k]);
  if (!out.length) return 'Edit';
  return out.length > 2 ? `${out[0]}, ${out[1]} +${out.length - 2}` : out.join(', ');
}

let S = null, api = null; // editor state; {restore, useRecipe, clone, applySnippet, applyPreset, zoomTo}
const snapKey = id => 'snap:' + id;

function renderHistory() {
  const ul = $('#lp-hist'); if (!ul || !S) return;
  const steps = S.hist.steps, here = S.hist.i;
  ul.replaceChildren(...steps.map((r, i) => {
    const li = document.createElement('li'); li.className = i === here ? 'on' : i > here ? 'later' : '';
    li.textContent = stepLabel(steps[i - 1], r);
    li.title = 'Kembali ke langkah ni';
    li.onclick = () => api.restore(S.hist.go(i));
    return li;
  }).reverse());
}

async function renderSnaps() {
  const ul = $('#lp-snaps'); if (!ul || !S) return;
  const mine = S, list = (await getKv(snapKey(S.id))) || [];
  if (mine !== S) return;
  ul.replaceChildren(...list.map((s, i) => {
    const li = document.createElement('li');
    li.innerHTML = '<span class="nm"></span><button class="del" title="Padam snapshot">✕</button>';
    li.querySelector('.nm').textContent = s.name;
    li.title = 'Guna snapshot ni (boleh Undo)';
    li.onclick = async e => {
      if (e.target.closest('.del')) { list.splice(i, 1); await setKv(snapKey(S.id), list); renderSnaps(); return; }
      await api.useRecipe({ ...s.recipe, faces: S.recipe.faces });
    };
    return li;
  }));
  if (!list.length) ul.innerHTML = '<li class="empty">Tiada snapshot. Tekan + untuk simpan keadaan sekarang.</li>';
}

function renderPresets() {
  const box = $('#lp-presets'); if (!box) return;
  const out = [];
  const item = p => {
    const b = document.createElement('button'); b.className = 'lp-preset' + ((S.recipe.presetId || '') === p.id && p.kind !== 'user' ? ' on' : '');
    b.textContent = p.name; b.title = p.kind === 'user' ? `Preset sendiri: ${describeGroups(p.snippet?.groups || [])}` : 'Guna preset ni';
    b.onclick = () => (p.kind === 'user' ? api.applySnippet(p.snippet) : api.applyPreset(p.id));
    if (!p.id) return b;
    const row = document.createElement('div'); row.className = 'lp-row';
    const x = document.createElement('button'); x.className = 'lp-x'; x.title = 'Buang preset ni'; x.setAttribute('aria-label', `Buang preset ${p.name}`); x.textContent = '✕';
    x.onclick = () => removePreset(p);
    row.append(b, x); return row;
  };
  out.push(item({ id: '', name: 'Tiada preset' }));
  for (const f of folders()) {
    const inside = presets.filter(p => folderOf(p) === f); if (!inside.length && ['FotoLab', 'Diimport', 'Preset saya'].includes(f)) continue;
    const d = document.createElement('details'); d.className = 'lp-folder'; d.open = f === 'FotoLab' || inside.some(p => p.id === S.recipe.presetId);
    const s = document.createElement('summary'); s.textContent = `${f} (${inside.length})`; d.append(s, ...inside.map(item));
    if (!inside.length) { const e = document.createElement('p'); e.className = 'lp-empty'; e.textContent = 'Kosong. Tekan + Preset untuk simpan ke sini.'; d.append(e); }
    out.push(d);
  }
  box.replaceChildren(...out);
}

// ---- Navigator: a small copy of the picture with the part on screen outlined ----
export function drawNavigator() {
  const nav = $('#ed-nav'), cv = $('#ed-canvas'); if (!nav || !cv || !cv.width) return;
  const W = 226, H = Math.max(60, Math.round(W * cv.height / cv.width));
  if (nav.height !== H) nav.height = H;
  nav.getContext('2d').drawImage(cv, 0, 0, W, H);
  const stage = cv.closest('.stage'), box = $('#ed-nav-view');
  if (!stage || !box) return;
  const r = cv.getBoundingClientRect(), s = stage.getBoundingClientRect();
  if (r.width <= s.width + 1 && r.height <= s.height + 1) { box.hidden = true; return; }
  const x = Math.max(0, (s.left - r.left) / r.width), y = Math.max(0, (s.top - r.top) / r.height);
  const w = Math.min(1, s.width / r.width), h = Math.min(1, s.height / r.height);
  Object.assign(box.style, { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: h * 100 + '%' });
  box.hidden = false;
}

// ---- + Preset: name, folder and which settings ----
const OWN = () => folders().filter(f => f !== 'FotoLab' && f !== 'Diimport');
function savePreset() {
  const dlg = document.createElement('dialog'); dlg.className = 'copy-dlg';
  dlg.innerHTML = `<form method="dialog"><h3>Simpan preset</h3>
    <label class="field"><span class="label">Nama</span><input id="sp-name" type="text" value="Preset saya" autocomplete="off"></label>
    <label class="field"><span class="label">Folder</span><select id="sp-folder">${OWN().map(f => `<option>${f.replace(/</g, '&lt;')}</option>`).join('')}<option value="__new">+ Folder baru…</option></select></label>
    <p class="dim small">Setting yang disimpan:</p>
    <div class="copy-groups">${GROUPS.filter(g => !['layers', 'crop'].includes(g.id)).map(g => `<label class="check"><input type="checkbox" value="${g.id}" ${DEFAULT_GROUPS.includes(g.id) ? 'checked' : ''}> ${g.label}</label>`).join('')}</div>
    <div class="two"><button value="cancel" class="outline" formnovalidate>Batal</button><button value="ok" class="primary">Simpan</button></div></form>`;
  document.body.append(dlg);
  const sel = dlg.querySelector('#sp-folder'), last = localStorage.getItem('fotolab.lastPresetFolder');
  if (last && OWN().includes(last)) sel.value = last;
  sel.onchange = async () => {
    if (sel.value !== '__new') return;
    const n = (await ask('Nama folder baru:'))?.trim();
    if (n) { addFolder(n); sel.add(new Option(n, n), sel.options.length - 1); sel.value = n; } else sel.value = OWN()[0];
  };
  dlg.onclose = async () => {
    const name = dlg.querySelector('#sp-name').value.trim(), groups = [...dlg.querySelectorAll('.copy-groups input:checked')].map(b => b.value), folder = sel.value;
    dlg.remove();
    if (dlg.returnValue !== 'ok' || !S || !name || !groups.length || folder === '__new') return;
    await saveUserPreset(name, pickSettings(S.recipe, groups), folder);
    localStorage.setItem('fotolab.lastPresetFolder', folder);
    renderPresets(); toast(`Preset "${name}" disimpan dalam folder ${folder}.`);
  };
  dlg.showModal(); dlg.querySelector('#sp-name').select();
}

// ---- Copy / Paste ----
const CLIP = 'fotolab.clipboard';
function openCopy() {
  const dlg = document.createElement('dialog'); dlg.className = 'copy-dlg';
  const last = (() => { try { return JSON.parse(localStorage.getItem(CLIP))?.groups; } catch { return null; } })() || DEFAULT_GROUPS;
  dlg.innerHTML = `<form method="dialog"><h3>Salin setting</h3><p class="dim small">Tanda apa yang nak disalin. Lepas tu buka gambar lain dan tekan Tampal.</p>
    <div class="copy-groups">${GROUPS.map(g => `<label class="check"><input type="checkbox" value="${g.id}" ${last.includes(g.id) ? 'checked' : ''}> ${g.label}</label>`).join('')}</div>
    <p class="dim small">Halation, Motion Blur, mask dan tompok disalin pada kedudukan yang sama seperti gambar ni. AI Fill khas untuk satu gambar, tak disalin.</p>
    <div class="two"><button type="button" id="cp-all" class="outline">Tanda semua</button><button type="button" id="cp-none" class="outline">Kosongkan</button></div>
    <div class="two"><button value="cancel" class="outline">Batal</button><button value="ok" class="primary">Salin pilihan</button></div></form>`;
  document.body.append(dlg);
  const boxes = () => [...dlg.querySelectorAll('input[type=checkbox]')];
  dlg.querySelector('#cp-all').onclick = () => boxes().forEach(b => (b.checked = true));
  dlg.querySelector('#cp-none').onclick = () => boxes().forEach(b => (b.checked = false));
  dlg.onclose = () => {
    if (dlg.returnValue === 'ok' && S) {
      const groups = boxes().filter(b => b.checked).map(b => b.value);
      if (groups.length) {
        const snip = pickSettings(S.recipe, groups);
        localStorage.setItem(CLIP, JSON.stringify(snip));
        clipboard = snip; $('#lp-paste').disabled = false; $('#film-paste').disabled = false;
        toast(`Disalin: ${describeGroups(groups)}. Tahan gambar lain dengan Ctrl + klik di bawah, kemudian Tampal.`);
      }
    }
    dlg.remove();
  };
  dlg.showModal();
}
let clipboard = null;

// Ctrl + C: copy at once with the groups ticked last time
export function quickCopy() {
  if (!S) return;
  const groups = (() => { try { return JSON.parse(localStorage.getItem(CLIP))?.groups; } catch { return null; } })() || DEFAULT_GROUPS;
  const snip = pickSettings(S.recipe, groups);
  localStorage.setItem(CLIP, JSON.stringify(snip));
  clipboard = snip; $('#lp-paste').disabled = false; $('#film-paste').disabled = false;
  toast(`Disalin: ${describeGroups(groups)}`);
}
// Tampal: this photo, and every photo held with Ctrl / Shift in the filmstrip
export async function pasteSettings() {
  if (!clipboard || !S) return toast('Belum ada setting yang disalin. Tekan Salin… (atau Ctrl + C) dulu.', { error: true });
  const others = [...selected].filter(x => x !== S.id && photos.has(x)), snip = clipboard;
  await api.applySnippet(snip);
  if (others.length) {
    const skin = snip.groups.includes('skin');
    await applyDirect({ title: 'Tampal setting', ids: others, make: async (id, r) => { const out = applySettings(r, snip); if (skin && !out.faces) out.faces = await ensureFaces(id); return out; } });
  } else toast(`Ditampal: ${describeGroups(snip.groups)}`);
}
const pasteLabel = n => { const b = $('#film-paste'); if (b) b.textContent = n ? `Tampal ke ${n + 1} gambar` : 'Tampal'; };

export function wireLeft(state, a) {
  S = state; api = a;
  try { clipboard = JSON.parse(localStorage.getItem(CLIP)); } catch { clipboard = null; }
  $('#lp-paste').disabled = !clipboard; $('#film-paste').disabled = !clipboard;
  $('#film-copy').onclick = openCopy; $('#film-paste').onclick = pasteSettings;
  document.addEventListener('film-selection', e => pasteLabel(e.detail));
  $('#lp-preset-add').onclick = savePreset;
  $('#lp-folder-add').onclick = async () => { const n = (await ask('Nama folder preset baru (contoh: Wedding Hangat):'))?.trim(); if (n) { addFolder(n); renderPresets(); toast(`Folder "${n}" dibuat.`); } };
  $('#lp-preset-import').onclick = () => $('#lp-import-file').click();
  $('#lp-import-file').onchange = async e => { const files = [...e.target.files]; e.target.value = ''; if (files.length) { await importPresetFiles(files); renderPresets(); } };
  $('#lp-copy').onclick = openCopy;
  $('#lp-paste').onclick = pasteSettings;
  $('#lp-snap-add').onclick = async e => {
    e.preventDefault(); e.stopPropagation();
    const list = (await getKv(snapKey(S.id))) || [];
    const name = (await ask('Nama snapshot:', `Snapshot ${list.length + 1}`))?.trim(); if (!name) return;
    const { faces, ...recipe } = api.clone(S.recipe);
    list.push({ name, recipe, at: Date.now() }); await setKv(snapKey(S.id), list);
    $('#lp-snap-add').closest('details').open = true;
    renderSnaps();
  };
  document.querySelector('.nav-zoom').onclick = e => {
    const b = e.target.closest('[data-z]'); if (!b) return;
    for (const x of b.parentElement.children) x.classList.toggle('on', x === b);
    api.zoomTo(b.dataset.z);
  };
  $('#ed-nav').onclick = e => { // click the navigator: centre the view there
    const stage = $('#ed-canvas').closest('.stage'), r = e.currentTarget.getBoundingClientRect(), cv = $('#ed-canvas');
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    stage.scrollLeft = fx * cv.offsetWidth - stage.clientWidth / 2; stage.scrollTop = fy * cv.offsetHeight - stage.clientHeight / 2;
    drawNavigator();
  };
  const stg = $('#ed-canvas').closest('.stage'); stg.addEventListener('scroll', drawNavigator, { passive: true }); stg.addEventListener('zoomed', drawNavigator);
  refreshLeft();
}
document.addEventListener('presets-changed', () => { if (S && $('#lp-presets')?.isConnected) renderPresets(); });
export function refreshLeft() { if (!S || !$('#lp-hist')) return; renderHistory(); renderPresets(); renderSnaps(); }
export const refreshHistory = () => S && renderHistory();
