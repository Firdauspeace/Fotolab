// How the photo grid is ordered and split into groups (with a header each).
import { cameraName } from './exif.js';

export const SORTS = [['import', 'Ikut import'], ['time', 'Masa diambil'], ['folder', 'Folder'], ['camera', 'Kamera'], ['scene', 'Babak']];
const NONE = 'Tanpa maklumat';
const DAYS = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];
const MONTHS = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];
const SCENE_GAP = 20 * 60 * 1000;
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
const dayLabel = t => { const d = new Date(t); return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
export const whenLabel = t => (t == null ? '–' : `${dayLabel(t)} · ${hm(t)}`);
const byTime = (a, b) => (a.time ?? Infinity) - (b.time ?? Infinity) || (a.added ?? 0) - (b.added ?? 0);

// list: [{id, time, added, meta, source}] -> [{key, label|null, ids}]
export function groupPhotos(list, mode) {
  if (!list.length) return [];
  if (mode === 'import' || !mode) return [{ key: 'all', label: null, ids: [...list].sort((a, b) => (a.added ?? 0) - (b.added ?? 0)).map(p => p.id) }];
  const sorted = [...list].sort(byTime);
  const dated = sorted.filter(p => p.time != null), undated = sorted.filter(p => p.time == null);
  const out = [];
  const push = (key, label, p) => { const last = out[out.length - 1]; if (last?.key === key) last.ids.push(p.id); else out.push({ key, label, ids: [p.id] }); };
  if (mode === 'time') {
    for (const p of dated) push(dayLabel(p.time), dayLabel(p.time), p);
  } else if (mode === 'scene') {
    let n = 0, prev = null, first = null;
    for (const p of dated) {
      if (prev == null || p.time - prev > SCENE_GAP) { n++; first = p.time; }
      push(`s${n}`, null, p); out[out.length - 1].span = [first, p.time];
      prev = p.time;
    }
    out.forEach((g, i) => { const [a, b] = g.span; g.label = `Babak ${i + 1} · ${hm(a)}${hm(b) !== hm(a) ? `–${hm(b)}` : ''}`; delete g.span; });
  } else {
    const keyOf = mode === 'folder' ? p => p.source?.folder || null : p => cameraName(p.meta?.make, p.meta?.model);
    const groups = new Map();
    for (const p of sorted) { const k = keyOf(p) || NONE; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p.id); }
    const keys = [...groups.keys()].filter(k => k !== NONE).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    if (groups.has(NONE)) keys.push(NONE);
    return keys.map(k => ({ key: k, label: k, ids: groups.get(k) }));
  }
  if (undated.length) out.push({ key: NONE, label: NONE, ids: undated.map(p => p.id) });
  return out;
}

// Library search: words must all match the file name or the date taken (e.g. "IMG_12", "12 Dis", "2026-12-12", "Sabtu").
export function matchesSearch(p, query) {
  const words = String(query || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const d = p.time != null ? new Date(p.time) : null;
  const iso = d ? d.toISOString().slice(0, 10) : '';
  const hay = [p.name, p.keywords || '', d ? whenLabel(p.time) : '', iso, iso.split('-').reverse().join('/'), iso.split('-').reverse().join('.')].join(' ').toLowerCase();
  return words.every(w => hay.includes(w));
}
