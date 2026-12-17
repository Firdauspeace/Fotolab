// Pilih tab: flag likely rejects, then keep / reject one photo at a time by keyboard.
import { $, toast, progress } from './ui.js';
import * as lib from './library.js';
import { getPhoto } from './store.js';
import { photoTime } from './core/exif.js';
import { cullLabels, suggest, LABELS, compareSet, bestPicks } from './core/cull.js';
import { analysePhoto } from './cull-analyse.js';

const CULL_V = 1;
const FILTERS = [
  ['all', 'Semua'], ['best', 'Terbaik (AI)'], ['kabur', LABELS.kabur], ['mata', LABELS.mata], ['berulang', LABELS.berulang],
  ['todo', 'Belum dianalisa'], ['keep', 'Disimpan'], ['reject', 'Dibuang'], ['rated', 'Ada bintang'], ['protect', 'Dilindungi'],
];

const view = $('#view-pick');
view.innerHTML = `
  <aside class="side album-side">
    <div>
      <h2>Pilih gambar</h2>
      <label class="pick-folder">Folder<select id="pick-folder"></select></label>
      <button class="outline" id="pick-edit">Edit gambar</button>
      <p class="dim">App tanda gambar yang mungkin nak dibuang. Awak yang putuskan.</p>
    </div>
    <button id="pick-analyse" class="primary big">Analisa</button>
    <div class="pick-best">
      <button id="pick-best" class="outline big">AI pilih terbaik</button>
      <select id="pick-share" aria-label="Berapa banyak disimpan"><option value="1">Semua yang elok</option><option value="0.7">70% terbaik</option><option value="0.5">50% terbaik</option><option value="0.3">30% terbaik</option></select>
      <p class="dim small">Satu setiap burst, tiada yang kabur atau mata tutup, kemudian yang paling tajam dengan muka jelas. Yang terpilih jadi <b>Disimpan</b> dan ada dalam penapis <b>Terbaik (AI)</b>; yang lain <b>Dibuang</b>. Bintang 4+ dan yang dilindungi sentiasa disimpan. Boleh Undo.</p>
    </div>
    <div id="pick-filters" class="filters">${FILTERS.map(([f, t]) =>
      `<button data-f="${f}" class="chip${f === 'all' ? ' on' : ''}"><span>${t}</span><span class="n">0</span></button>`).join('')}</div>
    <div class="side-actions">
      <button id="pick-accept" class="outline big">Terima cadangan</button>
      <p class="dim small">Untuk gambar yang belum diputuskan: yang bertanda jadi Dibuang, yang lain Disimpan.</p>
      <p class="dim small">Kekunci: <b>P</b> simpan · <b>X</b> buang · <b>U</b> belum pasti · <b>1–5</b> bintang (<b>0</b> buang bintang) · <b>L</b> lindungi · <b>C</b> banding · <b>← →</b> gambar lain</p>
      <p class="dim small">Gambar yang <b>dilindungi</b> tak boleh dibuang, dan tak kena "Terima cadangan".</p>
    </div>
  </aside>
  <main class="pick-main">
    <div id="pick-empty" class="empty"><p>Tiada gambar dalam senarai ni.</p></div>
    <div id="pick-work" class="pick-work" hidden>
      <div class="pick-head">
        <span id="pick-pos" class="dim"></span>
        <b id="pick-name"></b>
        <span id="pick-labels"></span>
        <span class="grow"></span>
        <span class="stars" id="pick-stars">${[1, 2, 3, 4, 5].map(n => `<button data-r="${n}" aria-label="${n} bintang">★</button>`).join('')}</span>
        <button id="pick-lock" class="lock" title="Lindungi (L)">🔒</button>
        <span id="pick-state" class="state"></span>
      </div>
      <div id="pick-wrap" class="pick-wrap"><canvas id="pick-canvas"></canvas></div>
      <div id="pick-compare" class="pick-compare" hidden></div>
      <div class="pick-actions">
        <button id="pick-reject" class="danger">✕ Buang (X)</button>
        <button id="pick-unsure" class="outline">Belum pasti (U)</button>
        <button id="pick-keep" class="primary">✓ Simpan (P)</button>
        <button id="pick-cmp" class="outline">Banding (C)</button>
      </div>
      <div id="pick-strip" class="pick-strip"></div>
    </div>
  </main>`;

let filter = 'all', curId = null, curIdx = 0, labels = new Map(), comparing = false;

const analysed = p => p.cull?.v === CULL_V;
const byTime = ids => ids.sort((a, b) => photoTime(lib.photos.get(a)) - photoTime(lib.photos.get(b)) || lib.photos.get(a).name.localeCompare(lib.photos.get(b).name));

function recompute() {
  const items = lib.folderPhotos().filter(analysed).map(p => ({ id: p.id, time: p.time ?? null, ...p.cull }));
  labels = cullLabels(items);
}

function matches(p, f) {
  const l = labels.get(p.id) ?? [];
  if (f === 'all') return true;
  if (f === 'todo') return !analysed(p);
  if (f === 'keep' || f === 'reject') return p.pick === f;
  if (f === 'rated') return p.rating > 0;
  if (f === 'best') return !!p.cull?.best;
  if (f === 'protect') return !!p.protect;
  return l.includes(f);
}
const list = () => byTime(lib.folderPhotos().filter(p => matches(p, filter)).map(p => p.id));

function counts() {
  const photos = lib.folderPhotos();
  for (const [f] of FILTERS) {
    view.querySelector(`[data-f="${f}"] .n`).textContent = photos.filter(p => matches(p, f)).length;
  }
}

// ---- big photo (original decoded at screen size, thumbnail first) ----
const big = new Map(); // id -> {w, h, p: Promise<ImageBitmap>}, a few around the current one
// Decoded for this screen size. A copy made for a smaller space (the view not laid out yet, a smaller window)
// is made again, so the big photo is never a blown-up small one.
function bigImage(id, w, h) {
  w = Math.max(w, 800); h = Math.max(h, 600);
  const have = big.get(id);
  if (!have || have.w < w * 0.95 || have.h < h * 0.95) {
    have?.p.then(b => b?.close());
    big.set(id, { w, h, p: (async () => {
      const rec = await getPhoto(id), blob = rec?.blob;
      const probe = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      const s = Math.min(1, w / probe.width, h / probe.height);
      if (s >= 1) return probe;
      const rw = Math.round(probe.width * s), rh = Math.round(probe.height * s);
      probe.close();
      return createImageBitmap(blob, { imageOrientation: 'from-image', resizeWidth: rw, resizeHeight: rh, resizeQuality: 'high' });
    })().catch(e => { console.warn('cull big', id, e); big.delete(id); return null; }) });
  }
  return big.get(id).p;
}
function trimBig(keep) {
  for (const [id, x] of big) if (!keep.includes(id)) { big.delete(id); x.p.then(b => b?.close()); }
}

let paintToken = 0;
async function paint(id) {
  const token = ++paintToken, p = lib.photos.get(id), cv = $('#pick-canvas'), wrap = $('#pick-wrap');
  const dpr = devicePixelRatio || 1, W = wrap.clientWidth * dpr, H = wrap.clientHeight * dpr;
  const show = img => {
    if (token !== paintToken || !img) return;
    const s = Math.min(W / img.width, H / img.height);
    cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
    cv.style.width = `${cv.width / dpr}px`; cv.style.height = `${cv.height / dpr}px`;
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    cv.dataset.from = img.width; // how big the decoded picture was (never smaller than what is shown, once loaded)
  };
  const thumb = await createImageBitmap(p.thumb);
  show(thumb); thumb.close();
  show(await bigImage(id, W, H));
}

// ---- render ----
function render() {
  recompute(); counts();
  for (const b of view.querySelectorAll('#pick-filters .chip')) b.classList.toggle('on', b.dataset.f === filter);
  const ids = list();
  let i = ids.indexOf(curId);
  if (i < 0) i = Math.min(curIdx, ids.length - 1);
  curIdx = Math.max(0, i); curId = ids[curIdx] ?? null;
  $('#pick-empty').hidden = !!curId; $('#pick-work').hidden = !curId;
  $('#pick-edit').disabled = !curId;
  if (!curId) return;
  const p = lib.photos.get(curId), l = labels.get(curId) ?? [];
  $('#pick-pos').textContent = `${curIdx + 1} / ${ids.length}`;
  $('#pick-name').textContent = p.name;
  $('#pick-labels').replaceChildren(...(analysed(p) ? l : ['todo']).map(k => {
    const s = document.createElement('span'); s.className = `lab ${k}`; s.textContent = LABELS[k] ?? 'Belum dianalisa'; return s;
  }));
  for (const b of view.querySelectorAll('#pick-stars button')) b.classList.toggle('on', +b.dataset.r <= (p.rating || 0));
  $('#pick-lock').classList.toggle('on', !!p.protect); $('#pick-lock').setAttribute('aria-pressed', String(!!p.protect));
  const st = $('#pick-state');
  st.className = `state ${p.pick ?? 'none'}`;
  st.textContent = p.pick === 'keep' ? '✓ Disimpan' : p.pick === 'reject' ? '✕ Dibuang'
    : analysed(p) ? `Cadangan: ${suggest(l, p.protect) === 'keep' ? 'Simpan' : 'Buang'}` : 'Belum diputuskan';
  $('#pick-wrap').hidden = comparing; $('#pick-compare').hidden = !comparing;
  $('#pick-cmp').classList.toggle('on', comparing);
  if (comparing) compare(ids); else paint(curId);
  const near = ids.slice(Math.max(0, curIdx - 1), curIdx + 3);
  trimBig(near);
  const wrap = $('#pick-wrap'), dpr = devicePixelRatio || 1;
  for (const id of near) bigImage(id, wrap.clientWidth * dpr, wrap.clientHeight * dpr); // prefetch next
  strip(ids);
}

const urls = new Map();
const thumbUrl = id => { if (!urls.has(id)) urls.set(id, URL.createObjectURL(lib.photos.get(id).thumb)); return urls.get(id); };
function strip(ids) {
  const box = $('#pick-strip'), from = Math.max(0, curIdx - 12), part = ids.slice(from, from + 30);
  box.replaceChildren(...part.map((id, k) => {
    const p = lib.photos.get(id), b = document.createElement('button');
    b.className = `pthumb ${p.pick ?? ''}${id === curId ? ' on' : ''}`;
    b.title = p.name;
    const img = new Image(); img.src = thumbUrl(id); img.alt = '';
    b.append(img);
    b.onclick = () => { curId = id; curIdx = from + k; render(); };
    return b;
  }));
}

// ---- actions ----
async function decide(pick, advance) {
  if (!curId) return;
  if (pick === 'reject' && lib.photos.get(curId)?.protect) return toast('Gambar ni dilindungi. Tekan L untuk buka kunci dulu.');
  await lib.setPick([curId], pick);
  if (advance) {
    const ids = list(), i = ids.indexOf(curId);
    if (i >= 0 && i < ids.length - 1) { curIdx = i + 1; curId = ids[i + 1]; }
    else if (i < 0) curId = null; // left this filter: show what now sits at the same place
  }
  render();
}
const move = d => { const ids = list(); const i = Math.max(0, Math.min(ids.length - 1, ids.indexOf(curId) + d)); curIdx = i; curId = ids[i]; render(); };

async function analyse() {
  const todo = byTime(lib.folderPhotos().filter(p => !analysed(p)).map(p => p.id));
  if (!todo.length) return toast('Semua gambar dah dianalisa.');
  $('#pick-analyse').disabled = true;
  let done = 0, failed = 0;
  progress(0, todo.length, 'Analisa');
  try {
    for (const id of todo) {
      try {
        const p = await lib.ensureMeta(id);
        const blob = (await getPhoto(id)).blob;
        await lib.setCull(id, await analysePhoto(blob, p.time ?? null));
      } catch (e) { failed++; console.error(id, e); }
      progress(++done, todo.length, 'Analisa');
      if (done % 20 === 0) { recompute(); counts(); }
    }
  } finally { progress(1, 1); $('#pick-analyse').disabled = false; }
  if (failed) toast(`${failed} gambar gagal dianalisa.`, { error: true });
  render();
  const flagged = [...labels.values()].filter(l => l.length).length;
  toast(`Siap. ${flagged} gambar bertanda untuk disemak.`);
}

async function acceptAll() {
  recompute();
  const undecided = lib.folderPhotos().filter(p => !p.pick && analysed(p));
  if (!undecided.length) return toast('Tiada gambar yang belum diputuskan (atau belum dianalisa).');
  const rej = undecided.filter(p => suggest(labels.get(p.id) ?? [], p.protect) === 'reject').map(p => p.id);
  const keep = undecided.filter(p => !rej.includes(p.id)).map(p => p.id);
  await lib.setPick(rej, 'reject'); await lib.setPick(keep, 'keep');
  toast(`${keep.length} disimpan, ${rej.length} dibuang. Boleh ubah bila-bila.`);
  render();
}

// ---- banding: the burst (or neighbours) side by side; keys act on the highlighted one ----
async function compare(ids) {
  const items = lib.folderPhotos().filter(analysed).map(p => ({ id: p.id, time: p.time ?? null, ...p.cull }));
  const set = compareSet(curId, items, ids);
  const sharpest = set.reduce((b, id) => { const c = lib.photos.get(id).cull; const v = c ? (c.faceSharp ?? c.sharp) : -1; return v > b[1] ? [id, v] : b; }, [null, -1])[0];
  const box = $('#pick-compare');
  box.style.setProperty('--n', set.length);
  box.replaceChildren(...set.map(id => {
    const p = lib.photos.get(id), fig = document.createElement('figure');
    fig.className = `cmp ${p.pick ?? ''}${id === curId ? ' on' : ''}`; fig.dataset.id = id;
    const img = new Image(); img.alt = ''; img.src = thumbUrl(id);
    const cap = document.createElement('figcaption');
    cap.innerHTML = `<b></b><span class="stars small">${'★'.repeat(p.rating || 0)}</span>${p.protect ? '<span>🔒</span>' : ''}${id === sharpest && set.length > 1 && analysed(p) ? '<i class="best">Paling tajam</i>' : ''}<span class="cmp-state"></span>`;
    cap.querySelector('b').textContent = p.name;
    cap.querySelector('.cmp-state').textContent = p.pick === 'keep' ? '✓' : p.pick === 'reject' ? '✕' : '';
    fig.append(img, cap);
    fig.onclick = () => { curId = id; curIdx = ids.indexOf(id); render(); };
    // sharper picture once decoded
    const dpr = devicePixelRatio || 1;
    bigImage(id, (box.clientWidth / set.length) * dpr, box.clientHeight * dpr).then(b => {
      if (!b || !fig.isConnected) return;
      const c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0); img.replaceWith(c);
    });
    return fig;
  }));
  trimBig(set);
}
const rate = async n => { if (!curId) return; await lib.setRating([curId], n); render(); };
const toggleLock = async () => { if (!curId) return; const on = !lib.photos.get(curId).protect; await lib.setProtect([curId], on); toast(on ? 'Dilindungi: tak boleh dibuang.' : 'Kunci dibuka.'); render(); };
$('#pick-stars').onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; const p = lib.photos.get(curId); rate(p?.rating === +b.dataset.r ? 0 : +b.dataset.r); };
$('#pick-lock').onclick = toggleLock;
$('#pick-cmp').onclick = () => { comparing = !comparing; render(); };

// AI pilih terbaik: analyse first if needed, then keep the best and reject the rest (Undo puts the old picks back)
async function pickBest() {
  const scope = lib.folderKey();
  if (lib.folderPhotos().some(p => !analysed(p))) await analyse();
  if (scope !== lib.folderKey()) return;
  recompute();
  const all = lib.folderPhotos().filter(analysed);
  if (!all.length) return;
  const items = all.map(p => ({ id: p.id, time: p.time ?? null, rating: p.rating || 0, protect: !!p.protect, ...p.cull }));
  const best = bestPicks(items, labels, +$('#pick-share').value);
  const before = new Map(all.map(p => [p.id, { pick: p.pick ?? null, best: !!p.cull?.best }]));
  for (const p of all) await lib.setCull(p.id, { ...p.cull, best: best.has(p.id) || undefined });
  await lib.setPick([...best], 'keep');
  await lib.setPick(all.filter(p => !best.has(p.id) && !p.protect).map(p => p.id), 'reject');
  filter = 'best'; curIdx = 0; curId = null; render();
  toast(`AI pilih ${best.size} gambar terbaik daripada ${all.length}. Yang lain ditanda Dibuang.`, { ms: 12000, action: { label: 'Undo', onClick: async () => {
    for (const [id, b] of before) { const p = lib.photos.get(id); if (!p) continue; await lib.setCull(id, { ...p.cull, best: b.best || undefined }); await lib.setPick([id], b.pick); }
    filter = 'all'; render(); toast('Pilihan lama dikembalikan.');
  } } });
}
$('#pick-best').onclick = pickBest;
$('#pick-analyse').onclick = analyse;
$('#pick-accept').onclick = acceptAll;
$('#pick-keep').onclick = () => decide('keep', true);
$('#pick-reject').onclick = () => decide('reject', true);
$('#pick-unsure').onclick = () => decide(null, false);
$('#pick-filters').onclick = e => { const b = e.target.closest('.chip'); if (b) { filter = b.dataset.f; curIdx = 0; curId = null; render(); } };
document.addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || view.hidden || !$('#editor').hidden || e.target.matches('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'p') decide('keep', true);
  else if (k === 'x') decide('reject', true);
  else if (k === 'u') decide(null, false);
  else if (/^[0-5]$/.test(k)) rate(+k);
  else if (k === 'l') toggleLock();
  else if (k === 'c') { comparing = !comparing; render(); }
  else if (e.key === 'Escape' && comparing) { comparing = false; render(); }
  else if (e.key === 'ArrowRight') move(1);
  else if (e.key === 'ArrowLeft') move(-1);
  else return;
  e.preventDefault();
});
addEventListener('resize', () => { if (!view.hidden) { trimBig([]); render(); } });

const picker = $('#pick-folder');
picker.onchange = async () => {
  picker.dataset.scope = picker.value;
  await lib.openFolder(picker.value);
  filter = 'all';
  curIdx = 0;
  curId = null;
  picker.blur();
  render();
};
export const pickedPhoto = () => curId;
$('#pick-edit').onclick = () => {
  if (curId) document.dispatchEvent(new CustomEvent('open-editor', { detail: { id: curId, back: 'pick' } }));
};
export function showPick() {
  const rows = document.querySelectorAll('#folder-bar .fchip');
  picker.replaceChildren(...[...rows].map(row => {
    const path = row.dataset.folder;
    const label = path && path !== '__none' ? path : row.querySelector('.fopen').firstChild.textContent.trim();
    return new Option(label, path);
  }));
  const folder = lib.folderKey() || '';
  if (picker.dataset.scope !== folder) {
    filter = 'all';
    curId = null;
    curIdx = 0;
  }
  picker.value = picker.dataset.scope = folder;
  render();
}
