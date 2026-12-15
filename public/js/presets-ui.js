import { looks } from './render-browser.js';
import { parseCube, applyLut } from './core/lut.js';
import { parseXmp } from './core/xmp.js';
import { developToLut } from './core/develop.js';
import { putPreset, listPresets, deletePreset } from './store.js';
import { developImageData } from './core/develop-raw.js';
import { $, toast } from './ui.js';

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
  if (p.id && p.kind !== 'studio') {
    const del = document.createElement('button');
    del.className = 'del danger'; del.setAttribute('aria-label', `Buang preset ${p.name}`); del.textContent = '✕';
    del.onclick = () => removePreset(p);
    wrap.append(del);
  }
  return wrap;
}

function renderCards() {
  $('#preset-list').replaceChildren(card({ id: '', name: 'Tiada preset', kind: 'none', lut: null }), ...presets.map(card));
}

export async function refreshPresets(selectId) {
  presets = (await listPresets()).sort((a, b) => a.name.localeCompare(b.name));
  presets.push(...looks);
  if (selectId !== undefined) selected = selectId;
  if (!presets.some(p => p.id === selected)) selected = '';
  renderCards();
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
export async function saveUserPreset(name, snippet) {
  const preset = { id: crypto.randomUUID(), name, kind: 'user', snippet, lut: null, unsupported: [] };
  await putPreset(preset);
  await refreshPresets();
  return preset;
}

async function removePreset(p) {
  if (!confirm(`Buang preset "${p.name}"?`)) return;
  await deletePreset(p.id);
  await refreshPresets(selected === p.id ? '' : undefined);
}

export const presetName = id => presets.find(p => p.id === id)?.name;
