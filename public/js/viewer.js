// Large view of one photo: ← → through what the grid shows, Sebelum / Selepas, Edit, Esc.
import { $ } from './ui.js';
import { icon } from './icons.js';
import { photos, visibleIds } from './library.js';
import { getPhoto } from './store.js';
import { decode, renderRecipe } from './render-browser.js';
import { defaultRecipe } from './core/render.js';
import { formatInfo } from './core/exif.js';
import { isEdited } from './core/edited.js';

const SIDE = 1800;
let dlg = null, cur = null, before = false, seq = 0, onEdit = null;

function build() {
  dlg = document.createElement('dialog');
  dlg.id = 'viewer';
  dlg.innerHTML = `
    <div class="vw-top"><b id="vw-name"></b><span id="vw-info" class="dim"></span><span class="grow"></span>
      <div class="seg"><button id="vw-before">Sebelum</button><button id="vw-after" class="on">Selepas</button></div>
      <button id="vw-edit" class="primary">${icon('pencil')} Edit</button>
      <button id="vw-x" class="icon-btn" aria-label="Tutup">${icon('x')}</button></div>
    <div class="vw-stage"><button id="vw-prev" class="vw-nav" aria-label="Sebelumnya">${icon('chevron-left')}</button>
      <canvas id="vw-canvas"></canvas><span class="tag" id="vw-tag">SELEPAS</span>
      <button id="vw-next" class="vw-nav" aria-label="Seterusnya">${icon('chevron-right')}</button></div>
    <div class="vw-bottom dim"><span id="vw-pos"></span> · ← → tukar gambar · tahan \\ untuk Sebelum · Esc tutup</div>`;
  document.body.append(dlg);
  $('#vw-x').onclick = () => dlg.close();
  $('#vw-prev').onclick = () => step(-1);
  $('#vw-next').onclick = () => step(1);
  $('#vw-before').onclick = () => setBefore(true);
  $('#vw-after').onclick = () => setBefore(false);
  $('#vw-edit').onclick = () => { const id = cur; dlg.close(); onEdit?.(id); };
  dlg.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if (e.key === '\\' && !e.repeat) setBefore(true);
    else if (e.key === 'Enter') $('#vw-edit').click();
  });
  dlg.addEventListener('keyup', e => { if (e.key === '\\') setBefore(false); });
}

function setBefore(on) {
  before = on;
  $('#vw-before').classList.toggle('on', on); $('#vw-after').classList.toggle('on', !on);
  $('#vw-tag').textContent = on ? 'SEBELUM' : 'SELEPAS';
  show(cur);
}
function step(d) {
  const ids = visibleIds(), i = ids.indexOf(cur);
  const next = ids[i + d]; if (next) show(next);
}

async function show(id) {
  cur = id;
  const my = ++seq, p = photos.get(id), ids = visibleIds(), i = ids.indexOf(id);
  $('#vw-name').textContent = p.name;
  const f = formatInfo(p.meta);
  $('#vw-info').textContent = [f.camera, f.exposure].filter(x => x !== '–').join(' · ') + (isEdited(p.recipe) ? '  ·  Dah edit' : '  ·  Belum edit');
  $('#vw-pos').textContent = `${i + 1} / ${ids.length}`;
  $('#vw-prev').disabled = i <= 0; $('#vw-next').disabled = i < 0 || i >= ids.length - 1;
  const cv = $('#vw-canvas'); cv.dataset.busy = '1';
  const full = await getPhoto(id); if (my !== seq || !full) return;
  const bmp = await decode(full.blob);
  try {
    const out = await renderRecipe(bmp, before ? defaultRecipe() : full.recipe, SIDE);
    if (my !== seq) return;
    cv.width = out.width; cv.height = out.height;
    cv.getContext('2d').drawImage(out, 0, 0);
    cv.dataset.busy = '0';
  } finally { bmp.close(); }
}

export function openViewer(id, { edit } = {}) {
  if (!photos.has(id)) return;
  if (!dlg) build();
  onEdit = edit;
  before = false; $('#vw-before').classList.remove('on'); $('#vw-after').classList.add('on'); $('#vw-tag').textContent = 'SELEPAS';
  dlg.showModal();
  show(id);
}
