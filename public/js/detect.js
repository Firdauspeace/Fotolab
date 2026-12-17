import { detectedCut, guidedCut } from './matte.js';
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
// the person mask in the selection colour (red, half see-through), soft alpha kept
function tint(mask) {
  const c = new OffscreenCanvas(mask.width, mask.height), g = c.getContext('2d');
  g.drawImage(mask, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = 'rgba(255,60,60,0.55)'; g.fillRect(0, 0, c.width, c.height);
  return c;
}

async function targetsFor(source, peopleOnly) {
  const found = await boxes(source).catch(() => []);
  const items = peopleOnly ? found.filter(b => b.person).sort((a, b) => a.x - b.x) : found;
  const people = items.some(b => b.person) || peopleOnly ? await personMask(source, 1600).catch(() => null) : null;
  if (!items.length && peopleOnly && people) return [{ name: 'Semua orang', draw: g => g.drawImage(people, 0, 0, g.canvas.width, g.canvas.height) }];
  return items.map((box, i) => ({
    name: (box.person ? 'Orang' : box.label) + ' ' + (i + 1),
    async draw(g) {
      const mask = await detectedCut(source, box, people);
      g.drawImage(mask, 0, 0, g.canvas.width, g.canvas.height);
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
  let revision = 0;
  overlay.addEventListener('pointerdown', () => {
    revision++;
    status.textContent = 'Semak kawasan merah sebelum menjana. Tepi dilembutkan supaya hasil AI bercantum.';
  }, true);
  const reset = () => { revision++; subject = ''; targets.replaceChildren(); status.textContent = 'Pilih kawasan dengan berus atau kesan semula.'; };
  get('ed-clear').addEventListener('click', reset);
  get('ed-accept').addEventListener('click', reset);
  const apply = async items => {
    const ticket = ++revision;
    if (state.pending || !overlay.isConnected) return;
    if (state.before) get('ed-after').click();
    const result = new OffscreenCanvas(overlay.width, overlay.height);
    const g = result.getContext('2d');
    g.save();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#fff';
    status.textContent = 'Sedang membina pilihan…';
    for (const item of items) {
      await item.draw(g);
      if (ticket !== revision || !overlay.isConnected || state.pending || state.tab !== 'fill') return;
    }
    g.restore();
    const ctx = overlay.getContext('2d');
    clear();
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(tint(guidedCut(state.preview, result, result.width, result.height)), 0, 0);
    status.textContent = 'Semak kawasan merah sebelum menjana. Tepi dilembutkan supaya hasil AI bercantum.';
    subject = items.map(x => x.name).join(', ');
    for (const button of targets.children) button.classList.toggle('on', button.textContent === (items.length > 1 ? 'Semua' : subject));
  };
  choices.onclick = async e => {
    const kind = e.target.dataset.kind;
    if (!kind || state.pending) return;
    const request = ++revision;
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
        items = (state.recipe.faces || []).map((face, i) => ({
          name: 'Muka ' + (i + 1),
          draw(g) {
            g.beginPath();
            for (const [x, y] of face.oval) g.lineTo(x * W, y * H);
            g.closePath();
            g.fill();
          },
        }));
      } else items = await targetsFor(state.preview, kind === 'people');
      if (revision !== request || !overlay.isConnected || state.pending || state.tab !== 'fill') return;
      if (!items.length) { status.textContent = 'Tiada padanan. Cuba berus manual.'; return; }

      const add = (label, selection) => {
        const b = document.createElement('button');
        b.textContent = label;
        b.onclick = () => apply(selection).catch(error => { status.textContent = 'Gagal mengesan. ' + error.message; });
        targets.append(b);
      };
      if (items.length > 1) add('Semua', items);
      items.forEach(item => add(item.name, [item]));
      await apply(kind === 'object' ? [items[0]] : items);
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
