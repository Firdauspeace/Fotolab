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
      <span class="vw-zoom"><button id="vw-zout" class="outline" aria-label="Kecilkan">−</button><button id="vw-zfit" class="outline" title="Muat skrin">Muat</button><button id="vw-zin" class="outline" aria-label="Besarkan">+</button></span>
      <div class="seg"><button id="vw-before">Sebelum</button><button id="vw-after" class="on">Selepas</button></div>
      <button id="vw-edit" class="primary">${icon('pencil')} Edit</button>
      <button id="vw-x" class="icon-btn" aria-label="Tutup">${icon('x')}</button></div>
    <div class="vw-stage"><button id="vw-prev" class="vw-nav" aria-label="Sebelumnya">${icon('chevron-left')}</button>
      <canvas id="vw-canvas"></canvas><span class="tag" id="vw-tag">SELEPAS</span>
      <button id="vw-next" class="vw-nav" aria-label="Seterusnya">${icon('chevron-right')}</button></div>
    <div class="vw-bottom dim"><span id="vw-pos"></span> · ← → tukar gambar · scroll untuk zoom, seret untuk alih, klik dua kali 100% · tahan \\ untuk Sebelum · Esc tutup</div>`;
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
  // zoom: scroll, buttons, double-click (100% of the picture / fit); drag to move when zoomed
  const stage = dlg.querySelector('.vw-stage'), cv = $('#vw-canvas');
  stage.addEventListener('wheel', e => { e.preventDefault(); zoomAt(view.z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e); }, { passive: false });
  $('#vw-zin').onclick = () => zoomAt(view.z * 1.4);
  $('#vw-zout').onclick = () => zoomAt(view.z / 1.4);
  $('#vw-zfit').onclick = () => setView(1, 0, 0);
  cv.ondblclick = e => (view.z > 1.01 ? setView(1, 0, 0) : zoomAt(cv.width / cv.getBoundingClientRect().width, e));
  let drag = null;
  cv.onpointerdown = e => { if (view.z <= 1) return; drag = { x: e.clientX - view.x, y: e.clientY - view.y }; cv.setPointerCapture(e.pointerId); cv.classList.add('grabbing'); };
  cv.onpointermove = e => { if (drag) setView(view.z, e.clientX - drag.x, e.clientY - drag.y); };
  cv.onpointerup = cv.onpointercancel = () => { drag = null; cv.classList.remove('grabbing'); };
}
const view = { z: 1, x: 0, y: 0 };
function setView(z, x, y) {
  view.z = Math.max(1, Math.min(8, z)); if (view.z === 1) { x = 0; y = 0; }
  view.x = x; view.y = y;
  const cv = $('#vw-canvas'); cv.style.transform = `translate(${x}px, ${y}px) scale(${view.z})`;
  cv.classList.toggle('zoomed', view.z > 1);
  $('#vw-zfit').textContent = view.z > 1 ? `${Math.round(view.z * 100)}%` : 'Muat';
}
// zoom keeping the point under the pointer (or the centre) still
function zoomAt(z, e) {
  const cv = $('#vw-canvas'), r = cv.getBoundingClientRect(), nz = Math.max(1, Math.min(8, z));
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2, px = e?.clientX ?? cx, py = e?.clientY ?? cy;
  const k = nz / view.z;
  setView(nz, view.x + (px - cx) * (1 - k), view.y + (py - cy) * (1 - k));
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
  if (cur !== id) setView(1, 0, 0);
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
