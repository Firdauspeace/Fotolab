import { parseCube } from './core/lut.js';
import { parseXmp } from './core/xmp.js';
import { developToLut } from './core/develop.js';
import { putPreset, listPresets, deletePreset } from './store.js';
import { $, toast } from './ui.js';

export let presets = [];

export async function refreshPresets(selectId) {
  presets = (await listPresets()).sort((a, b) => a.name.localeCompare(b.name));
  const sel = $('#preset-select'), keep = selectId ?? sel.value;
  sel.replaceChildren(new Option('Tiada preset', ''), ...presets.map(p => new Option(p.name, p.id)));
  sel.value = presets.some(p => p.id === keep) ? keep : '';
  $('#btn-del-preset').disabled = !sel.value;
}

export async function importPresetFiles(files) {
  let last = null;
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
  await refreshPresets(last ?? undefined);
}

export async function removeSelectedPreset() {
  const id = $('#preset-select').value;
  const p = presets.find(x => x.id === id);
  if (!p || !confirm(`Buang preset "${p.name}"?`)) return;
  await deletePreset(id);
  await refreshPresets('');
}

export const presetName = id => presets.find(p => p.id === id)?.name;
