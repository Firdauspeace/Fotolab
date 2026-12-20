import { icon } from './icons.js';
import { $, toast } from './ui.js';
import { libraryOrder, navOrder, photos, setRecipe, setPick, selected, onSelectionChange } from './library.js';
import { presets, importPresetFiles, previewPreset, removePreset, hasHiddenLooks, restoreLooks } from './presets-ui.js';

const tools = {
  develop:['Develop','aperture'], color:['Warna','sliders-horizontal'], skin:['Kulit','scan-face'], heal:['Buang','wand-sparkles'], mask:['Mask','scan-search'], compose:['Crop','crop'],
  fill:['AI Fill','sparkles'], bg:['Latar','scan-line'], layer:['Layer','layers'],
};
const button = (id, name, glyph, show=false) => `<button id="${id}" title="${name}" aria-label="${name}">${icon(glyph)}${show?name:''}</button>`;
export const rail = '<div class="rail">' + Object.entries(tools).map(([id,[name,glyph]]) =>
  button(id==='bg'?'ed-bg':'tab-'+id,name,glyph,true)).join('') + '</div>';
export const top = `<div class="ed-top">
  ${button('ed-back','Semua gambar','arrow-left')}<span class="title" id="ed-title"></span>
  ${button('ed-undo','Undo','undo-2')}${button('ed-redo','Redo','redo-2')}
  <div class="seg"><button id="ed-before">Sebelum</button><button id="ed-after" class="on">Selepas</button>${button('ed-split','Sebelah','columns-2',true)}</div>
  ${button('ed-full','Skrin penuh','maximize')}</div>`;
export const info = `<div class="ed-info"><span id="dimensions"></span>
  <div>${button('zoom-out','Kecilkan','minus')}<button id="zoom" title="Muat pada skrin">100%</button>${button('zoom-in','Besarkan','plus')}</div>
  <div>${button('favorite','Tandakan untuk disimpan','star')}<span id="position"></span></div></div>
  <div class="ed-shortcuts" id="ed-shortcuts" title="Kekunci pintas">${[['← →','Gambar'],['Ctrl + klik','Tahan gambar'],['Ctrl C / V','Salin / tampal'],['Z','Zoom'],['Ctrl + / −','Zoom'],['\\','Sebelum'],['Y','Sebelah'],['D','Develop'],['R','Crop'],['Q','Buang'],['M','Mask'],['K','Kulit'],['[ ]','Saiz berus'],['P / X / U','Simpan / buang'],['1–5','Bintang'],['Ctrl Z','Undo'],['G','Grid']].map(([k,t]) => `<span><kbd>${k}</kbd>${t}</span>`).join('')}</div>`;
export const film = `<div class="film-wrap"><div class="film-head"><span id="film-count"></span><span id="film-name"></span><span class="grow"></span>
  <span class="film-hint">Ctrl + klik: tahan banyak gambar · Shift + klik: julat</span><button id="film-copy" title="Pilih setting yang nak disalin (Ctrl + C salin cepat)">Salin…</button><button id="film-paste" title="Tampal setting yang disalin ke gambar ni dan gambar yang ditahan (Ctrl + V)">Tampal</button></div>
  <div class="film">${button('previous','Sebelumnya','chevron-left')}<div id="frames"></div>${button('next','Seterusnya','chevron-right')}</div></div>`;
export function syncColor(recipe) {
  for (const b of $('#looks').children) b.classList.toggle('on', b.dataset.id === (recipe.presetId || ''));
}
let looksArgs = null;
document.addEventListener('presets-changed', () => { // a preset was deleted or added somewhere: redraw the list here
  const [s, apply] = looksArgs || [];
  if (s && !s.closed && $('#looks')?.isConnected && s.preview) renderLooks(s, apply);
});
function renderLooks(s, applySnippet) {
  looksArgs = [s, applySnippet];
  const root = $('#looks');
  root.replaceChildren();
  const source = document.createElement('canvas');
  source.width = 150; source.height = 100;
  const ctx = source.getContext('2d'), scale = Math.max(150/s.preview.width,100/s.preview.height);
  const w = s.preview.width*scale, h = s.preview.height*scale;
  ctx.drawImage(s.preview,(150-w)/2,(100-h)/2,w,h);
  const base = ctx.getImageData(0,0,150,100);
  for (const preset of [{id:'',name:'Asal'}, ...presets]) {
    const b = document.createElement('button'), cv = source.cloneNode();
    b.dataset.id = preset.id; b.title = preset.name;
    const data = new ImageData(base.data.slice(),150,100);
    previewPreset(preset, data);
    cv.getContext('2d').putImageData(data,0,0);
    b.append(cv,document.createTextNode(preset.name));
    if (preset.id) { // delete (built-in ones are hidden)
      const x = document.createElement('span'); x.className = 'look-del'; x.setAttribute('role', 'button'); x.title = 'Buang preset ni'; x.setAttribute('aria-label', `Buang preset ${preset.name}`); x.textContent = '✕';
      x.onclick = e => { e.stopPropagation(); removePreset(preset); };
      b.append(x);
    }
    b.onclick = () => {
      if (preset.kind === 'user') return applySnippet?.(preset.snippet); // own preset: its setting groups
      $('#ed-preset').value = preset.id;
      $('#ed-preset').onchange();
    };
    root.append(b);
  }
  if (hasHiddenLooks()) {
    const r = document.createElement('button'); r.className = 'look-restore'; r.textContent = 'Pulihkan preset asal FotoLab';
    r.onclick = () => restoreLooks();
    root.append(r);
  }
  syncColor(s.recipe);
}

export function workspace(s, draw, save, changePhoto, applySnippet) {
  const ids = navOrder(s.id), i = ids.indexOf(s.id);
  $('#dimensions').textContent = s.sizeText?.(s) || s.full.width + ' × ' + s.full.height + ' px';
  $('#position').textContent = (i+1) + ' / ' + ids.length;
  s.urls=[];
  // Lightroom-style filmstrip: a long strip around this photo (thumbnails load as they scroll in)
  const N = 61, start = Math.max(0,Math.min(i-30,ids.length-N));
  $('#film-name').textContent = photos.get(s.id)?.name || '';
  const held = () => [...selected].filter(x => x !== s.id && photos.has(x)); // photos held with Ctrl / Shift, besides this one
  const mark = () => {
    for (const b of $('#frames').children) b.classList.toggle('sel', b.dataset.id !== s.id && selected.has(b.dataset.id));
    const n = held().length;
    $('#film-count').textContent = `${ids.length} gambar · ${n + 1} dipilih`;
    document.dispatchEvent(new CustomEvent('film-selection', { detail: n }));
  };
  for (const id of ids.slice(start,start+N)) {
    const p = photos.get(id), b = document.createElement('button'), img = new Image();
    img.src = URL.createObjectURL(p.thumb); s.urls.push(img.src);
    img.alt = p.name; img.loading = 'lazy'; b.title = p.name; b.dataset.id = id;
    b.classList.toggle('on',id===s.id); b.append(img);
    b.onclick = e => {
      if (e.ctrlKey || e.metaKey) { // hold / release this photo; the open photo stays
        if (id === s.id) return;
        selected.has(id) ? selected.delete(id) : selected.add(id);
      } else if (e.shiftKey) { // everything between the open photo and this one
        const a = ids.indexOf(s.id), z = ids.indexOf(id);
        for (const x of ids.slice(Math.min(a, z), Math.max(a, z) + 1)) if (x !== s.id) selected.add(x);
      } else { selected.clear(); onSelectionChange(); return changePhoto(id); }
      onSelectionChange(); mark();
    };
    $('#frames').append(b);
  }
  mark();
  $('#frames .on')?.scrollIntoView({inline:'center',block:'nearest'});
  $('#previous').disabled = !i; $('#next').disabled = i===ids.length-1;
  $('#previous').onclick = () => changePhoto(ids[i-1]);
  $('#next').onclick = () => changePhoto(ids[i+1]);
  const star = $('#favorite');
  star.classList.toggle('on',photos.get(s.id).pick==='keep');
  star.onclick = () => setPick([s.id],star.classList.toggle('on')?'keep':null);
  $('#ed-full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  // Zoom: 100% = the photo fits the space. Both sides are set here so the photo never gets squashed.
  let zoom = 100;
  const stage = $('#ed-canvas').closest('.stage');
  s.layout = () => {
    const cv = $('#ed-canvas'); if (!cv || !cv.width) return;
    const bc = $('#ed-before-cv'), side = !$('.before-wrap').hidden, gap = 12;
    const W = stage.clientWidth - 24, H = stage.clientHeight - 24;
    // fit: both pictures side by side (same height) when Sebelah is on
    const bAsp = side && bc.width ? bc.width / bc.height : 0, total = cv.width / cv.height + bAsp;
    const fitH = Math.min(H, (W - (side ? gap : 0)) / total), h = Math.max(20, fitH * zoom / 100);
    cv.style.height = h + 'px'; cv.style.width = h * cv.width / cv.height + 'px';
    if (side) { bc.style.height = h + 'px'; bc.style.width = h * bAsp + 'px'; }
    $('#zoom').textContent = zoom === 100 ? '100%' : zoom + '%';
  };
  function resize(n) { zoom = Math.max(30, Math.min(1600, Math.round(n))); s.layout(); }
  // Navigator buttons: Muat (fit), or 100/200/300% of the real picture size
  s.zoomTo = z => {
    if (z === 'fit') return resize(100);
    const cv = $('#ed-canvas'), full = s.full?.width || cv.width, prev = s.preview?.width || cv.width;
    const W = stage.clientWidth - 24, H = stage.clientHeight - 24, fitH = Math.min(H, W / (cv.width / cv.height));
    const wantW = (+z / 100) * full * (cv.width / prev); // css px for the canvas at that real-size zoom
    resize((wantW / (fitH * cv.width / cv.height)) * 100);
    $('#zoom').textContent = z + '%';
  };
  s.resizeObserver = new ResizeObserver(() => s.layout());
  s.resizeObserver.observe(stage);
  s.zoomBy = d => resize(zoom + d);
  // mouse wheel over the picture: zoom in / out, the point under the pointer stays put
  stage.onwheel = e => {
    if (e.defaultPrevented) return; // a layer being resized in the Layer tab
    e.preventDefault();
    const cv = $('#ed-canvas'), r0 = cv.getBoundingClientRect(), fx = (e.clientX - r0.left) / r0.width, fy = (e.clientY - r0.top) / r0.height;
    resize(Math.round(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    const r1 = cv.getBoundingClientRect();
    stage.scrollLeft += r1.left + fx * r1.width - e.clientX; stage.scrollTop += r1.top + fy * r1.height - e.clientY;
    cv.dispatchEvent(new Event('zoomed', { bubbles: true }));
  };
  s.zoomToggle = () => { s.zoomed = !s.zoomed; s.zoomTo(s.zoomed ? '100' : 'fit'); };
  $('#zoom-in').onclick = () => resize(zoom+10);
  $('#zoom-out').onclick = () => resize(zoom-10);
  $('#zoom').onclick = () => resize(100);
  $('#ed-import').onclick = () => $('#ed-import-file').click();
  $('#ed-import-file').onchange = async e => {
    await importPresetFiles([...e.target.files]);
    if (!e.target.isConnected) return;
    e.target.value = '';
    const sel = $('#ed-preset');
    sel.replaceChildren(new Option('Asal',''), ...presets.map(x => new Option(x.name,x.id)));
    sel.value = s.recipe.presetId || '';
    renderLooks(s, applySnippet);
  };
  $('#ed-reset').onclick = () => {
    $('#ed-preset').value = '';
    $('#ed-amount').value = 100;
    $('#ed-preset').onchange();
  };
  renderLooks(s, applySnippet);
}
