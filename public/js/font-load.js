// Loads a bundled font (by id) into the page or worker, once, so canvas text can use it.
import { FONTS, FONT_LIST, CATS } from './core/fonts.js';
const loaded = new Map();
export function ensureFont(id) {
  const f = FONTS[id] ?? FONTS.serif;
  if (!loaded.has(f.id)) loaded.set(f.id, (async () => {
    const face = new FontFace(f.family, `url(${f.url})`, { weight: f.weight });
    await face.load();
    (self.document?.fonts ?? self.fonts).add(face);
  })().catch(e => { loaded.delete(f.id); console.warn('font:', f.name, e); }));
  return loaded.get(f.id);
}
export const fontCss = (t, px) => { const f = FONTS[t.font] ?? FONTS.serif; return `${f.weight} ${px}px "${f.family}", serif`; };

// Page only: CSS faces for the font picker previews (they load lazily as the list scrolls into view).
let previews = false;
export function injectFontPreviews() {
  if (previews || !self.document) return; previews = true;
  document.head.append(Object.assign(document.createElement('style'), {
    textContent: FONT_LIST.map(f => `@font-face{font-family:'FLP ${f.name}';src:url(${f.url}) format('woff2');font-weight:${f.weight};font-display:swap}`).join(''),
  }));
}
export const fontPickerHtml = (catId, gridId) =>
  `<div class="seg font-cat" id="${catId}"><button data-cat="" class="on">Semua</button>${Object.entries(CATS).map(([k, l]) => `<button data-cat="${k}">${l}</button>`).join('')}</div>
   <div class="font-grid" id="${gridId}">${FONT_LIST.map(f => `<button data-f="${f.id}" data-cat="${f.cat}" title="${f.name}" style="font-family:'FLP ${f.name}';font-weight:${f.weight}">${f.name}</button>`).join('')}</div>`;
export function wireFontCats(cat, grid) {
  cat.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    for (const x of cat.children) x.classList.toggle('on', x === b);
    for (const x of grid.children) x.hidden = !!b.dataset.cat && x.dataset.cat !== b.dataset.cat;
  };
}
