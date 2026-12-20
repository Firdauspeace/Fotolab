import { looks } from './render-browser.js';
import { parseCube, applyLut } from './core/lut.js';
import { parseXmp } from './core/xmp.js';
import { developToLut } from './core/develop.js';
import { putPreset, listPresets, deletePreset } from './store.js';
import { developImageData } from './core/develop-raw.js';
import { $, toast, ask } from './ui.js';

export let presets = [];
let selected = '';
export const selectedPresetId = () => selected;

const SAMPLES = [[236, 208, 184], [158, 124, 100], [52, 44, 40]]; // highlight, skin mid, shadow
// What a preset does to three sample tones. Presets of your own: their Develop, then their colour preset.
export function previewPreset(p, img) {
  if (p.kind === 'user') {
    const s = p.snippet || {};
    if (s.develop) developImageData(img, s.develop);
    const look = s.presetId && presets.find(x => x.id === s.presetId)?.lut;
    if (look) applyLut(img, look, s.amount ?? 1);
  } else if (p.lut) applyLut(img, p.lut);
}
function strip(p) {
  const img = { width: 3, height: 1, data: new Uint8ClampedArray(SAMPLES.flatMap(c => [...c, 255])) };
  previewPreset(p, img);
  return [0, 1, 2].map(i => `rgb(${img.data[i * 4]},${img.data[i * 4 + 1]},${img.data[i * 4 + 2]})`);
}

function card(p) {
  const wrap = document.createElement('div');
  wrap.className = 'preset-card' + (selected === p.id ? ' on' : '');
  const pick = document.createElement('button');
  pick.className = 'pick';
  pick.setAttribute('aria-pressed', String(selected === p.id));
  const st = document.createElement('span'); st.className = 'strip'; st.setAttribute('aria-hidden', 'true');
  for (const c of strip(p)) { const i = document.createElement('i'); i.style.background = c; st.append(i); }
  const meta = document.createElement('span'); meta.className = 'meta';
  const n = document.createElement('span'); n.className = 'pname'; n.textContent = p.name;
  const k = document.createElement('span'); k.className = 'kind'; k.textContent = p.kind === 'user' ? 'Preset saya' : p.kind === 'xmp' ? 'Lightroom .xmp' : p.kind === 'cube' ? 'LUT .cube' : p.kind === 'studio' ? 'FotoLab' : 'Warna asal';
  meta.append(n, k); pick.append(st, meta);
  pick.onclick = () => { selected = p.id; renderCards(); };
  wrap.append(pick);
  if (p.id && p.kind !== 'studio') { // move between folders: drag onto a folder, or the folder menu
    wrap.draggable = true;
    wrap.ondragstart = e => { e.dataTransfer.setData('text/x-fotolab-preset', p.id); e.dataTransfer.effectAllowed = 'move'; };
    const mv = document.createElement('select');
    mv.className = 'pmove'; mv.title = 'Pindah ke folder'; mv.setAttribute('aria-label', `Folder untuk ${p.name}`);
    mv.append(...folders().filter(f => f !== 'FotoLab').map(f => new Option(f, f)), new Option('+ Folder baru…', '__new'));
    mv.value = folderOf(p);
    mv.onchange = async () => { if (mv.value === '__new') { const n = (await ask('Nama folder baru:'))?.trim(); if (n) { addFolder(n); movePreset(p.id, n); } else mv.value = folderOf(p); } else movePreset(p.id, mv.value); };
    wrap.append(mv);
  }
  if (p.id) {
    const del = document.createElement('button');
    del.className = 'del danger'; del.setAttribute('aria-label', `Buang preset ${p.name}`); del.textContent = '✕';
    del.onclick = () => removePreset(p);
    wrap.append(del);
  }
  return wrap;
}

// ---- folders: FotoLab (built in), Diimport, Preset saya, and the owner's own; open/closed is remembered ----
const BASE = ['FotoLab', 'Diimport', 'Preset saya'];
const FKEY = 'fotolab.presetFolders', CKEY = 'fotolab.presetFoldersClosed';
const own = () => { try { return JSON.parse(localStorage.getItem(FKEY)) || []; } catch { return []; } };
const closed = () => new Set((() => { try { return JSON.parse(localStorage.getItem(CKEY)) || []; } catch { return []; } })());
export const folderOf = p => p.kind === 'studio' ? 'FotoLab' : p.folder || (p.kind === 'user' ? 'Preset saya' : 'Diimport');
let importTo = null; // folder a new import goes into (the one last opened)
export const folders = () => [...BASE, ...own().filter(f => !BASE.includes(f))];

export async function movePreset(id, folder) {
  const p = presets.find(x => x.id === id); if (!p || p.kind === 'studio') return;
  p.folder = folder; const { lut, ...rest } = p; await putPreset({ ...rest, lut });
  renderCards();
}
export function addFolder(name) {
  name = String(name || '').trim(); if (!name) return;
  if (!folders().includes(name)) localStorage.setItem(FKEY, JSON.stringify([...own(), name]));
  importTo = name; renderCards();
}
async function removeFolder(name) {
  const inside = presets.filter(p => folderOf(p) === name);
  if (!confirm(inside.length ? `Buang folder "${name}"? ${inside.length} preset di dalamnya dipindah ke Diimport.` : `Buang folder "${name}"?`)) return;
  for (const p of inside) { p.folder = undefined; await putPreset(p); }
  localStorage.setItem(FKEY, JSON.stringify(own().filter(f => f !== name)));
  if (importTo === name) importTo = null;
  renderCards();
}
async function renameFolder(name) {
  const to = (await ask('Nama baru folder:', name))?.trim(); if (!to || to === name || folders().includes(to)) return;
  for (const p of presets.filter(x => folderOf(x) === name)) { p.folder = to; await putPreset(p); }
  localStorage.setItem(FKEY, JSON.stringify(own().map(f => (f === name ? to : f))));
  if (importTo === name) importTo = to;
  renderCards();
}
function toggleFolder(name) {
  const c = closed(); c.has(name) ? c.delete(name) : c.add(name);
  localStorage.setItem(CKEY, JSON.stringify([...c]));
  if (!c.has(name)) importTo = name;
  renderCards();
}

function folderHead(name, n) {
  const h = document.createElement('div'), shut = closed().has(name), mine = !BASE.includes(name);
  h.className = 'pfolder' + (shut ? ' shut' : '') + (importTo === name ? ' target' : ''); h.dataset.folder = name;
  h.innerHTML = `<button class="pf-toggle" aria-expanded="${!shut}"><span class="chev">${shut ? '▸' : '▾'}</span><b></b><span class="n">${n}</span></button>${mine ? '<button class="pf-ren" title="Tukar nama">✎</button><button class="pf-del" title="Buang folder">✕</button>' : ''}`;
  h.querySelector('b').textContent = name;
  h.querySelector('.pf-toggle').onclick = () => toggleFolder(name);
  if (mine) { h.querySelector('.pf-ren').onclick = () => renameFolder(name); h.querySelector('.pf-del').onclick = () => removeFolder(name); }
  // drop a preset card on a folder to move it
  h.ondragover = e => { if (e.dataTransfer.types.includes('text/x-fotolab-preset') && name !== 'FotoLab') { e.preventDefault(); h.classList.add('drop'); } };
  h.ondragleave = () => h.classList.remove('drop');
  h.ondrop = e => { e.preventDefault(); h.classList.remove('drop'); movePreset(e.dataTransfer.getData('text/x-fotolab-preset'), name); };
  return h;
}

function renderCards() {
  const list = $('#preset-list'), shut = closed(), out = [card({ id: '', name: 'Tiada preset', kind: 'none', lut: null })];
  for (const f of folders()) {
    const inside = presets.filter(p => folderOf(p) === f);
    if (!inside.length && BASE.includes(f) && f !== 'Diimport') continue;
    out.push(folderHead(f, inside.length));
    if (!shut.has(f)) for (const p of inside) out.push(card(p));
  }
  list.replaceChildren(...out);
}

export async function refreshPresets(selectId) {
  presets = (await listPresets()).sort((a, b) => a.name.localeCompare(b.name));
  presets.push(...looks.filter(l => !hiddenLooks().has(l.id)));
  if (selectId !== undefined) selected = selectId;
  if (!presets.some(p => p.id === selected)) selected = '';
  renderCards();
  document.dispatchEvent(new Event('presets-changed'));
}

export async function importPresetFiles(files) {
  let last;
  for (const f of files) {
    try {
      const text = await f.text(), base = f.name.replace(/\.[^.]+$/, '');
      let preset;
      if (/\.cube$/i.test(f.name)) {
        const lut = parseCube(text);
        const title = text.match(/^\s*TITLE\s+"?([^"\r\n]+)"?/m)?.[1]?.trim();
        preset = { name: title || base, kind: 'cube', lut, unsupported: [] };
      } else if (/\.xmp$/i.test(f.name)) {
        const { name, settings, unsupported } = parseXmp(text);
        preset = { name: name === 'Preset' ? base : name, kind: 'xmp', lut: developToLut(settings), unsupported };
      } else throw new Error('Hanya fail .xmp atau .cube');
      preset.id = crypto.randomUUID();
      if (importTo && importTo !== 'FotoLab') preset.folder = importTo;
      await putPreset(preset);
      last = preset.id;
      toast(`Preset "${preset.name}" ditambah.` +
        (preset.unsupported.length ? ` Setting ni tak boleh ditiru: ${preset.unsupported.join(', ')}` : ''));
    } catch (e) {
      toast(`${f.name}: ${e.message}`, { error: true });
    }
  }
  await refreshPresets(last);
}

// Preset of your own: chosen setting groups of one photo (see core/sync.js).
export async function saveUserPreset(name, snippet, folder = 'Preset saya') {
  const preset = { id: crypto.randomUUID(), name, kind: 'user', snippet, lut: null, unsupported: [], folder };
  await putPreset(preset);
  await refreshPresets();
  return preset;
}

// Built-in FotoLab presets are hidden (they live in the app, not the catalog); your own and imported ones are deleted.
const HKEY = 'fotolab.hiddenLooks';
const hiddenLooks = () => new Set((() => { try { return JSON.parse(localStorage.getItem(HKEY)) || []; } catch { return []; } })());
export async function removePreset(p) {
  if (!p?.id) return false;
  if (!confirm(`Buang preset "${p.name}"?${p.kind === 'studio' ? ' Preset asal FotoLab ni disorok.' : ''}`)) return false;
  if (p.kind === 'studio') localStorage.setItem(HKEY, JSON.stringify([...hiddenLooks(), p.id]));
  else await deletePreset(p.id);
  await refreshPresets(selected === p.id ? '' : undefined);
  return true;
}
// Tetapan: bring the hidden FotoLab presets back
export const hasHiddenLooks = () => hiddenLooks().size > 0;
export async function restoreLooks() { localStorage.removeItem(HKEY); await refreshPresets(); }

export const presetName = id => presets.find(p => p.id === id)?.name;
