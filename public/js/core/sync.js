// Which parts of an edit are copied to other photos (Sync, presets of your own). Pure.
import { DEVELOP_DEFAULTS, isDefaultDevelop } from './develop-raw.js';
import { isExpand } from './frame.js';

export const GROUPS = [
  { id: 'light', label: 'Cahaya', develop: ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks'] },
  { id: 'wb', label: 'White balance', develop: ['temp', 'tint'] },
  { id: 'color', label: 'Warna', develop: ['vibrance', 'saturation', 'bw'] },
  { id: 'mixer', label: 'Pencampur & grading', develop: ['hsl', 'grading'] },
  { id: 'effects', label: 'Kesan', develop: ['texture', 'clarity', 'dehaze', 'pvignette', 'grain', 'grainSize'] },
  { id: 'detail', label: 'Detail', develop: ['sharpen', 'noise', 'colorNoise'] },
  { id: 'lens', label: 'Lensa & optik', develop: ['distortion', 'vignette', 'ca', 'defringe'] },
  { id: 'geometry', label: 'Geometri', develop: ['perspV', 'perspH'] },
  { id: 'look', label: 'Preset warna' },
  { id: 'skin', label: 'Retouch kulit' },
  { id: 'crop', label: 'Crop & luruskan' },
  { id: 'layers', label: 'Layer (logo, teks)' },
];
export const DEFAULT_GROUPS = ['light', 'wb', 'color', 'mixer', 'effects', 'detail', 'look'];
const byId = Object.fromEntries(GROUPS.map(g => [g.id, g]));
export const describeGroups = ids => GROUPS.filter(g => ids.includes(g.id)).map(g => g.label).join(', ');
const copy = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
const copyLayer = l => ({ ...l }); // blobs (images) are shared, not cloned

// recipe + ticked groups -> snippet {groups, ...values}
export function pickSettings(recipe, groups) {
  const s = { groups: [...groups] };
  const dev = recipe.develop || DEVELOP_DEFAULTS;
  for (const id of groups) {
    const g = byId[id]; if (!g) continue;
    if (g.develop) { s.develop ??= {}; for (const k of g.develop) s.develop[k] = dev[k] && typeof dev[k] === 'object' ? JSON.parse(JSON.stringify(dev[k])) : dev[k] || (k === 'hsl' || k === 'grading' ? null : 0); }
    if (id === 'look') Object.assign(s, { presetId: recipe.presetId ?? null, amount: recipe.amount ?? 1, adjustments: copy(recipe.adjustments ?? null) });
    if (id === 'skin') { s.retouch = copy(recipe.retouch ?? null); if (s.retouch) delete s.retouch.people; } // faces differ per photo: shared values only
    if (id === 'crop') {
      const f = recipe.frame && !isExpand(recipe.frame) ? { ...recipe.frame } : null;
      Object.assign(s, { frame: f, rotate: recipe.rotate || 0 });
    }
    if (id === 'layers') s.layers = (recipe.layers || []).filter(l => l.kind !== 'base').map(copyLayer);
  }
  return s;
}

// target recipe + snippet -> new recipe (target not changed). Only the snippet's groups are touched.
export function applySettings(recipe, snip) {
  const out = { ...recipe };
  const has = id => snip.groups.includes(id);
  if (snip.develop) {
    const d = { ...DEVELOP_DEFAULTS, ...(recipe.develop || {}), ...snip.develop };
    out.develop = isDefaultDevelop(d) ? null : d;
  }
  if (has('look')) Object.assign(out, { presetId: snip.presetId ?? null, amount: snip.amount ?? 1, adjustments: copy(snip.adjustments ?? null) });
  if (has('skin')) out.retouch = copy(snip.retouch ?? null);
  if (has('crop')) {
    out.frame = snip.frame ? { ...snip.frame } : null; out.rotate = snip.rotate || 0;
    if (out.expand) delete out.expand;
  }
  if (has('layers')) {
    // same layer id = the same logo synced again: replaced, not doubled. The target's own layers stay.
    const add = (snip.layers || []).map(copyLayer), ids = new Set(add.map(l => l.id));
    out.layers = [...(recipe.layers || []).filter(l => !ids.has(l.id)), ...add];
    if (!out.layers.length) out.layers = null;
  }
  return out;
}
