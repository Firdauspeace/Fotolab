import { $ } from './ui.js';
import { photos, visibleIds, selected, handleTileClick, setRating, setRecipe, setKeywords } from './library.js';

let activeId, start = 0;
const urls = new Map();
const pageSize = 40;

function pageButton(direction) {
  const button = document.createElement('button');
  button.textContent = direction < 0 ? '‹' : '›';
  button.title = direction < 0 ? 'Sebelumnya' : 'Seterusnya';
  button.onclick = () => {
    start = Math.max(0, start + direction * pageSize);
    renderFilm(visibleIds(), false);
    $('#lib-film').scrollLeft = 0;
  };
  return button;
}

function renderFilm(ids, follow) {
  const strip = $('#lib-film'), index = ids.indexOf(activeId);
  if (follow && index >= 0) start = Math.floor(index / pageSize) * pageSize;
  if (start >= ids.length) start = 0;
  const page = ids.slice(start, start + pageSize);
  const keep = new Set(page);
  if (activeId) keep.add(activeId);
  for (const [id, url] of urls) if (!keep.has(id)) {
    URL.revokeObjectURL(url);
    urls.delete(id);
  }
  for (const id of keep) if (!urls.has(id)) urls.set(id, URL.createObjectURL(photos.get(id).thumb));
  const buttons = page.map(id => {
    const button = document.createElement('button'), image = new Image();
    image.src = urls.get(id);
    image.alt = button.title = photos.get(id).name;
    button.classList.toggle('on', selected.has(id));
    button.append(image);
    button.onclick = e => {
      const tile = document.querySelector('#grid [data-id="' + CSS.escape(id) + '"]');
      if (!tile) return;
      handleTileClick({ target: tile, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey });
      tile.scrollIntoView({ block: 'nearest' });
    };
    return button;
  });
  if (start) buttons.unshift(pageButton(-1));
  if (start + pageSize < ids.length) buttons.push(pageButton(1));
  strip.replaceChildren(...buttons);
  if (follow) strip.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function refreshInspector(p) {
  activeId = p?.id;
  const ids = visibleIds();
  renderFilm(ids, true);
  const preview = $('#lib-preview');
  preview.hidden = !ids.length;
  const url = urls.get(activeId || ids[start]);
  if (url && preview.src !== url) preview.src = url;
  $('#info-empty').hidden = !!p;
  if (!p) return;
  $('#lib-keywords').value = p.keywords || '';
  $('#lib-rating').value = p.rating || 0;
  $('#lib-light').value = p.recipe.develop?.exposure || 0;
  $('#lib-light-value').value = $('#lib-light').value;
}

export function wireInspector() {
  $('#lib-edit').onclick = () => $('#nav-editor').click();
  $('#lib-keywords').onchange = e => setKeywords(activeId, e.target.value);
  $('#lib-rating').onchange = e => setRating([activeId], +e.target.value);
  $('#lib-light').oninput = e => { $('#lib-light-value').value = e.target.value; };
  $('#lib-light').onchange = e => {
    const p = photos.get(activeId);
    if (p) setRecipe(p.id, { ...p.recipe, develop: { ...p.recipe.develop, exposure: +e.target.value } });
  };
}
