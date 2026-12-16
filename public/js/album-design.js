// Design Creator for album spreads: free layers (photos, text, PNG, AI pictures), collage, templates (built-in, saved,
// from a paper sketch or from a design sample read by AI), AI background and AI fill. Lives in the Album tab.
import { sendFill } from './ai-client.js';
import { $, toast, ask } from './ui.js';
import * as lib from './library.js';
import { getPhoto, putAlbum, getAlbum } from './store.js';
import { decode, renderRecipe } from './render-browser.js';
import { loadSource } from './raw-source.js';
import { faceBoxes } from './core/album/crop.js';
import { buildAlbum } from './core/album/layout.js';
import { sizeById, pageAspect } from './core/album/geometry.js';
import { readSketch, tidy as tidySlots } from './core/album/sketch.js';
import { collageDesign, templateDesign, templateOf, designFromSlots, designPhotos, cloneDesign, photoItem, imageItem, textItem, photoSlots, chunkByTemplates, uid } from './core/album/design.js';
import { BLENDS } from './core/layers.js';
import { TEMPLATE_LIBRARY, filterTemplates } from './core/album/templates.js';
import { STYLES } from './core/album/themes.js';
import { perSpread } from './core/album/spreads.js';
import { drawDesign } from './design-render.js';
import { spreadPx } from './core/album/geometry.js';
import { History, recipeKey } from './core/history.js';
import { drawSheet, sheetOf, sheetSlots, cropFor, textRect } from './album-render.js';
import { itemRect, designTextRect, photoInner, designCrop } from './design-render.js';
import { fontPickerHtml, wireFontCats } from './font-load.js';

// ---- built-in templates (fractions of the open spread; spine at x = 0.5) ----
const S = (x, y, w, h, extra = {}) => ({ x, y, w, h, kind: 'photo', shape: 'rect', ...extra });
export const BUILTIN = [
  { id: 'b-klasik', name: 'Klasik 3', builtin: true, slots: [S(0.04, 0.08, 0.42, 0.84), S(0.54, 0.08, 0.42, 0.4), S(0.54, 0.52, 0.42, 0.4)] },
  { id: 'b-oval', name: 'Oval', builtin: true, slots: [S(0, 0, 0.5, 1), S(0.6, 0.12, 0.3, 0.66, { shape: 'oval' }), S(0.58, 0.83, 0.34, 0.08, { kind: 'text' })] },
  { id: 'b-filem', name: 'Filem 4', builtin: true, slots: [0, 1, 2, 3].map(i => S(0.04 + i * 0.235, 0.16, 0.215, 0.68)) },
  { id: 'b-majalah', name: 'Majalah 6', builtin: true, slots: [S(0.03, 0.07, 0.2, 0.86), S(0.25, 0.07, 0.22, 0.41), S(0.25, 0.52, 0.22, 0.41), S(0.53, 0.07, 0.44, 0.55), S(0.53, 0.66, 0.21, 0.27), S(0.76, 0.66, 0.21, 0.27)] },
  { id: 'b-tengah', name: 'Tengah 1', builtin: true, slots: [S(0.3, 0.1, 0.4, 0.8), S(0.06, 0.45, 0.2, 0.08, { kind: 'text' })] },
];

let saved = [], hiddenIds = [];         // the owner's templates; built-in ones the owner removed
export const allTemplates = () => [...saved, ...TEMPLATE_LIBRARY, ...BUILTIN].filter(t => !hiddenIds.includes(t.id));
export async function loadTemplates() { const r = await getAlbum('templates'); saved = r?.list ?? []; hiddenIds = r?.hidden ?? []; }
const saveTemplates = () => putAlbum({ id: 'templates', list: saved, hidden: hiddenIds });

// ---- building whole albums in the free styles ----
// moments: [[{id, aspect, score, faces (boxes)}]] in time order; A = trim aspect of the spread
const groupsOf = (n, per = 5) => { const k = Math.max(1, Math.ceil(n / per)); return Array.from({ length: k }, (_, i) => Math.floor(((i + 1) * n) / k) - Math.floor((i * n) / k)); };
// opts: {per (photos per spread, 0 = default), theme (album look), info (names, date, title), style (templates of this style first)}
export function collageSpreads(moments, A, opts = {}) {
  const out = []; let seed = 1;
  for (const m of moments) {
    let i = 0;
    for (const g of groupsOf(m.length, opts.per || 5)) {
      const d = collageDesign(m.slice(i, i + g), A, seed++);
      if (opts.theme) { d.bg = opts.theme.bg; d.pattern = opts.theme.pattern; }
      out.push({ pages: [], design: d }); i += g;
    }
  }
  return out;
}
export function templateSpreads(moments, A, templates = allTemplates(), opts = {}) {
  const pool = opts.style ? templates.filter(t => t.style === opts.style) : templates;
  const list = pool.length ? pool : templates;
  const out = [], used = new Map();
  for (const m of moments) {
    let i = 0;
    for (const g of chunkByTemplates(m.length, list, opts.per || 4)) {
      const fits = list.filter(t => photoSlots(t) === g);
      const k = used.get(g) ?? 0; used.set(g, k + 1);
      const tpl = fits.length ? fits[k % fits.length] : list[0];
      const d = templateDesign(tpl, m.slice(i, i + g), A, { info: opts.info, theme: opts.theme && tpl.style === opts.theme.style ? opts.theme : undefined }); d.tpl = tpl.id;
      out.push({ pages: [], design: d });
      i += g;
    }
  }
  return out;
}

export function createDesign(app) {
  // app: {album(), cur(), setCur(i), save(), draw(), info(), measure, openPicker(ids, title, onPick)}
  const A = () => { const s = sizeById(app.album().size); return s.w / s.h; };
  const spread = () => (app.cur() >= 0 ? app.album()?.spreads[app.cur()] : null);
  const design = () => spread()?.design ?? null;
  let sel = null, pan = null, fillMode = false, fillRect = null, drag = null, hist = null, tab = 'layer', sampleRef = null, models = [];
  const selItem = () => design()?.items.find(i => i.uid === sel) ?? null;

  // ---- panel ----
  const panel = document.createElement('aside');
  panel.id = 'design-panel'; panel.className = 'side design-side';
  panel.innerHTML = `
    <div class="dz-block">
      <span class="label">Gaya spread</span>
      <div class="seg" id="dz-style"><button data-s="kemas">Kemas</button><button data-s="collage">Collage</button><button data-s="template">Template</button><button data-s="free">Bebas</button></div>
      <button id="dz-shuffle" class="outline" hidden>Acak lagi</button>
    </div>
    <div class="seg dz-tabs" id="dz-tabs"><button data-t="layer">Layer</button><button data-t="tpl">Template</button><button data-t="ai">AI</button></div>
    <section class="dz-sec" data-t="layer">
      <p class="dim small dz-need">Spread ni gaya Kemas. Pilih <b>Bebas</b>, <b>Collage</b> atau <b>Template</b> untuk edit layer.</p>
      <div class="dz-design">
        <div class="dz-add">
          <button id="dz-add-text" class="outline">+ Teks</button>
          <button id="dz-add-photo" class="outline">+ Gambar</button>
          <label class="outline btn-like">+ PNG<input id="dz-add-png" type="file" accept="image/*" hidden></label>
          <label class="dz-bg" title="Warna latar"><span>Latar</span><input id="dz-bg" type="color"></label>
        </div>
        <ul id="dz-layers" class="layer-list"></ul>
        <div class="dz-order">
          <button id="dz-up" class="outline" title="Naik">↑</button><button id="dz-down" class="outline" title="Turun">↓</button>
          <button id="dz-dup" class="outline" title="Salin">Salin</button><button id="dz-del" class="danger" title="Buang">Buang</button>
        </div>
        <div id="dz-props" class="dz-props"></div>
      </div>
    </section>
    <section class="dz-sec" data-t="tpl">
      <div id="dz-tpl-edit" class="dz-card tpl-editing" hidden><b>Sedang ubah: <span></span></b><p class="dim small">Alih dan ubah saiz kotak atas spread (gaya Bebas), kemudian simpan.</p><div class="dz-two"><button id="dz-tpl-edit-save" class="primary">Simpan perubahan</button><button id="dz-tpl-edit-cancel" class="outline">Batal</button></div></div>
      <button id="dz-save-tpl" class="outline">+ Tambah template (dari spread ni)</button>
      <div class="dz-two">
        <label class="outline btn-like">Dari sketch<input id="dz-sketch" type="file" accept="image/*" hidden></label>
        <label class="outline btn-like">Dari contoh (AI)<input id="dz-sample" type="file" accept="image/*" hidden></label>
      </div>
      <p class="dim small">Lukis kotak atas kertas (gambar = kotak, teks = kotak nipis panjang, bulat = oval), ambil gambar, kemudian pilih <b>Dari sketch</b>. Contoh design dari Pinterest dibaca oleh AI Gemini.</p>
      <div class="tpl-filters">
        <select id="dz-f-style" aria-label="Gaya"><option value="all">Semua gaya</option><option value="mine">Template saya</option>${STYLES.map(s => `<option value="${s.id}">${s.label}</option>`).join('')}</select>
        <select id="dz-f-n" aria-label="Bilangan gambar"><option value="0">Semua bilangan</option>${[1, 2, 3, 4, 5, 6, 7].map(n => `<option value="${n}">${n} gambar</option>`).join('')}<option value="8">8+ gambar</option></select>
        <select id="dz-f-orient" aria-label="Orientasi"><option value="all">Semua orientasi</option><option value="landscape">Landskap</option><option value="portrait">Potret</option><option value="mix">Campur</option></select>
      </div>
      <p class="dim small" id="dz-tpl-count"></p>
      <div id="dz-tpl-grid" class="tpl-grid"></div>
      <label class="outline btn-like">Import pek template (.json)<input id="dz-tpl-import" type="file" accept=".json,application/json" hidden></label>
      <button id="dz-tpl-restore" class="outline" hidden></button>
    </section>
    <section class="dz-sec" data-t="ai">
      <p class="dim small dz-need">Pilih gaya <b>Bebas</b>, <b>Collage</b> atau <b>Template</b> dulu.</p>
      <div class="dz-design">
        <label class="field"><span class="label">Model</span><select id="dz-model"></select></label>
        <div class="dz-card">
          <b>Jana latar</b>
          <textarea id="dz-bg-prompt" rows="3" placeholder="contoh: kertas krim bertekstur, bunga eucalyptus halus di tepi"></textarea>
          <label class="check"><input id="dz-use-ref" type="checkbox" disabled> Ikut gaya contoh design</label>
          <button id="dz-gen-bg" class="primary">Jana latar</button>
        </div>
        <div class="dz-card">
          <b>AI Fill kawasan</b>
          <p class="dim small">Tekan <b>Pilih kawasan</b>, seret kotak atas spread, tulis apa nak diisi.</p>
          <button id="dz-fill-mode" class="outline">Pilih kawasan</button>
          <textarea id="dz-fill-prompt" rows="2" placeholder="contoh: tambah bunga ros putih"></textarea>
          <button id="dz-fill-go" class="primary" disabled>Generate</button>
        </div>
      </div>
    </section>`;
  $('#view-album').append(panel);
  const q = s => panel.querySelector(s);

  // ---- history ----
  const resetHistory = () => { hist = design() ? { i: app.cur(), h: new History(cloneDesign(design()), recipeKey) } : null; };
  function commit() {
    const d = design();
    if (d) { if (!hist || hist.i !== app.cur()) resetHistory(); else hist.h.push(cloneDesign(d)); }
    app.save(); app.draw();
  }
  function undoRedo(redo) {
    if (!design() || !hist || hist.i !== app.cur()) return;
    const snap = redo ? hist.h.redo() : hist.h.undo();
    if (!snap) return;
    spread().design = cloneDesign(snap);
    if (!selItem()) sel = null;
    app.save(); app.draw();
  }

  // ---- photo meta ----
  const metaList = ids => {
    const info = app.info(), scores = app.album().scores ?? {};
    return ids.filter(id => info.has(id)).map(id => ({ id, aspect: info.get(id).aspect, faces: faceBoxes(info.get(id).faces), score: scores[id] ?? 0 }));
  };
  const spreadIds = sp => (sp.design ? designPhotos(sp.design) : sp.pages.flatMap(p => p.photos));

  // ---- style changes ----
  function setStyle(style, tpl = null) {
    const sp = spread(); if (!sp) return;
    const ids = spreadIds(sp), meta = metaList(ids);
    if (style === 'kemas') {
      if (!sp.design) return;
      const sorted = [...meta].sort((a, b) => b.score - a.score);
      const { spreads } = buildAlbum([sorted], pageAspect(sizeById(app.album().size)));
      app.album().spreads.splice(app.cur(), 1, ...(spreads.length ? spreads : [{ pages: [{ tpl: 'blank', photos: [] }, { tpl: 'blank', photos: [] }] }]));
    } else if (style === 'collage') {
      const c = collageDesign(meta, A(), (sp.design?.seed ?? 0) + 1);
      c.items.unshift(...keepExtras(sp)); sp.design = c;
    } else if (style === 'template') {
      const t = tpl ?? allTemplates().find(t => photoSlots(t) === meta.length) ?? allTemplates()[0];
      const c = templateDesign(t, meta, A(), { bg: sp.design?.style === 'collage' ? '#ffffff' : sp.design?.bg ?? '#ffffff', info: app.album().info });
      c.tpl = t.id; c.items.unshift(...keepExtras(sp)); sp.design = c;
    } else if (style === 'free') {
      if (sp.design) { sp.design.style = 'free'; }
      else sp.design = fromKemas();
    }
    if (sp.design) sp.pages = [];
    sel = null; pan = null; resetHistory(); app.save(); app.draw();
  }
  // AI pictures and PNGs survive a change of layout; texts and photos are laid out again
  const keepExtras = sp => (sp.design?.items ?? []).filter(i => i.kind === 'image');
  function fromKemas() {
    const sheet = sheetOf(app.album(), app.cur()), info = app.info();
    const slots = sheetSlots(sheet).map(s => {
      const page = sheet.pages[s.page].page, meta = info.get(s.id);
      const crop = meta ? cropFor(meta, page, s.id, s.rect.w / s.rect.h) : { x: 0, y: 0, w: 1, h: 1 };
      return { ...s, crop, zoom: page.crops?.[s.id]?.z ?? 1 };
    });
    const texts = sheet.pages.flatMap(({ page }, pi) => (page.texts ?? []).map(t => ({ ...t, ...textRect(app.measure, sheet, pi, t) })));
    return designFromSlots(slots, texts, sheet.sp);
  }

  // ---- panel refresh ----
  function refresh() {
    const isCover = app.cur() < 0, d = design();
    // the spread grid at the top stays; the design tools go away on the cover
    panel.hidden = !app.album();
    panel.classList.toggle('cover-only', isCover);
    if (panel.hidden || isCover) return;
    const style = d ? d.style ?? 'free' : 'kemas';
    for (const b of q('#dz-style').children) b.classList.toggle('on', b.dataset.s === style);
    q('#dz-shuffle').hidden = style !== 'collage';
    for (const b of q('#dz-tabs').children) b.classList.toggle('on', b.dataset.t === tab);
    for (const s of panel.querySelectorAll('.dz-sec')) s.hidden = s.dataset.t !== tab;
    for (const e of panel.querySelectorAll('.dz-need')) e.hidden = !!d;
    for (const e of panel.querySelectorAll('.dz-design')) e.hidden = !d;
    app.undoUi?.();
    if (tab === 'tpl') templateGrid();
    if (!d) return;
    if (document.activeElement !== q('#dz-bg')) q('#dz-bg').value = d.bg || '#ffffff';
    layerList(); props();
    q('#dz-fill-mode').classList.toggle('on', fillMode);
    q('#dz-fill-mode').textContent = fillRect ? 'Pilih semula kawasan' : fillMode ? 'Seret atas spread…' : 'Pilih kawasan';
    q('#dz-fill-go').disabled = !fillRect;
    q('#dz-use-ref').disabled = !sampleRef;
  }

  const itemName = it => it.kind === 'photo' ? (it.photo ? lib.photos.get(it.photo)?.name ?? 'Gambar' : 'Slot kosong')
    : it.kind === 'text' ? `“${String(it.text).split('\n')[0].slice(0, 22)}”` : it.name || 'Gambar';
  const ICON = { photo: '▣', text: 'T', image: '✦', shape: '◇' };
  function layerList() {
    const ul = q('#dz-layers'), items = [...design().items].reverse();
    ul.replaceChildren(...items.map(it => {
      const li = document.createElement('li');
      li.className = 'layer-row' + (it.uid === sel ? ' on' : '') + (it.hidden ? ' off' : '');
      li.dataset.uid = it.uid;
      li.innerHTML = `<button class="eye" title="Tunjuk / sorok">${it.hidden ? '○' : '●'}</button><span class="ic">${ICON[it.kind]}</span><span class="nm"></span>${it.locked ? '<span class="lk" title="Dikunci">🔒</span>' : ''}`;
      li.querySelector('.nm').textContent = itemName(it);
      return li;
    }));
    const it = selItem();
    q('#dz-up').disabled = q('#dz-down').disabled = q('#dz-dup').disabled = q('#dz-del').disabled = !it;
  }

  function props() {
    const it = selItem(), box = q('#dz-props');
    if (!it) { box.innerHTML = '<p class="dim small">Klik layer atas spread atau dalam senarai untuk ubah. Seret untuk alih, scroll untuk besar/kecil, pemegang bulat untuk putar.</p>'; box.dataset.uid = ''; return; }
    if (box.dataset.uid !== it.uid) { box.dataset.uid = it.uid; box.innerHTML = propsHtml(it); wireProps(); }
    syncProps(it);
  }
  const slider = (id, label, min, max, step = 1) => `<label class="slider"><span>${label} <output id="${id}-out"></output></span><input id="${id}" type="range" min="${min}" max="${max}" step="${step}"></label>`;
  function propsHtml(it) {
    let h = '';
    if (it.kind === 'photo') h += `
      <div class="dz-two"><button id="dp-swap" class="outline">${it.photo ? 'Tukar gambar' : 'Pilih gambar'}</button><button id="dp-autocrop" class="outline">Crop auto</button></div>
      ${it.photo ? '<button id="dp-edit" class="outline" title="Buka gambar ni dalam Editor: crop, luruskan, putar, Develop, kulit, mask…">Edit gambar (Crop, Develop…)</button>' : ''}
      <div class="seg" id="dp-shape"><button data-v="rect">Segi</button><button data-v="oval">Oval</button></div>
      <div class="dz-two"><label class="check"><input id="dp-border" type="checkbox"> Bingkai putih</label><label class="check"><input id="dp-shadow" type="checkbox"> Bayang</label></div>
      <p class="dim small">Klik dua kali gambar untuk alih crop.</p>`;
    if (it.kind === 'shape') h += `
      <div class="dz-colors" id="dp-colors">${['#c9a54e', '#d4a537', '#ffffff', '#1a1a1a', '#e3a6b2', '#2563eb'].map(c => `<button data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}<input id="dp-color" type="color"></div>
      <p class="dim small">Hiasan tema. Buang tanda Kunci untuk alih.</p>`;
    if (it.kind === 'text') h += `
      <textarea id="dp-text" rows="2"></textarea>
      ${fontPickerHtml('dp-font-cat', 'dp-font')}
      <div class="dz-colors" id="dp-colors">${['#ffffff', '#1a1a1a', '#b8935a', '#8a6d5a', '#2563eb', '#dc2626'].map(c => `<button data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}<input id="dp-color" type="color"></div>
      ${slider('dp-size', 'Saiz', 2, 30)}`;
    h += `${slider('dp-rot', 'Putar', -180, 180)}${slider('dp-op', 'Opacity', 5, 100)}
      <label class="field"><span class="label">Blend</span><select id="dp-blend">${BLENDS.map(b => `<option value="${b.id}">${b.label}</option>`).join('')}</select></label>
      <label class="check"><input id="dp-lock" type="checkbox"> Kunci (tak boleh diseret atas spread)</label>`;
    return h;
  }
  function wireProps() {
    const I = () => selItem() ?? {};   // look up on each event: undo/redo replaces the item objects
    const on = (id, ev, fn) => { const e = q(id); if (e) e[ev] = fn; };
    const live = (() => { let tm; return () => { clearTimeout(tm); app.draw(); tm = setTimeout(commit, 250); }; })();
    on('#dp-swap', 'onclick', () => pickPhoto(I()));
    on('#dp-edit', 'onclick', () => { const it = I(); if (it?.photo) document.dispatchEvent(new CustomEvent('open-editor', { detail: { id: it.photo, tab: 'compose', back: 'album' } })); });
    on('#dp-autocrop', 'onclick', () => { delete I().adj; commit(); });
    on('#dp-shape', 'onclick', e => { const b = e.target.closest('button'); if (b) { I().shape = b.dataset.v; commit(); } });
    on('#dp-border', 'onchange', e => { I().border = e.target.checked ? 0.012 : 0; commit(); });
    on('#dp-shadow', 'onchange', e => { I().shadow = e.target.checked; commit(); });
    on('#dp-text', 'oninput', e => { I().text = e.target.value; delete I().role; live(); }); // typed by hand: no longer follows the album's names / date
    on('#dp-colors', 'onclick', e => { const b = e.target.closest('button'); if (b) { I().color = b.dataset.c; commit(); } });
    on('#dp-color', 'oninput', e => { I().color = e.target.value; live(); });
    on('#dp-size', 'oninput', e => { I().size = +e.target.value / 100; syncProps(I()); live(); });
    on('#dp-rot', 'oninput', e => { I().rotate = +e.target.value; syncProps(I()); live(); });
    on('#dp-op', 'oninput', e => { I().opacity = +e.target.value / 100; syncProps(I()); live(); });
    on('#dp-blend', 'onchange', e => { I().blend = e.target.value; commit(); });
    on('#dp-lock', 'onchange', e => { I().locked = e.target.checked; commit(); });
    if (q('#dp-font')) {
      wireFontCats(q('#dp-font-cat'), q('#dp-font'));
      q('#dp-font').onclick = e => { const b = e.target.closest('button'); if (b) { I().font = b.dataset.f; commit(); } };
    }
  }
  function syncProps(it) {
    const set = (id, v) => { const e = q(id); if (e && document.activeElement !== e) e.value = v; };
    const out = (id, v) => { const e = q(id + '-out'); if (e) e.textContent = v; };
    if (it.kind === 'photo') {
      for (const b of q('#dp-shape').children) b.classList.toggle('on', b.dataset.v === (it.shape || 'rect'));
      q('#dp-border').checked = (it.border || 0) > 0; q('#dp-shadow').checked = !!it.shadow;
      q('#dp-swap').textContent = it.photo ? 'Tukar gambar' : 'Pilih gambar';
    }
    if (it.kind === 'shape') set('#dp-color', /^#[0-9a-f]{6}$/i.test(it.color) ? it.color : '#000000');
    if (it.kind === 'text') {
      set('#dp-text', it.text); set('#dp-size', Math.round(it.size * 100)); out('#dp-size', Math.round(it.size * 100));
      set('#dp-color', /^#[0-9a-f]{6}$/i.test(it.color) ? it.color : '#000000');
      for (const b of q('#dp-font').children) b.classList.toggle('on', b.dataset.f === it.font);
    }
    set('#dp-rot', Math.round(it.rotate || 0)); out('#dp-rot', `${Math.round(it.rotate || 0)}°`);
    set('#dp-op', Math.round((it.opacity ?? 1) * 100)); out('#dp-op', `${Math.round((it.opacity ?? 1) * 100)}%`);
    set('#dp-blend', it.blend || 'normal');
    q('#dp-lock').checked = !!it.locked;
  }

  function pickPhoto(it) {
    const ids = lib.keptIds().filter(id => lib.photos.has(id));
    app.openPicker(ids, 'Pilih gambar untuk slot', id => { it.photo = id; delete it.adj; commit(); });
  }

  // ---- templates ----
  const tplSvg = t => {
    const a = t.aspect ?? A(), W = 100 * a;
    return `<svg viewBox="0 0 ${W} 100" preserveAspectRatio="none"><line x1="${W / 2}" y1="0" x2="${W / 2}" y2="100" class="spine"/>${t.slots.map(s => s.kind === 'text'
      ? `<rect x="${s.x * W}" y="${s.y * 100 + s.h * 35}" width="${s.w * W}" height="${Math.max(2, s.h * 30)}" class="t"/>`
      : s.shape === 'oval' ? `<ellipse cx="${(s.x + s.w / 2) * W}" cy="${(s.y + s.h / 2) * 100}" rx="${(s.w / 2) * W}" ry="${(s.h / 2) * 100}"/>`
        : `<rect x="${s.x * W}" y="${s.y * 100}" width="${s.w * W}" height="${s.h * 100}"/>`).join('')}</svg>`;
  };
  // previews: themed templates drawn small with grey photo boxes (same renderer as the album), lazily
  const previewIo = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { previewIo.unobserve(e.target); drawPreview(e.target); } }, { root: null, rootMargin: '200px' });
  const previewCache = new Map();
  async function drawPreview(cv) {
    const t = allTemplates().find(x => x.id === cv.dataset.id); if (!t) return;
    const size = sizeById(app.album()?.size), a = size.w / size.h, key = `${t.id}|${size.id}`;
    const sp = { ...spreadPx(size, 12, 0) };
    if (!previewCache.has(key)) {
      const fake = Array.from({ length: photoSlots(t) }, (_, i) => ({ id: null, aspect: 1.5, score: -i }));
      const d = templateDesign(t, fake, a, { info: app.album()?.info });
      const off = new OffscreenCanvas(Math.round(sp.W), Math.round(sp.H));
      await drawDesign(off.getContext('2d'), { sp, design: d }, 1, new Map(), async () => null);
      previewCache.set(key, await createImageBitmap(off));
    }
    const bmp = previewCache.get(key);
    cv.width = bmp.width; cv.height = bmp.height; cv.getContext('2d').drawImage(bmp, 0, 0);
  }
  const filters = { style: 'all', n: 0, orient: 'all' };
  function templateGrid() {
    const cur = design()?.tpl, list = filterTemplates(allTemplates(), filters, A());
    q('#dz-tpl-count').textContent = `${list.length} template · pratonton ikut saiz album ${sizeById(app.album()?.size).id.replace('x', '×')}`;
    const grid = q('#dz-tpl-grid'), key = JSON.stringify([filters, cur, list.length, app.album()?.size, saved.length, hiddenIds.length, saved.map(t => t.name)]);
    if (grid.dataset.key === key) return;
    grid.dataset.key = key;
    grid.innerHTML = list.map(t => `<div class="tpl${t.id === cur ? ' on' : ''}" data-id="${t.id}">
      <button class="tpl-use" title="Guna template ni">${t.style ? `<canvas data-id="${t.id}"></canvas>` : tplSvg(t)}</button>
      <div class="tpl-meta"><span>${escapeHtml(t.name)} · ${photoSlots(t)} gambar</span><button class="tpl-edit" title="Ubah template">✎</button><button class="tpl-del" title="Padam template">×</button></div></div>`).join('');
    q('#dz-tpl-restore').hidden = !hiddenIds.length;
    q('#dz-tpl-restore').textContent = `Pulihkan template sedia ada yang dipadam (${hiddenIds.length})`;
    grid.querySelectorAll('canvas').forEach(c => previewIo.observe(c));
  }
  const escapeHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  async function addTemplate(t, apply = true) {
    saved.unshift({ id: `t${Date.now().toString(36)}`, ...t });
    await saveTemplates();
    if (apply) setStyle('template', saved[0]); else app.draw();
    toast(`Template "${saved[0].name}" disimpan (${photoSlots(saved[0])} gambar).`);
  }

  // A picture file -> grayscale (longest side <= max) for the sketch reader, and a JPEG data URL for AI.
  async function loadPicture(file, max) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0, w, h); bmp.close();
    return { c, g, w, h };
  }
  async function fromSketch(file) {
    const { g, w, h } = await loadPicture(file, 900), d = g.getImageData(0, 0, w, h).data, gray = new Uint8Array(w * h);
    for (let i = 0; i < gray.length; i++) gray[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) | 0;
    const t = readSketch({ data: gray, width: w, height: h });
    if (!t.slots.some(s => s.kind === 'photo')) return toast('Tiada kotak dijumpai. Pastikan garisan tertutup dan gelap atas kertas cerah.', { error: true });
    await addTemplate({ name: `Sketch ${saved.filter(s => s.name.startsWith('Sketch')).length + 1}`, aspect: t.aspect, slots: t.slots });
  }
  async function fromSample(file) {
    const { c, w, h } = await loadPicture(file, 1600);
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
    sampleRef = blob;
    toast('AI sedang baca contoh design…');
    const r = await fetch('/api/layout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image: await dataUrl(blob) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return toast(j.error || `Ralat ${r.status}`, { error: true });
    const slots = tidySlots(j.slots ?? []);
    if (!slots.some(s => s.kind === 'photo')) return toast('AI tak jumpa tempat gambar dalam contoh tu.', { error: true });
    await addTemplate({ name: `Contoh ${saved.filter(s => s.name.startsWith('Contoh')).length + 1}`, aspect: w / h, slots });
    toast('Nak latar sama gaya? Buka tab AI, tandakan "Ikut gaya contoh design", tekan Jana latar.');
  }
  const dataUrl = blob => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(fr.error); fr.readAsDataURL(blob); });

  // ---- AI ----
  async function loadModels() {
    try { models = (await (await fetch('/api/config')).json()).models ?? []; } catch { models = []; }
    q('#dz-model').innerHTML = models.map(m => `<option value="${m.id}" ${m.enabled ? '' : 'disabled'}>${m.label}${m.enabled ? '' : ' (tiada key)'}</option>`).join('');
    const firstOk = models.find(m => m.enabled && m.id.startsWith('nano'));
    if (firstOk) q('#dz-model').value = firstOk.id;
  }
  const busy = (btn, on, label) => { btn.disabled = on; if (on) { btn.dataset.label = btn.textContent; btn.textContent = label; } else if (btn.dataset.label) btn.textContent = btn.dataset.label; };
  async function genBackground() {
    const d = design(); if (!d) return;
    const modelId = q('#dz-model').value, btn = q('#dz-gen-bg');
    if (!modelId?.startsWith('nano')) return toast('Jana latar perlukan Nano Banana (Gemini). Isi API key Gemini dalam ⚙.', { error: true });
    busy(btn, true, 'Menjana…');
    try {
      const body = { modelId, prompt: q('#dz-bg-prompt').value, aspect: A() };
      if (q('#dz-use-ref').checked && sampleRef) body.ref = await dataUrl(sampleRef);
      const r = await fetch('/api/generate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return toast(j.error || `Ralat ${r.status}`, { error: true });
      const blob = await (await fetch(j.image)).blob();
      const it = imageItem(blob, { x: 0, y: 0, w: 1, h: 1 }, { name: 'Latar AI', locked: true });
      design().items.unshift(it); sel = it.uid; commit();
      toast('Latar AI ditambah sebagai layer paling bawah.');
    } catch (e) { toast(String(e.message || e), { error: true }); } finally { busy(btn, false); }
  }

  async function fullImage(id, maxSide) {
    const p = await getPhoto(id); if (!p) return null;
    const { bitmap: bmp } = await loadSource(p, maxSide);
    try { return await renderRecipe(bmp, p.recipe, maxSide); } finally { bmp.close(); }
  }
  async function aiFill() {
    const d = design(), R = fillRect; if (!d || !R) return;
    const prompt = q('#dz-fill-prompt').value.trim(), modelId = q('#dz-model').value, btn = q('#dz-fill-go');
    if (!prompt) return toast('Tulis apa nak diisi dalam kawasan tu.', { error: true });
    if (!models.find(m => m.id === modelId)?.enabled) return toast('Model ni tiada API key. Isi dalam ⚙.', { error: true });
    busy(btn, true, 'Menjana…');
    try {
      const sheet = sheetOf(app.album(), app.cur()), sp = sheet.sp;
      // context box: the area plus a margin, inside the trim
      const m = 0.35, cx0 = Math.max(0, R.x - R.w * m), cy0 = Math.max(0, R.y - R.h * m);
      const cx1 = Math.min(1, R.x + R.w * (1 + m)), cy1 = Math.min(1, R.y + R.h * (1 + m));
      const bw = (cx1 - cx0) * sp.trimW, bh = (cy1 - cy0) * sp.trimH, s = 1024 / Math.max(bw, bh);
      const W = Math.round(bw * s), H = Math.round(bh * s);
      const img = new OffscreenCanvas(W, H), g = img.getContext('2d');
      g.translate(-(sp.bleed + cx0 * sp.trimW) * s, -(sp.bleed + cy0 * sp.trimH) * s);
      await drawSheet(g, sheet, s, app.info(), fullImage);
      const rx = (R.x - cx0) / (cx1 - cx0) * W, ry = (R.y - cy0) / (cy1 - cy0) * H, rw = R.w / (cx1 - cx0) * W, rh = R.h / (cy1 - cy0) * H;
      const mask = new OffscreenCanvas(W, H), mg = mask.getContext('2d');
      mg.fillStyle = '#000'; mg.fillRect(0, 0, W, H); mg.fillStyle = '#fff'; mg.fillRect(rx, ry, rw, rh);
      const png = c => c.convertToBlob({ type: 'image/png' }).then(dataUrl);
      const r = await sendFill({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ modelId, prompt, image: await png(img), mask: await png(mask) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return toast(j.error || `Ralat ${r.status}`, { error: true });
      const out = await createImageBitmap(await (await fetch(j.image)).blob());
      // keep only the chosen area (soft edge), as a new layer over the spread
      const patch = new OffscreenCanvas(W, H), pg = patch.getContext('2d'), f = Math.max(2, Math.min(rw, rh) * 0.06);
      pg.drawImage(out, 0, 0, W, H); out.close();
      const fm = new OffscreenCanvas(W, H), fg = fm.getContext('2d');
      fg.filter = `blur(${f / 2}px)`; fg.fillStyle = '#fff'; fg.fillRect(rx + f / 2, ry + f / 2, rw - f, rh - f);
      pg.globalCompositeOperation = 'destination-in'; pg.drawImage(fm, 0, 0);
      const it = imageItem(await patch.convertToBlob({ type: 'image/png' }), { x: cx0, y: cy0, w: cx1 - cx0, h: cy1 - cy0 }, { name: `AI Fill: ${prompt.slice(0, 18)}` });
      d.items.push(it); sel = it.uid; fillRect = null; fillMode = false; commit();
    } catch (e) { toast(String(e.message || e), { error: true }); } finally { busy(btn, false); refresh(); }
  }

  // ---- stage overlays ----
  function overlays(sheet, scale) {
    const stage = $('#album-stage'), { sp, design: d } = sheet;
    stage.querySelectorAll('.page, .ditems').forEach(e => e.remove());
    stage.classList.remove('cover');
    stage.classList.toggle('filling', fillMode);
    const box = document.createElement('div');
    box.className = 'ditems';
    for (const it of d.items) {
      if (it.hidden) continue;
      const r = it.kind === 'text' ? designTextRect(app.measure, it, sp) : itemRect(it, sp);
      const e = document.createElement('div');
      e.className = `ditem k-${it.kind}` + (it.uid === sel ? ' on' : '') + (it.uid === pan ? ' panning' : '') + (it.locked ? ' locked' : '') + (it.kind === 'photo' && !it.photo ? ' vacant' : '');
      e.dataset.uid = it.uid;
      if (it.kind === 'photo') e.dataset.name = it.photo ? lib.photos.get(it.photo)?.name ?? '' : '';
      Object.assign(e.style, { left: `${r.x * scale}px`, top: `${r.y * scale}px`, width: `${r.w * scale}px`, height: `${r.h * scale}px`, transform: `rotate(${it.rotate || 0}deg)` });
      if (it.kind === 'photo' && !it.photo) e.innerHTML = '<span>+ Klik dua kali untuk pilih gambar</span>';
      if (it.uid === sel && !it.locked) e.insertAdjacentHTML('beforeend', '<i class="h-scale" title="Seret untuk besar/kecil"></i><i class="h-rot" title="Seret untuk putar"></i>');
      box.append(e);
    }
    if (fillRect) {
      const e = document.createElement('div'); e.className = 'fill-rect';
      Object.assign(e.style, { left: `${(sp.bleed + fillRect.x * sp.trimW) * scale}px`, top: `${(sp.bleed + fillRect.y * sp.trimH) * scale}px`, width: `${fillRect.w * sp.trimW * scale}px`, height: `${fillRect.h * sp.trimH * scale}px` });
      box.append(e);
    }
    stage.append(box);
  }

  // ---- pointer ----
  const geo = () => { const sheet = sheetOf(app.album(), app.cur()), r = $('#album-stage').getBoundingClientRect(); return { sp: sheet.sp, r, k: r.width / sheet.sp.W }; };
  const toTrim = (e, g) => ({ x: ((e.clientX - g.r.left) / g.k - g.sp.bleed) / g.sp.trimW, y: ((e.clientY - g.r.top) / g.k - g.sp.bleed) / g.sp.trimH });
  const centre = (it, g) => it.kind === 'text'
    ? { x: g.r.left + (g.sp.bleed + it.x * g.sp.trimW) * g.k, y: g.r.top + (g.sp.bleed + it.y * g.sp.trimH) * g.k }
    : (() => { const r = itemRect(it, g.sp); return { x: g.r.left + (r.x + r.w / 2) * g.k, y: g.r.top + (r.y + r.h / 2) * g.k }; })();
  function scaleItem(it, f) {
    if (it.kind === 'text') { it.size = Math.max(0.01, Math.min(0.5, it.size * f)); return; }
    const cx = it.x + it.w / 2, cy = it.y + it.h / 2, w = Math.max(0.02, it.w * f), h = it.h * (w / it.w);
    it.x = cx - w / 2; it.y = cy - h / 2; it.w = w; it.h = h;
  }
  function panBy(it, dx, dy, zoom = 1) {
    const g = geo(), meta = app.info().get(it.photo); if (!meta) return;
    const inner = photoInner(it, itemRect(it, g.sp), g.sp), c = designCrop(it, meta, inner.w / inner.h);
    const old = it.adj ?? { cx: c.x + c.w / 2, cy: c.y + c.h / 2, z: 1 };
    const z = Math.max(1, Math.min(4, old.z * zoom));
    it.adj = { cx: old.cx - (dx / (inner.w * g.k)) * c.w, cy: old.cy - (dy / (inner.h * g.k)) * c.h, z };
    const n = designCrop(it, meta, inner.w / inner.h);
    it.adj = { cx: n.x + n.w / 2, cy: n.y + n.h / 2, z };
  }
  let raf = null;
  const redrawSoon = () => { if (!raf) raf = requestAnimationFrame(() => { raf = null; app.draw(); }); };

  function pointerdown(e) {
    if (e.button !== 0 || e.target.closest('button')) return true;
    const g = geo();
    if (fillMode) {
      e.preventDefault();
      const p = toTrim(e, g);
      drag = { kind: 'fill', x0: p.x, y0: p.y }; fillRect = { x: p.x, y: p.y, w: 0, h: 0 };
      return true;
    }
    const el = e.target.closest('.ditem'), d = design();
    if (!el) { if (sel || pan) { sel = null; pan = null; app.draw(); } return true; }
    e.preventDefault();
    const it = d.items.find(i => i.uid === el.dataset.uid);
    if (!it) return true;
    if (sel !== it.uid) { sel = it.uid; if (pan !== it.uid) pan = null; app.draw(); }
    const c = centre(it, g);
    if (e.target.classList.contains('h-scale')) drag = { kind: 'scale', it, c, d0: Math.hypot(e.clientX - c.x, e.clientY - c.y) || 1 };
    else if (e.target.classList.contains('h-rot')) drag = { kind: 'rot', it, c };
    else if (pan === it.uid) drag = { kind: 'pan', it, x: e.clientX, y: e.clientY };
    else drag = { kind: 'move', it, x: e.clientX, y: e.clientY, g, orig: { x: it.x, y: it.y } };
    return true;
  }
  function pointermove(e) {
    if (!drag) return false;
    const it = drag.it;
    if (drag.kind === 'fill') {
      const p = toTrim(e, geo()), cl = v => Math.max(0, Math.min(1, v));
      const x0 = cl(Math.min(drag.x0, p.x)), y0 = cl(Math.min(drag.y0, p.y)), x1 = cl(Math.max(drag.x0, p.x)), y1 = cl(Math.max(drag.y0, p.y));
      fillRect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    } else if (drag.kind === 'move') {
      const { sp, k } = drag.g;
      it.x += (e.clientX - drag.x) / (sp.trimW * k); it.y += (e.clientY - drag.y) / (sp.trimH * k);
      drag.x = e.clientX; drag.y = e.clientY;
    } else if (drag.kind === 'scale') {
      const d1 = Math.hypot(e.clientX - drag.c.x, e.clientY - drag.c.y) || 1;
      scaleItem(it, d1 / drag.d0); drag.d0 = d1;
    } else if (drag.kind === 'rot') {
      let a = (Math.atan2(e.clientY - drag.c.y, e.clientX - drag.c.x) * 180) / Math.PI + 90;
      if (a > 180) a -= 360;
      if (Math.abs(a) < 2) a = 0;
      it.rotate = Math.round(a * 10) / 10;
    } else if (drag.kind === 'pan') {
      panBy(it, e.clientX - drag.x, e.clientY - drag.y);
      drag.x = e.clientX; drag.y = e.clientY;
    }
    redrawSoon();
    return true;
  }
  function pointerup(e) {
    if (!drag) return false;
    const d = drag; drag = null;
    // a photo dropped on the tray of unused photos leaves the spread (its slot stays, empty)
    if (d.kind === 'move' && d.it.kind === 'photo' && d.it.photo && e && document.elementFromPoint(e.clientX, e.clientY)?.closest('#album-tray')) {
      Object.assign(d.it, d.orig); d.it.photo = null; delete d.it.adj; commit();
      toast('Gambar dikeluarkan dari spread.'); return true;
    }
    if (d.kind === 'fill') {
      if (fillRect && (fillRect.w < 0.01 || fillRect.h < 0.02)) fillRect = null;
      fillMode = false; app.draw(); if (fillRect) q('#dz-fill-prompt').focus();
      return true;
    }
    commit();
    return true;
  }
  function dblclick(e) {
    const el = e.target.closest('.ditem'); if (!el) return true;
    const it = design().items.find(i => i.uid === el.dataset.uid);
    if (it?.kind !== 'photo') return true;
    if (!it.photo) { pickPhoto(it); return true; }
    sel = it.uid; pan = pan === it.uid ? null : it.uid; app.draw();
    return true;
  }
  function wheel(e) {
    const it = selItem(); if (!it || it.locked) return false;
    const el = e.target.closest('.ditem'); if (!el || el.dataset.uid !== it.uid) return false;
    e.preventDefault();
    const f = Math.pow(1.08, -e.deltaY / 100);
    if (pan === it.uid) panBy(it, 0, 0, f); else scaleItem(it, f);
    redrawSoon(); clearTimeout(wheel.tm); wheel.tm = setTimeout(commit, 300);
    return true;
  }
  function keydown(e) {
    if (!design()) return false;
    if (e.key === 'Escape' && (sel || pan || fillMode || fillRect)) { sel = null; pan = null; fillMode = false; fillRect = null; app.draw(); return true; }
    const it = selItem(); if (!it) return false;
    if (e.key === 'Delete' || e.key === 'Backspace') { remove(); return true; }
    const step = e.shiftKey ? 0.01 : 0.002, mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step * 3], ArrowDown: [0, step * 3] }[e.key];
    if (mv) { e.preventDefault(); it.x += mv[0]; it.y += mv[1]; commit(); return true; }
    return false;
  }

  // ---- layer actions ----
  function remove() {
    const d = design(), i = d.items.findIndex(x => x.uid === sel); if (i < 0) return;
    d.items.splice(i, 1); sel = null; pan = null; commit();
  }
  function move(dir) {
    const d = design(), i = d.items.findIndex(x => x.uid === sel), j = i + dir;
    if (i < 0 || j < 0 || j >= d.items.length) return;
    [d.items[i], d.items[j]] = [d.items[j], d.items[i]]; commit();
  }

  // ---- wiring ----
  q('#dz-style').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.s === 'template') { tab = 'tpl'; } setStyle(b.dataset.s); };
  q('#dz-shuffle').onclick = () => setStyle('collage');
  q('#dz-tabs').onclick = e => { const b = e.target.closest('button'); if (b) { tab = b.dataset.t; refresh(); } };
  q('#dz-layers').onclick = e => {
    const li = e.target.closest('li'); if (!li) return;
    const it = design().items.find(i => i.uid === li.dataset.uid); if (!it) return;
    if (e.target.closest('.eye')) { it.hidden = !it.hidden; if (it.hidden && sel === it.uid) sel = null; commit(); return; }
    sel = it.uid; pan = null; app.draw();
  };
  q('#dz-up').onclick = () => move(1);
  q('#dz-down').onclick = () => move(-1);
  q('#dz-del').onclick = remove;
  q('#dz-dup').onclick = () => {
    const d = design(), i = d.items.findIndex(x => x.uid === sel); if (i < 0) return;
    const c = { ...d.items[i], uid: uid(), x: d.items[i].x + 0.015, y: d.items[i].y + 0.03, adj: d.items[i].adj && { ...d.items[i].adj } };
    d.items.splice(i + 1, 0, c); sel = c.uid; commit();
  };
  q('#dz-add-text').onclick = () => { const it = textItem({ text: 'Tulis di sini', font: 'script', x: 0.75, y: 0.5 }); design().items.push(it); sel = it.uid; commit(); };
  q('#dz-add-photo').onclick = () => {
    const it = photoItem(null, { x: 0.6, y: 0.3, w: 0.15, h: 0.4 }, { border: design().style === 'collage' ? 0.012 : 0, shadow: design().style === 'collage' });
    design().items.push(it); sel = it.uid; commit(); pickPhoto(it);
  };
  q('#dz-add-png').onchange = async e => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f || !design()) return;
    try {
      const b = await createImageBitmap(f), aspect = b.width / b.height; b.close();
      const w = 0.2, h = (w * A()) / aspect;
      const it = imageItem(f, { x: 0.5 - w / 2, y: Math.max(0, 0.5 - h / 2), w, h }, { name: f.name.replace(/\.[^.]+$/, '') });
      design().items.push(it); sel = it.uid; commit();
    } catch { toast('Fail tu bukan gambar yang boleh dibaca.', { error: true }); }
  };
  q('#dz-bg').oninput = e => { design().bg = e.target.value; app.draw(); };
  q('#dz-bg').onchange = () => commit();
  q('#dz-save-tpl').onclick = async () => {
    const d = design(); if (!d) return toast('Tukar spread ke Bebas, Collage atau Template dulu.', { error: true });
    const t = templateOf(d, A());
    if (!photoSlots(t)) return toast('Spread ni tiada gambar.', { error: true });
    await addTemplate({ name: `Template ${saved.length + 1}`, ...t }, false);
  };
  q('#dz-sketch').onchange = e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) fromSketch(f).catch(err => toast(String(err.message || err), { error: true })); };
  q('#dz-sample').onchange = e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) fromSample(f).catch(err => toast(String(err.message || err), { error: true })); };
  for (const [id, k] of [['#dz-f-style', 'style'], ['#dz-f-n', 'n'], ['#dz-f-orient', 'orient']]) q(id).onchange = e => { filters[k] = k === 'n' ? +e.target.value : e.target.value; templateGrid(); };
  // a template pack: {templates: [{name, slots: [{x, y, w, h, kind, shape, role?}], style?, colour?}]}
  q('#dz-tpl-import').onchange = async e => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
    try {
      const data = JSON.parse(await f.text()), list = Array.isArray(data) ? data : data.templates;
      const ok = (list || []).filter(t => Array.isArray(t.slots) && t.slots.length && t.slots.every(s => [s.x, s.y, s.w, s.h].every(Number.isFinite)));
      if (!ok.length) throw new Error('Tiada template yang sah dalam fail ni.');
      for (const t of ok.reverse()) saved.unshift({ ...t, id: `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, builtin: false, name: String(t.name || 'Template') });
      await saveTemplates(); refresh();
      toast(`${ok.length} template ditambah.`);
    } catch (err) { toast(`${f.name}: ${err.message}`, { error: true }); }
  };
  q('#dz-tpl-grid').onclick = async e => {
    const card = e.target.closest('.tpl'); if (!card) return;
    if (e.target.closest('.tpl-del')) {
      const t = allTemplates().find(x => x.id === card.dataset.id); if (!t) return;
      if (!confirm(`Padam template "${t.name}"?${t.builtin ? ' (Template sedia ada boleh dipulihkan.)' : ''}`)) return;
      if (t.builtin) hiddenIds.push(t.id); else saved = saved.filter(x => x.id !== t.id);
      await saveTemplates(); refresh(); return;
    }
    if (e.target.closest('.tpl-edit')) { editTemplate(card.dataset.id); return; }
    const t = allTemplates().find(t => t.id === card.dataset.id); if (t) setStyle('template', t);
  };
  // ---- change a template: lay it on the spread, let the owner move the boxes (Bebas), save it back ----
  let editing = null;
  function editTemplate(id) {
    const t = allTemplates().find(x => x.id === id); if (!t || !spread()) return;
    setStyle('template', t);
    if (design()) design().style = 'free';
    editing = t; sel = null; commit();
    q('#dz-tpl-edit').hidden = false; q('#dz-tpl-edit span').textContent = t.name;
    toast('Alih dan ubah saiz kotak atas spread, kemudian tekan Simpan perubahan.');
  }
  q('#dz-tpl-edit-cancel').onclick = () => { editing = null; q('#dz-tpl-edit').hidden = true; };
  q('#dz-tpl-edit-save').onclick = async () => {
    const t = editing, d = design(); if (!t || !d) return;
    const name = (await ask('Nama template:', t.name))?.trim(); if (!name) return;
    const next = { ...templateOf(d, A()), name, style: t.style, colour: t.colour };
    if (t.builtin) { hiddenIds.push(t.id); saved.unshift({ ...next, id: `t${Date.now().toString(36)}` }); } // a built-in one: your copy takes its place
    else { const i = saved.findIndex(x => x.id === t.id); saved[i] = { ...saved[i], ...next }; }
    await saveTemplates();
    editing = null; q('#dz-tpl-edit').hidden = true; refresh();
    toast(`Template "${name}" disimpan.`);
  };
  q('#dz-tpl-restore').onclick = async () => { hiddenIds = []; await saveTemplates(); refresh(); toast('Template sedia ada dipulihkan.'); };
  q('#dz-gen-bg').onclick = genBackground;
  q('#dz-fill-mode').onclick = () => { fillMode = true; fillRect = null; sel = null; pan = null; app.draw(); };
  q('#dz-fill-go').onclick = aiFill;
  loadModels();

  // a photo from the tray dropped on the spread: into the photo layer under the pointer, or as a new layer there
  function dropPhoto(id, e) {
    const d = design(); if (!d) return false;
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.ditem.k-photo');
    const it = el && d.items.find(i => i.uid === el.dataset.uid);
    if (it) { it.photo = id; delete it.adj; it.hidden = false; sel = it.uid; }
    else {
      const p = toTrim(e, geo()), a = A(), asp = lib.photos.get(id)?.aspect || 1.5, h = 0.32, w = (h * asp) / a;
      const n = photoItem(id, { x: Math.max(0, Math.min(1 - w, p.x - w / 2)), y: Math.max(0, Math.min(1 - h, p.y - h / 2)), w, h }, { border: d.style === 'collage' ? 0.012 : 0, shadow: d.style === 'collage' });
      d.items.push(n); sel = n.uid;
    }
    commit(); return true;
  }
  // "Set semula": the same style (and template) laid out again with the photos the spread has now
  function restyle() {
    const d = design(); if (!d) return false;
    if (d.style === 'collage') setStyle('collage');
    else if (d.style === 'template') setStyle('template', allTemplates().find(t => t.id === d.tpl) ?? null);
    else { toast('Spread Bebas tiada susunan asal. Pilih Collage atau Template.'); return true; }
    return true;
  }

  return {
    dropPhoto, restyle,
    active: () => !!design(),
    refresh, overlays, pointerdown, pointermove, pointerup, dblclick, wheel, keydown,
    reset() { sel = null; pan = null; drag = null; fillMode = false; fillRect = null; resetHistory(); },
    reloadModels: loadModels,
  };
}
