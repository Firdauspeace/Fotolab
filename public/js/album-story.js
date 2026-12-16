// Album tab, under the spread: the storyboard (every album photo in order, boxed per spread: drag to move, ✂ to
// split a spread, ⟷ to join two) and the photo browser (all photos; used ones dimmed with their spread number).
import { $, toast } from './ui.js';
import * as lib from './library.js';
import { storyOf, insertPhotos, removePhotos, splitAt, joinNext } from './core/album/story.js';

export const storyHtml = `
  <div id="album-story" class="album-story" aria-label="Storyboard"></div>
  <div class="ab-resize" id="ab-resize" title="Seret untuk besar / kecilkan ruang gambar"></div>
  <div class="album-browser" id="album-browser">
    <div class="ab-head">
      <b>Gambar</b><span class="dim small" id="ab-count"></span><span id="ab-missing" class="ab-missing" hidden></span>
      <span class="grow"></span>
      <div class="seg" id="ab-filter"><button data-f="all" class="on">Semua</button><button data-f="unused">Belum guna</button><button data-f="used">Dah guna</button></div>
      <select id="ab-sort" aria-label="Susun gambar"><option value="time">Ikut masa diambil</option><option value="name">Ikut nama</option></select>
      <input id="ab-size" type="range" min="56" max="220" value="104" aria-label="Saiz gambar">
    </div>
    <p class="dim small ab-hint" id="album-tray-label">Seret gambar ke storyboard (atas) atau terus ke spread. Klik dua kali: masuk spread ni. Ctrl / Shift untuk pilih banyak.</p>
    <div id="album-tray" class="ab-grid"></div>
  </div>`;

export function createStory(app) {
  // app: {album(), cur(), goTo(i), applyStory(next, focus), save(), draw()}
  const urls = new Map(), picked = new Set();
  let filter = 'all', sortBy = localStorage.getItem('fotolab.abSort') || 'time', lastPick = null;
  const url = id => { if (!urls.has(id)) { const p = lib.photos.get(id); urls.set(id, p ? URL.createObjectURL(p.thumb) : ''); } return urls.get(id); };
  const ids = ev => { try { const l = JSON.parse(ev.dataTransfer.getData('text/x-fotolab-album-ids') || 'null'); if (Array.isArray(l) && l.length) return l; } catch { /* plain */ } const one = ev.dataTransfer.getData('text/x-fotolab-photo'); return one ? [one] : []; };
  const dragIds = (e, list) => { e.dataTransfer.setData('text/x-fotolab-photo', list[0]); e.dataTransfer.setData('text/x-fotolab-album-ids', JSON.stringify(list)); e.dataTransfer.effectAllowed = 'copyMove'; };

  // ---- storyboard ----
  const marker = document.createElement('i'); marker.className = 'sg-marker';
  function renderStory() {
    const box = $('#album-story'), album = app.album(); if (!box || !album) return;
    const story = storyOf(album), cur = app.cur();
    box.replaceChildren(...story.map((list, si) => {
      const g = document.createElement('div'); g.className = 'sg' + (si === cur ? ' on' : '') + (list.length ? '' : ' empty'); g.dataset.si = si;
      g.innerHTML = `<span class="sg-n">${si + 1}</span><span class="sg-tools"><button class="sg-add" title="Tambah spread kosong selepas ni">+</button><button class="sg-del" title="Buang spread ni (gambar jadi belum guna)">✕</button></span><div class="sg-photos"></div>${si < story.length - 1 ? '<button class="sg-join" title="Gabung dengan spread seterusnya">⟷</button>' : ''}`;
      const row = g.querySelector('.sg-photos');
      list.forEach((id, k) => {
        if (k) { const cut = document.createElement('button'); cut.className = 'sg-cut'; cut.title = 'Pecah spread di sini'; cut.textContent = '✂'; cut.dataset.si = si; cut.dataset.k = k; row.append(cut); }
        const p = lib.photos.get(id);
        if (!p) { const m = document.createElement('span'); m.className = 'sg-img missing'; m.dataset.id = id; m.title = 'Gambar ni dah tiada dalam katalog'; m.textContent = '?'; row.append(m); return; }
        const img = new Image(); img.className = 'sg-img'; img.src = url(id); img.alt = ''; img.title = p.name; img.dataset.id = id; img.dataset.si = si; img.dataset.k = k; img.draggable = true;
        img.ondragstart = e => dragIds(e, [id]);
        row.append(img);
      });
      if (!list.length) row.innerHTML = '<span class="dim small">kosong</span>';
      return g;
    }));
    box.append(marker); marker.hidden = true;
    box.querySelector('.sg.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  // where a drop lands: {si, at} in a spread, or {si, fresh: true} for a new spread before spread si
  function dropSpot(e) {
    const box = $('#album-story'), story = storyOf(app.album());
    const img = e.target.closest('.sg-img');
    if (img) { const r = img.getBoundingClientRect(), k = +img.dataset.k + (e.clientX > r.left + r.width / 2 ? 1 : 0); return { si: +img.closest('.sg').dataset.si, at: k, el: img, after: e.clientX > r.left + r.width / 2 }; }
    const g = e.target.closest('.sg');
    if (g) return { si: +g.dataset.si, at: story[+g.dataset.si].length, el: g.querySelector('.sg-photos').lastElementChild || g, after: true };
    // in the space after the last spread, or between boxes: a new spread
    const groups = [...box.querySelectorAll('.sg')];
    const next = groups.findIndex(x => x.getBoundingClientRect().left > e.clientX);
    return { si: next < 0 ? story.length : next, fresh: true, el: next < 0 ? groups.at(-1) : groups[next], after: next < 0 };
  }
  function showMarker(spot) {
    const box = $('#album-story'), b = box.getBoundingClientRect(), r = spot.el?.getBoundingClientRect(); if (!r) return;
    marker.hidden = false; marker.classList.toggle('fresh', !!spot.fresh);
    marker.style.left = `${(spot.after ? r.right + 3 : r.left - 4) - b.left + box.scrollLeft}px`;
  }
  function wireStory() {
    const box = $('#album-story');
    box.onclick = e => {
      const cut = e.target.closest('.sg-cut');
      if (cut) { const si = +cut.dataset.si; app.applyStory(splitAt(storyOf(app.album()), si, +cut.dataset.k), si + 1); toast(`Spread ${si + 1} dipecah dua.`); return; }
      if (e.target.closest('.sg-add')) return app.addAfter(+e.target.closest('.sg').dataset.si);
      if (e.target.closest('.sg-del')) return app.removeAt(+e.target.closest('.sg').dataset.si);
      const join = e.target.closest('.sg-join');
      if (join) { const si = +join.closest('.sg').dataset.si; app.applyStory(joinNext(storyOf(app.album()), si), si); toast(`Spread ${si + 1} dan ${si + 2} digabung.`); return; }
      const g = e.target.closest('.sg'); if (g) app.goTo(+g.dataset.si);
    };
    box.ondragover = e => {
      if (!e.dataTransfer.types.includes('text/x-fotolab-photo')) return;
      e.preventDefault(); showMarker(dropSpot(e));
    };
    box.ondragleave = e => { if (!box.contains(e.relatedTarget)) marker.hidden = true; };
    box.ondrop = e => {
      const list = ids(e); if (!list.length) return;
      e.preventDefault(); marker.hidden = true;
      const spot = dropSpot(e);
      let story = storyOf(app.album());
      if (spot.fresh) { story = removePhotos(story, list); story.splice(Math.min(spot.si, story.length), 0, [...list]); }
      else story = insertPhotos(story, list, spot.si, spot.at);
      picked.clear();
      app.applyStory(story, spot.si);
    };
  }

  // ---- photo browser ----
  function renderBrowser() {
    const grid = $('#album-tray'), album = app.album(); if (!grid || !album) return;
    const story = storyOf(album), where = new Map();
    story.forEach((l, si) => l.forEach(id => where.set(id, si)));
    const missing = [...where.keys()].filter(id => !lib.photos.has(id));
    const all = lib.keptIds().filter(id => lib.photos.has(id));
    let list = filter === 'used' ? all.filter(id => where.has(id)) : filter === 'unused' ? all.filter(id => !where.has(id)) : all;
    if (sortBy === 'name') list = [...list].sort((a, b) => lib.photos.get(a).name.localeCompare(lib.photos.get(b).name, undefined, { numeric: true }));
    else list = [...list].sort((a, b) => (lib.photos.get(a).time ?? Infinity) - (lib.photos.get(b).time ?? Infinity));
    const used = all.filter(id => where.has(id)).length;
    $('#ab-count').textContent = `${all.length} gambar · ${used} dalam album · ${all.length - used} belum guna`;
    const ms = $('#ab-missing'); ms.hidden = !missing.length;
    if (missing.length) { ms.innerHTML = `${missing.length} gambar dalam album dah tiada dalam katalog <button class="danger small-btn" id="ab-drop-missing">Buang dari album</button>`; $('#ab-drop-missing').onclick = () => { app.applyStory(removePhotos(storyOf(app.album()), missing), app.cur()); toast(`${missing.length} gambar yang hilang dibuang dari album.`); }; }
    const key = [filter, sortBy, list.join(), [...where].join()].join('|');
    if (grid.dataset.key === key) { for (const el of grid.children) el.classList.toggle('picked', picked.has(el.dataset.id)); return; }
    grid.dataset.key = key;
    grid.replaceChildren(...list.map(id => {
      const p = lib.photos.get(id), si = where.get(id), b = document.createElement('div');
      b.className = 'ab-item' + (si != null ? ' used' : '') + (picked.has(id) ? ' picked' : ''); b.dataset.id = id; b.title = p.name;
      const img = new Image(); img.src = url(id); img.alt = ''; img.draggable = true; img.dataset.id = id; img.title = p.name;
      img.ondragstart = e => { const l = picked.has(id) ? [...picked] : [id]; dragIds(e, l); };
      b.append(img);
      if (si != null) { const n = document.createElement('span'); n.className = 'ab-n'; n.textContent = si + 1; n.title = `Dalam spread ${si + 1}`; b.append(n); }
      return b;
    }));
  }
  function wireBrowser() {
    const grid = $('#album-tray');
    grid.onclick = e => {
      const it = e.target.closest('.ab-item'); if (!it) return;
      const id = it.dataset.id, order = [...grid.children].map(x => x.dataset.id);
      if (e.shiftKey && lastPick) { const a = order.indexOf(lastPick), b = order.indexOf(id); order.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => picked.add(x)); }
      else if (e.ctrlKey || e.metaKey) { if (picked.has(id)) picked.delete(id); else picked.add(id); }
      else { picked.clear(); picked.add(id); }
      lastPick = id; renderBrowser();
    };
    grid.ondblclick = e => { // into the spread being shown
      const it = e.target.closest('.ab-item'); if (!it) return;
      const cur = app.cur(); if (cur < 0) return toast('Buka satu spread dulu.');
      const list = picked.has(it.dataset.id) ? [...picked] : [it.dataset.id], story = storyOf(app.album());
      app.applyStory(insertPhotos(story, list, cur, story[cur].length), cur); picked.clear();
    };
    // drag a photo from the storyboard or the spread back here: out of the album
    grid.ondragover = e => { if (e.dataTransfer.types.includes('text/x-fotolab-album-ids') || e.dataTransfer.types.includes('text/x-fotolab-out')) { e.preventDefault(); grid.classList.add('drop'); } };
    grid.ondragleave = () => grid.classList.remove('drop');
    grid.ondrop = e => {
      grid.classList.remove('drop');
      const list = ids(e).filter(id => storyOf(app.album()).some(l => l.includes(id))); if (!list.length) return;
      e.preventDefault(); app.applyStory(removePhotos(storyOf(app.album()), list), app.cur());
      toast(`${list.length} gambar dikeluarkan dari album.`);
    };
    $('#ab-filter').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; filter = b.dataset.f; for (const x of b.parentElement.children) x.classList.toggle('on', x === b); renderBrowser(); };
    $('#ab-sort').value = sortBy;
    $('#ab-sort').onchange = e => { sortBy = e.target.value; localStorage.setItem('fotolab.abSort', sortBy); renderBrowser(); };
    const size = v => { document.documentElement.style.setProperty('--ab-size', `${v}px`); localStorage.setItem('fotolab.abSize', v); };
    $('#ab-size').value = localStorage.getItem('fotolab.abSize') || 104; size($('#ab-size').value);
    $('#ab-size').oninput = e => size(e.target.value);
    // the line between storyboard and browser: drag to give the photos more or less room
    const br = $('#album-browser'), h = +localStorage.getItem('fotolab.abHeight') || 230;
    br.style.height = `${h}px`;
    $('#ab-resize').onpointerdown = e => {
      const y0 = e.clientY, h0 = br.offsetHeight; e.target.setPointerCapture(e.pointerId);
      e.target.onpointermove = m => { br.style.height = `${Math.max(120, Math.min(innerHeight * 0.6, h0 - (m.clientY - y0)))}px`; };
      e.target.onpointerup = () => { e.target.onpointermove = null; localStorage.setItem('fotolab.abHeight', br.offsetHeight); app.draw(); };
    };
  }
  wireStory(); wireBrowser();
  return { render() { renderStory(); renderBrowser(); } };
}
