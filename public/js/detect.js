import { personMask } from './segment.js';
import { providers } from './ai-client.js';
import { toast } from './ui.js';

let detector;
async function objects(source) {
  if (!detector) {
    const { ObjectDetector, FilesetResolver } = await import('/vendor/mediapipe/vision_bundle.mjs');
    const vision = await FilesetResolver.forVisionTasks('/vendor/mediapipe/wasm');
    detector = await ObjectDetector.createFromOptions(vision, {
      baseOptions: { modelAssetPath: '/models/objects.tflite' }, runningMode: 'IMAGE',
      maxResults: 20, scoreThreshold: 0.32,
    });
  }
  return detector.detect(source).detections.map(({ boundingBox: box, categories: [category] }, i) => ({
    name: (category.categoryName === 'person' ? 'Orang' : category.categoryName) + ' ' + (i + 1),
    draw(g) { g.fillRect(box.originX, box.originY, box.width, box.height); },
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
      if (kind === 'face') {
        await state.faceReady;
        items = (state.recipe.faces || []).map((face, i) => ({
          name: 'Muka ' + (i + 1),
          draw(g) {
            g.beginPath();
            for (const [x,y] of face.oval) g.lineTo(x * overlay.width, y * overlay.height);
            g.closePath(); g.fill();
          },
        }));
      } else if (kind === 'people') {
        const mask = await personMask(state.preview);
        const g = mask.getContext('2d');
        const data = g.getImageData(0, 0, mask.width, mask.height);
        let count = 0;
        for (let i = 0; i < data.data.length; i += 4) {
          const on = data.data[i + 3] > 128;
          if (on) count++;
          data.data[i] = 255; data.data[i+1] = data.data[i+2] = 60;
          data.data[i+3] = on ? 140 : 0;
        }
        g.putImageData(data, 0, 0);
        items = count > 25 ? [{ name:'Semua orang', draw: ctx => ctx.drawImage(mask, 0, 0, overlay.width, overlay.height) }] : [];
      } else items = await objects(state.preview);
      if (!overlay.isConnected || state.pending) return;
      if (!items.length) { status.textContent = 'Tiada padanan. Cuba berus manual.'; return; }
      status.textContent = kind === 'object' ? 'Kotak anggaran. Kemaskan tepi dengan pemadam.' : 'Semak kawasan merah sebelum menjana.';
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
