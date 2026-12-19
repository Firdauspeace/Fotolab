// Has this photo been edited at all? (Library filter "Dah edit" / "Belum edit", export checks.)
import { plainBase } from './layers.js';
import { isDefaultDevelop } from './develop-raw.js';

export function isEdited(r) {
  if (!r) return false;
  if (r.presetId) return true;
  if (!isDefaultDevelop(r.develop)) return true;
  if (r.adjustments && Object.values(r.adjustments).some(Boolean)) return true;
  if (r.retouch?.smooth > 0) return true;
  if (r.fills?.length) return true;
  if (r.masks?.some(m => !m.hidden && m.effect?.strength && m.effect.reach && m.parts.some(p => p.png || p.type !== 'brush'))) return true;
  if (r.frame || r.rotate) return true;
  if ((r.layers || []).some(l => !plainBase(l))) return true;
  return false;
}
