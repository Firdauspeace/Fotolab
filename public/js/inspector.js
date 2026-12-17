import { changesFor, updatedRecipes, quickValues, neighbour } from "./core/quick-adjust.js";
import { $, toast } from './ui.js';
import { photos, visibleIds, selected, handleTileClick, setRating, setRecipes, setKeywords } from './library.js';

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
  $('#lib-edit').hidden = !p;
  $('#lib-apply').textContent = `Apply ke semua (${ids.length})`;
  if (!p) return;
  $('#lib-keywords').value = p.keywords || '';
  $('#lib-rating').value = p.rating || 0;
  const { exposure, contrast, temp } = quickValues(p.recipe);
  display('light', exposure);
  display('contrast', contrast);
  display('warm', Math.max(0, temp));
  display('cool', Math.max(0, -temp));
}

const controls = { light: 'exposure', contrast: 'contrast', warm: 'temp', cool: 'temp' };
const undo = [], redo = [];
let saving = false;

function display(name, value) {
  $('#lib-' + name).value = value;
  $('#lib-' + name + '-value').value = value;
}

function updateButtons() {
  $('#lib-undo').disabled = saving || !undo.length;
  $('#lib-redo').disabled = saving || !redo.length;
  $('#lib-apply').disabled = saving;
  for (const name of Object.keys(controls)) $('#lib-' + name).disabled = saving;
}

async function save(changes, from) {
  if (saving || !changes?.size) return;
  const focused = document.activeElement;
  saving = true;
  updateButtons();
  try {
    const map = updatedRecipes(photos, changes, from === undo);
    if (map.size) await setRecipes(map);
    if (from) from.pop();
    else redo.length = 0;
    if (map.size) (from === undo ? redo : undo).push(changes);
    if (undo.length > 50) undo.shift();
  } catch (error) {
    console.error(error);
    refreshInspector(photos.get(activeId));
    toast('Gagal simpan pelarasan.', { error: true });
  } finally {
    saving = false;
    updateButtons();
    if (focused?.matches('#photo-info input[type=range]') && document.activeElement === document.body) {
      focused.focus({ preventScroll: true });
    }
  }
}

function photoKeys(e) {
  if (e.defaultPrevented || e.altKey || $('#view-photos').hidden || !$('#editor').hidden ||
      document.querySelector('dialog[open]') || e.target.isContentEditable ||
      e.target.matches('textarea, select, input:not([type=range])')) return;
  if (e.ctrlKey || e.metaKey) {
    const key = e.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    e.preventDefault();
    const stack = key === 'y' || e.shiftKey ? redo : undo;
    save(stack.at(-1), stack);
    return;
  }
  if (!e.key.startsWith('Arrow') || e.target.matches('input')) return;
  const tiles = [...document.querySelectorAll('#grid .tile:not([hidden])')];
  const tile = neighbour(tiles, tiles.findIndex(t => selected.has(t.dataset.id)), e.key);
  e.preventDefault();
  if (!tile) return;
  handleTileClick({ target: tile });
  tile.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function wireInspector() {
  $('#lib-edit').onclick = () => $('#nav-editor').click();
  $('#lib-keywords').onchange = e => setKeywords(activeId, e.target.value);
  $('#lib-rating').onchange = e => setRating([activeId], +e.target.value);
  for (const [name, key] of Object.entries(controls)) {
    const input = $('#lib-' + name);
    input.oninput = () => {
      display(name, input.value);
      if (key === 'temp') display(name === 'warm' ? 'cool' : 'warm', 0);
    };
    input.onchange = () => {
      if (activeId) save(changesFor(photos, [activeId], { [key]: +input.value * (name === 'cool' ? -1 : 1) }));
    };
  }
  $('#lib-apply').onclick = () => {
    if (activeId) save(changesFor(photos, visibleIds(), quickValues(photos.get(activeId).recipe)));
  };
  $('#lib-undo').onclick = () => save(undo.at(-1), undo);
  $('#lib-redo').onclick = () => save(redo.at(-1), redo);
  document.addEventListener('keydown', photoKeys);
}
