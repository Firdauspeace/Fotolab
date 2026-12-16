import { personMask } from './segment.js';
import { providers } from './ai-client.js';
import { toast } from './ui.js';

let detector;
export async function detectBoxes(source) { return boxes(source); }
async function boxes(source) {
  if (!detector) {
    const { ObjectDetector, FilesetResolver } = await import('/vendor/mediapipe/vision_bundle.mjs');
    const vision = await FilesetResolver.forVisionTasks('/vendor/mediapipe/wasm');
    detector = await ObjectDetector.createFromOptions(vision, {
      baseOptions: { modelAssetPath: '/models/objects.tflite' }, runningMode: 'IMAGE',
      maxResults: 20, scoreThreshold: 0.32,
    });
  }
  return detector.detect(source).detections.map(({ boundingBox: b, categories: [c] }) => ({ person: c.categoryName === 'person', label: c.categoryName, x: b.originX, y: b.originY, w: b.width, h: b.height }));
}
// soft, slightly widened edge: the AI blends the new picture in without a hard, jagged border
const soft = (g, px, fn) => { g.save(); g.filter = `blur(${Math.max(1, px)}px)`; fn(); g.restore(); fn(); };
const edge = W => Math.round(W * 0.004);
// the person mask in the selection colour (red, half see-through), soft alpha kept
function tint(mask) {
  const c = new OffscreenCanvas(mask.width, mask.height), g = c.getContext('2d');
  g.drawImage(mask, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = 'rgba(255,60,60,0.55)'; g.fillRect(0, 0, c.width, c.height);
  return c;
}

// people: the cut-out of each person (segmentation inside their box), not a rectangle
async function people(source, W, H) {
  const [raw, found] = await Promise.all([personMask(source, 1600), boxes(source)]), mask = tint(raw);
  const sx = W / source.width, sy = H / source.height;
  const draw = (g, box) => soft(g, edge(W), () => {
    if (!box) return g.drawImage(mask, 0, 0, W, H);
    g.save(); g.beginPath(); g.rect(box.x * sx, box.y * sy, box.w * sx, box.h * sy); g.clip(); g.drawImage(mask, 0, 0, W, H); g.restore();
  });
  const persons = found.filter(b => b.person).sort((a, b) => a.x - b.x).map(b => {
    const m = 0.08; return { x: b.x - b.w * m, y: b.y - b.h * m, w: b.w * (1 + 2 * m), h: b.h * (1 + 2 * m) };
  });
  const items = persons.map((box, i) => ({ name: `Orang ${i + 1}`, draw: g => draw(g, box) }));
  return items.length ? items : [{ name: 'Semua orang', draw: g => draw(g, null) }];
}
async function objects(source, W, H) {
  const sx = W / source.width, sy = H / source.height, raw = await personMask(source, 1600).catch(() => null), mask = raw && tint(raw);
  return (await boxes(source)).map((b, i) => ({
    name: (b.person ? 'Orang' : b.label) + ' ' + (i + 1),
    draw(g) {
      soft(g, edge(W), () => {
        if (b.person && mask) { g.save(); g.beginPath(); g.rect(b.x * sx, b.y * sy, b.w * sx, b.h * sy); g.clip(); g.drawImage(mask, 0, 0, W, H); g.restore(); }
        else { g.beginPath(); g.roundRect(b.x * sx, b.y * sy, b.w * sx, b.h * sy, Math.min(b.w * sx, b.h * sy) * 0.08); g.fill(); }
      });
    },
  }));
}

export const detectionPanel = `
  <div class="step">
    <h3>Kesan pada gambar</h3>
    <div id="detect"><button data-kind="face">Muka</button><button data-kind="people">Orang</button><button data-kind="object">Objek</button></div>
    <div id="targets"></div>
    <small class="dim" id="detect-status" role="status">Pengesanan tempatan atau pilih dengan berus.</small>
  </div>`;
export const assistantPanel = `
  <details><summary>Pembantu prompt</summary>
    <div class="step"><select id="writer" aria-label="Pembantu prompt"></select>
    <input id="local-model" type="text" value="gemma3" aria-label="Nama model Ollama tempatan" hidden>
    <button id="suggest">Cadangkan prompt</button>
    <small class="dim">Pembantu menerima teks dan label pilihan sahaja.</small></div>
  </details>`;

export function loadAssistants(profiles) {
  const sel = document.querySelector('#writer');
  const previous = sel.value;
  sel.replaceChildren();
  for (const [id, label] of Object.entries(providers)) {
    if (['fal', 'cloudflare', 'local-image'].includes(id)) continue;
    const profile = profiles[id], active = profile.slots.some(Boolean);
    const option = new Option(label + (active ? ' · ' + profile.active : ' · tiada key'), id);
    option.disabled = !active;
    sel.add(option);
  }
  sel.add(new Option('Ollama tempatan', 'local'));
  sel.value = [...sel.options].find(o => o.value === previous && !o.disabled)?.value || [...sel.options].find(o => !o.disabled).value;
  sel.onchange();
}

export function wireDetection(state, clear) {
  const get = id => document.getElementById(id);
  const overlay = get('ed-overlay'), status = get('detect-status'), targets = get('targets');
  const choices = get('detect'), prompt = get('ed-prompt'), writer = get('writer');
  let subject = '';
  const reset = () => { subject = ''; targets.replaceChildren(); status.textContent = 'Pilih kawasan dengan berus atau kesan semula.'; };
  get('ed-clear').addEventListener('click', reset);
  get('ed-accept').addEventListener('click', reset);
  const apply = items => {
    if (state.pending || !overlay.isConnected) return;
    if (state.before) get('ed-after').click();
    clear();
    const g = overlay.getContext('2d');
    g.save();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(255,60,60,0.55)';
    for (const item of items) item.draw(g);
    g.restore();
    subject = items.map(x => x.name).join(', ');
    for (const button of targets.children) button.classList.toggle('on', button.textContent === (items.length > 1 ? 'Semua' : subject));
  };
  choices.onclick = async e => {
    const kind = e.target.dataset.kind;
    if (!kind || state.pending) return;
    const buttons = [...choices.children];
    buttons.forEach(b => { b.disabled = true; b.classList.toggle('on', b === e.target); });
    status.textContent = 'Sedang mengesan…';
    targets.replaceChildren();
    clear(); subject = '';
    try {
      let items;
      const W = overlay.width, H = overlay.height;
      if (kind === 'face') {
        await state.faceReady;
        // the face outline, a little wider and up to the hairline, with a soft edge
        items = (state.recipe.faces || []).map((face, i) => ({
          name: 'Muka ' + (i + 1),
          draw(g) {
            const xs = face.oval.map(p => p[0]), ys = face.oval.map(p => p[1]);
            const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, top = Math.min(...ys), hgt = Math.max(...ys) - top;
            soft(g, edge(W), () => {
              g.beginPath();
              face.oval.forEach(([x, y], k) => { const px = (cx + (x - cx) * 1.08) * W, py = (cy + (y - cy) * 1.08 - (y < cy ? hgt * 0.06 * (cy - y) / (cy - top || 1) : 0)) * H; k ? g.lineTo(px, py) : g.moveTo(px, py); });
              g.closePath(); g.fill();
            });
          },
        }));
      } else if (kind === 'people') items = await people(state.preview, W, H);
      else items = await objects(state.preview, W, H);
      if (!overlay.isConnected || state.pending) return;
      if (!items.length) { status.textContent = 'Tiada padanan. Cuba berus manual.'; return; }
      status.textContent = kind === 'object' ? 'Orang ikut bentuk badan; objek lain ikut kotak. Kemaskan dengan berus atau pemadam.' : 'Semak kawasan merah sebelum menjana. Tepi dilembutkan supaya hasil AI bercantum.';
      const add = (label, selection) => {
        const b = document.createElement('button');
        b.textContent = label;
        b.onclick = () => apply(selection);
        targets.append(b);
      };
      if (items.length > 1) add('Semua', items);
      items.forEach(item => add(item.name, [item]));
      apply(kind === 'object' ? [items[0]] : items);
    } catch (error) { status.textContent = 'Gagal mengesan. ' + error.message; }
    finally { buttons.forEach(b => b.disabled = false); }
  };
  writer.onchange = () => { get('local-model').hidden = writer.value !== 'local'; };
  get('suggest').onclick = async e => {
    const button = e.currentTarget, original = prompt.value;
    button.disabled = true; button.textContent = 'Menulis…';
    try {
      const res = await fetch('/api/assist', { method:'POST', headers:{'content-type':'application/json'},
        body: JSON.stringify({ provider:writer.value, localModel:get('local-model').value.trim(), prompt:original, target:subject }) });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error);
      if (prompt.value === original) prompt.value = result.prompt;
    } catch (error) { toast(error.message, {error:true}); }
    finally { button.disabled = false; button.textContent = 'Cadangkan prompt'; }
  };
}
