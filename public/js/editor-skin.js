// Editor tab "Kulit": retouch for all faces or one person at a time (group photos).
// recipe.retouch = {smooth, detail, shine, blemish, people: [override | {on:false} | null per face]}
import { $ } from './ui.js';
import { hasRetouch } from './core/retouch.js';

const SLIDERS = [['smooth', 'Licin', 0], ['detail', 'Tekstur kulit', 50], ['shine', 'Kurangkan kilat', 0], ['blemish', 'Jerawat & bintik', 0], ['area', 'Saiz kawasan muka', 100, 50, 180],
  ['fine', 'Perincian halus', 0, -100, 100], ['medium', 'Perincian sederhana', 0, -100, 100],
  ['large', 'Perincian kasar', 0, -100, 100], ['warm', 'Hangat', 0], ['cool', 'Sejuk', 0],
  ['skinRange', 'Julat kulit', 50], ['body', 'Leher & tangan', 0]];

const unit = k => (k === 'area' ? '%' : '');

export const skinPanelHtml = `
<section class="ed-panel" id="panel-skin" hidden>
  <button class="outline" id="ed-skin-auto" disabled>Retouch auto</button><span class="badge-blue" id="ed-faces">Mengesan muka…</span>
  <div class="people" id="ed-people" hidden></div>
  <label class="check" id="ed-person-on-row" hidden><input type="checkbox" id="ed-person-on"> Retouch muka ni</label>
  ${SLIDERS.map(([k, label, v, min = 0, max = 100]) => `<label class="slider"><span>${label} <output id="ed-${k}-out">${v}${unit(k)}</output></span><input id="ed-${k}" type="range" min="${min}" max="${max}" value="${v}"></label>`).join('')}
  <p class="dim small">Leher &amp; tangan meluaskan retouch ke kulit badan yang dikesan. Laras perincian ke kiri untuk lembutkan atau ke kanan untuk tajamkan.</p>
  <button class="outline" id="ed-person-reset" hidden>Ikut tetapan semua muka</button>
  <p class="dim" id="ed-skin-note">Mata, kening dan bibir tak disentuh. Klik muka atas gambar untuk laras seorang sahaja.</p>
</section>`;

let S = null, ctx = null; // editor state, {draw, save}
const who = () => S.skinFace ?? -1; // -1 = all faces
const faces = () => S.recipe.faces || [];
const tidy = r => (r && (hasRetouch(r) || r.body || (r.skinRange ?? 50) !== 50 || r.people?.some(Boolean) || (r.area && r.area !== 100)) ? r : null);

function values() {
  const r = S.recipe.retouch || {}, i = who(), p = i >= 0 ? r.people?.[i] : null;
  return Object.fromEntries(SLIDERS.map(([k, , d]) => [k, p?.[k] ?? r[k] ?? d]));
}

export function syncSkin(state) {
  S = state ?? S; if (!S || !$('#panel-skin')) return;
  const n = faces().length, i = who(), r = S.recipe.retouch, p = i >= 0 ? r?.people?.[i] : null;
  if (i >= n) S.skinFace = -1;
  const box = $('#ed-people');
  box.hidden = n < 2;
  box.replaceChildren(...[-1, ...faces().map((_, k) => k)].map(k => {
    const b = document.createElement('button');
    b.dataset.face = k; b.textContent = k < 0 ? 'Semua muka' : `Muka ${k + 1}`;
    const off = k >= 0 && r?.people?.[k]?.on === false, own = k >= 0 && r?.people?.[k] && !off;
    b.className = (k === who() ? 'on ' : '') + (off ? 'off' : own ? 'own' : '');
    return b;
  }));
  $('#ed-person-on-row').hidden = i < 0;
  $('#ed-person-on').checked = p?.on !== false;
  $('#ed-person-reset').hidden = i < 0 || !p;
  const v = values(), disabled = !n || (i >= 0 && p?.on === false);
  for (const [k] of SLIDERS) { $(`#ed-${k}`).value = v[k]; $(`#ed-${k}-out`).textContent = v[k] + unit(k); $(`#ed-${k}`).disabled = disabled; }
  marks();
}

// numbered boxes over the faces (Kulit tab shows the whole photo, so normalised face coords map directly)
export function marks() {
  const wrap = $('#ed-canvas')?.parentElement; if (!wrap || !S) return;
  let m = wrap.querySelector('.face-marks');
  if (!m) { m = document.createElement('div'); m.className = 'face-marks'; wrap.append(m); m.onclick = e => { const b = e.target.closest('[data-face]'); if (b) pick(+b.dataset.face); }; }
  m.hidden = S.tab !== 'skin' || S.before || S.split || faces().length < 1;
  if (m.hidden) return;
  const r = S.recipe.retouch;
  m.replaceChildren(...faces().map((f, k) => {
    const xs = f.oval.map(p => p[0]), ys = f.oval.map(p => p[1]), area = (r?.people?.[k]?.area ?? r?.area ?? 100) / 100;
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const w = (Math.max(...xs) - Math.min(...xs)) * area, h = (Math.max(...ys) - Math.min(...ys)) * area, b = document.createElement('button');
    Object.assign(b.style, { left: `${(cx - w / 2) * 100}%`, top: `${(cy - h / 2) * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });
    b.dataset.face = k; b.title = `Muka ${k + 1}`;
    b.className = 'face-mark' + (k === who() ? ' on' : '') + (r?.people?.[k]?.on === false ? ' off' : '');
    b.innerHTML = `<span>${k + 1}</span>`;
    return b;
  }));
}

function pick(i) { S.skinFace = i; syncSkin(); }

function set(changes) {
  const r = { ...(S.recipe.retouch || {}) }, i = who();
  if (i < 0) Object.assign(r, changes);
  else {
    const people = [...(r.people || [])];
    while (people.length < faces().length) people.push(null);
    people[i] = { ...(people[i] || {}), ...changes };
    r.people = people;
  }
  S.recipe.retouch = tidy(r);
}

export function wireSkin(state, { draw, save }) {
  S = state; ctx = { draw, save };
  let t = null;
  const changed = () => { clearTimeout(t); const mine = S; t = setTimeout(async () => { if (S !== mine) return; await ctx.save(); await ctx.draw(); }, 150); };
  for (const [k] of SLIDERS) {
    $(`#ed-${k}`).oninput = () => { $(`#ed-${k}-out`).textContent = $(`#ed-${k}`).value + unit(k); set({ [k]: +$(`#ed-${k}`).value }); syncSkin(); changed(); };
  }
  $('#ed-people').onclick = e => { const b = e.target.closest('[data-face]'); if (b) pick(+b.dataset.face); };
  $('#ed-person-on').onchange = () => {
    const on = $('#ed-person-on').checked, i = who(), r = { ...(S.recipe.retouch || {}) }, people = [...(r.people || [])];
    while (people.length < faces().length) people.push(null);
    people[i] = on ? (people[i]?.on === false ? null : people[i]) : { on: false };
    r.people = people; S.recipe.retouch = tidy(r);
    syncSkin(); changed();
  };
  $('#ed-person-reset').onclick = () => {
    const r = { ...(S.recipe.retouch || {}) }, people = [...(r.people || [])];
    people[who()] = null; r.people = people; S.recipe.retouch = tidy(r);
    syncSkin(); changed();
  };
  $('#ed-skin-auto').onclick = async () => {
    if (!faces().length) return;
    S.skinFace = -1;
    S.recipe.retouch = tidy({ ...(S.recipe.retouch || {}), smooth: 45, detail: 65, shine: 30, blemish: 40 });
    syncSkin(); await ctx.draw(); await ctx.save();
  };
}
