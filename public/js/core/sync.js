// Which parts of an edit are copied to other photos (Sync, presets of your own). Pure.
import { DEVELOP_DEFAULTS, isDefaultDevelop } from './develop-raw.js';
import { isExpand } from './frame.js';

export const GROUPS = [
  { id: 'light', label: 'Cahaya', develop: ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks'] },
  { id: 'wb', label: 'White balance', develop: ['temp', 'tint'] },
  { id: 'color', label: 'Warna', develop: ['vibrance', 'saturation', 'bw'] },
  { id: 'mixer', label: 'Pencampur & grading', develop: ['hsl', 'grading'] },
  { id: 'effects', label: 'Kesan', develop: ['texture', 'clarity', 'dehaze', 'pvignette', 'grain', 'grainSize', 'lensBlur'] },
  { id: 'detail', label: 'Detail', develop: ['sharpen', 'noise', 'colorNoise'] },
  { id: 'lens', label: 'Lensa & optik', develop: ['distortion', 'vignette', 'ca', 'defringe'] },
  { id: 'geometry', label: 'Geometri', develop: ['perspV', 'perspH'] },
  { id: 'look', label: 'Preset warna' },
  { id: 'skin', label: 'Retouch kulit' },
  { id: 'brushfx', label: 'Halation & Motion Blur (berus)' },
  { id: 'masks', label: 'Mask (edit terpilih)' },
  { id: 'spots', label: 'Buang tompok & objek' },
  { id: 'crop', label: 'Crop, luruskan, putar & flip' },
  { id: 'layers', label: 'Layer (logo, teks)' },
];
export const DEFAULT_GROUPS = ['light', 'wb', 'color', 'mixer', 'effects', 'detail', 'look'];
const byId = Object.fromEntries(GROUPS.map(g => [g.id, g]));
export const describeGroups = ids => GROUPS.filter(g => ids.includes(g.id)).map(g => g.label).join(', ');
const copy = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
const copyLayer = l => ({ ...l }); // blobs (images) are shared, not cloned
// a mask / effect brush: values are cloned, the picture parts (PNG blobs) are shared
const copyMask = m => ({ ...m, parts: (m.parts || []).map(q => ({ ...q })), adjust: m.adjust ? { ...m.adjust } : m.adjust, effect: m.effect ? { ...m.effect } : m.effect });
const isFx = m => !!m.effect;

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
      Object.assign(s, { frame: f, rotate: recipe.rotate || 0, orient: recipe.orient || 0, flip: copy(recipe.flip ?? null) });
    }
    if (id === 'brushfx') s.brushfx = (recipe.masks || []).filter(isFx).map(copyMask);
    if (id === 'masks') s.maskList = (recipe.masks || []).filter(m => !isFx(m)).map(copyMask);
    if (id === 'spots') Object.assign(s, { heals: copy(recipe.heals ?? null), removes: copy(recipe.removes ?? null) });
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
    const o = snip.orient || 0, fl = snip.flip ?? null;
    if (o !== (recipe.orient || 0) || JSON.stringify(fl) !== JSON.stringify(recipe.flip ?? null)) {
      out.orient = o || undefined; out.flip = fl || undefined; // turned differently: what was drawn on the old picture no longer fits
      delete out.fills; delete out.faces;
      if (!has('masks') && !has('brushfx')) out.masks = null;
      if (!has('spots')) { out.heals = null; out.removes = null; }
    }
  }
  // same id = the same mask pasted again: replaced, not doubled. The target's own masks stay.
  for (const [id, list, mine] of [['brushfx', snip.brushfx, isFx], ['masks', snip.maskList, m => !isFx(m)]]) {
    if (!has(id)) continue;
    const add = (list || []).map(copyMask), ids = new Set(add.map(m => m.id));
    out.masks = [...(out.masks || recipe.masks || []).filter(m => !ids.has(m.id)), ...add];
    if (!out.masks.length) out.masks = null;
  }
  if (has('spots')) { out.heals = copy(snip.heals ?? null); out.removes = copy(snip.removes ?? null); }
  if (has('layers')) {
    // same layer id = the same logo synced again: replaced, not doubled. The target's own layers stay.
    const add = (snip.layers || []).map(copyLayer), ids = new Set(add.map(l => l.id));
    out.layers = [...(recipe.layers || []).filter(l => !ids.has(l.id)), ...add];
    if (!out.layers.length) out.layers = null;
  }
  return out;
}
