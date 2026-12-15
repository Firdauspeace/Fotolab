import { $, toast } from './ui.js';
import { providers } from './ai-client.js';

const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export async function openSettings(tab = 'keys') {
  const dlg = $('#settings');
  if (dlg.open) return showTab(tab);
  const config = await (await fetch('/api/config')).json();
  const { profiles, localImageUrl, cloudflareAccountIdConfigured } = config;
  dlg.innerHTML = `
    <div class="set-head"><h2>Tetapan</h2><button id="set-x" class="icon outline" aria-label="Tutup">✕</button></div>
    <div class="seg set-tabs" role="tablist"><button data-t="keys" role="tab">API key</button><button data-t="check" role="tab">Semak AI</button><button data-t="about" role="tab">Tentang</button></div>
    <section id="set-about" class="set-sec" hidden>${aboutHtml(config)}</section>
    <section id="set-check" class="set-sec" hidden></section>
    <section id="set-keys" class="set-sec">
    <label for="provider">Penyedia</label><select id="provider"></select>
    <p class="dim" id="role"></p>
    <div id="slots"></div>
    <p class="dim">Pilih bulatan untuk aktifkan satu slot. Key disimpan dalam settings.json pada komputer ini.</p>
    <p id="settings-error" role="alert"></p>
    <div class="btns"><button id="set-close">Batal</button><button class="primary" id="set-save">Simpan</button></div>
    </section>`;
  dlg.querySelector('.set-tabs').onclick = e => { const b = e.target.closest('[data-t]'); if (b) showTab(b.dataset.t); };
  $('#set-x').onclick = () => dlg.close();
  checkUi(profiles);
  updateUi();
  const select = $('#provider');
  const drafts = {};
  for (const [id, label] of Object.entries(providers)) {
    const count = profiles[id].slots.filter(Boolean).length;
    select.add(new Option(label + (id === 'local-image' ? '  ·  tanpa key' : '  ·  ' + count + '/5'), id));
  }
  function render() {
    const id = select.value;
    const profile = profiles[id];
    $('#role').textContent = ({
      chatgpt: 'Profil berasingan yang menggunakan key API OpenAI. Langganan ChatGPT berasingan.',
      ollama: 'Key ini untuk Ollama Cloud. Untuk model tempatan, pilih Ollama tempatan dalam AI Fill.',
      fal: 'Penjanaan gambar dengan Flux Fill.',
      deepseek: 'Pembantu prompt teks dan analisis visual. Bukan model penjana imej.',
      zai: 'Pembantu prompt teks. GLM-Image melalui API ini menjana imej daripada prompt, bukan mengedit foto bertopeng.',
      nvidia: 'Pembantu prompt teks NVIDIA NIM.',
      cloudflare: 'Workers AI perlu API Token dan Account ID Cloudflare. FLUX Fill Pro menyunting kawasan bertopeng.',
      'local-image': 'Tanpa API key. Sambung ke Stable Diffusion WebUI atau Forge yang berjalan pada komputer ini dengan --api.',
    })[id] || (['anthropic', 'groq'].includes(id) ? 'Pembantu prompt untuk AI Fill.' : 'Pembantu prompt dan penjanaan gambar.');
    const group = drafts[id] ??= document.createElement('div');
    $('#slots').replaceChildren(group);
    if (group.children.length) return;
    if (id === 'local-image') {
      const row = document.createElement('div'); row.className = 'key-row';
      row.innerHTML = '<label for="local-image-url">Alamat lokal</label><input id="local-image-url" type="url" autocomplete="off">';
      row.querySelector('input').value = localImageUrl || 'http://127.0.0.1:7860';
      group.append(row); return;
    }
    if (id === 'cloudflare') {
      const row = document.createElement('div'); row.className = 'key-row';
      row.innerHTML = '<label for="cloudflare-account-id">Account ID</label><input id="cloudflare-account-id" type="password" autocomplete="off">';
      row.querySelector('input').placeholder = cloudflareAccountIdConfigured ? 'Tersimpan · biar kosong untuk kekal' : 'Account ID 32 aksara';
      group.append(row);
    }
    for (const [i, used] of profile.slots.entries()) {
      const row = document.createElement('div');
      row.className = 'key-row';
      row.innerHTML = '<label><input type="radio" name="slot-' + id + '" value="' + (i+1) + '"> Slot ' + (i+1) + '</label>' +
        '<input type="password" autocomplete="off" aria-label="API key slot ' + (i+1) + '">' +
        '<button class="outline">Padam</button>';
      const [radio, input] = row.querySelectorAll('input');
      radio.checked = i + 1 === profile.active;
      input.id = id === 'gemini' ? 'key-' + i : id + '-key-' + i;
      input.placeholder = used ? 'Tersimpan · biar kosong untuk kekal' : 'Masukkan key';
      input.oninput = () => {
        delete input.dataset.clear;
        if (input.value && !profile.slots.some(Boolean) && !group.querySelector('input[type=password]:not(:placeholder-shown):not(#' + input.id + ')')) radio.checked = true;
      };
      row.querySelector('button').onclick = () => {
        input.value = '';
        input.dataset.clear = '1';
        input.placeholder = 'Akan dipadam apabila disimpan';
      };
      group.append(row);
    }
  }
  select.onchange = render;
  render();
  $('#set-close').onclick = () => dlg.close();
  dlg.onclose = () => { dlg.replaceChildren(); };
  $('#set-save').onclick = async () => {
    const body = {};
    for (const [id, group] of Object.entries(drafts)) {
      if (id === 'local-image') { body.localImageUrl = group.querySelector('#local-image-url').value.trim(); continue; }
      if (id === 'cloudflare') {
        const accountId = group.querySelector('#cloudflare-account-id').value.trim();
        if (accountId) body.cloudflareAccountId = accountId;
      }
      if (!profiles[id].slots.length) continue;
      const active = Number(group.querySelector('input:checked').value);
      const used = [...profiles[id].slots];
      group.querySelectorAll('input[type=password]').forEach((input, i) => {
        if (!input.value.trim() && !input.dataset.clear) return;
        body[id + 'Key' + (i ? i + 1 : '')] = input.value.trim();
        used[i] = !!input.value.trim();
      });
      if (used.some(Boolean) && !used[active - 1]) {
        select.value = id;
        render();
        $('#settings-error').textContent = 'Pilih slot yang mempunyai key.';
        return;
      }
      body[id + 'Slot'] = active;
    }
    const save = $('#set-save');
    save.disabled = true;
    try {
      const response = await fetch('/api/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!response.ok) throw new Error('Tetapan gagal disimpan.');
      dlg.close();
      document.dispatchEvent(new Event('keys-changed'));
      toast('Tetapan disimpan.');
    } catch (error) { if (dlg.open) $('#settings-error').textContent = error.message; }
    finally { save.disabled = false; }
  };
  dlg.showModal();
  showTab(tab);
}

function showTab(t) {
  for (const b of document.querySelectorAll('.set-tabs [data-t]')) { b.classList.toggle('on', b.dataset.t === t); b.setAttribute('aria-selected', b.dataset.t === t); }
  for (const k of ['keys', 'check', 'about']) $('#set-' + k).hidden = k !== t;
}

// ---- Semak AI: does the saved key work, and do the model names in config.js exist for it? ----
function checkUi(profiles) {
  const box = $('#set-check');
  const ids = Object.keys(providers).filter(id => id !== 'local-image' && (id === 'gemini' || profiles[id]?.slots.some(Boolean)));
  box.innerHTML = `<p class="dim">Semak sama ada API key sah dan nama model AI wujud untuk key tu. Tiada gambar dijana, jadi tiada caj.</p>
    <div class="check-list">${ids.map(id => `<div class="check-row" data-p="${id}">
      <div class="check-top"><b>${esc(providers[id])}</b><span class="dim small">${profiles[id]?.slots.some(Boolean) ? 'Ada key' : 'Tiada key'}</span><button class="outline">Semak</button></div>
      <div class="check-out"></div></div>`).join('')}</div>
    <button id="check-all" class="primary">Semak semua</button>`;
  const run = async row => {
    const out = row.querySelector('.check-out'), btn = row.querySelector('button');
    btn.disabled = true; out.innerHTML = '<span class="dim small">Menyemak…</span>';
    let r;
    try { r = await (await fetch('/api/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ provider: row.dataset.p }) })).json(); }
    catch (e) { r = { ok: false, error: e.message }; }
    btn.disabled = false;
    if (r.ok === false) { out.innerHTML = `<p class="bad">✕ ${esc(r.error)}</p>`; return; }
    const lines = (r.models ?? []).map(m => `<li class="${m.found === false ? 'bad' : m.found ? 'good' : ''}">${m.found === false ? '✕' : m.found ? '✓' : '•'} ${esc(m.label)} <code>${esc(m.model)}</code>${m.found === false ? ' · tiada untuk key ni' : ''}</li>`).join('');
    const sug = r.ok && r.models.some(m => m.found === false) && r.suggest?.length
      ? `<p class="dim small">Model gambar yang ada untuk key ni: ${r.suggest.slice(0, 10).map(x => `<code>${esc(x)}</code>`).join(' ')}</p>` : '';
    out.innerHTML = (r.ok ? '<p class="good">✓ Key sah</p>' : `<p class="dim small">${esc(r.note)}</p>`) + `<ul>${lines}</ul>` + sug;
  };
  box.querySelectorAll('.check-row').forEach(row => { row.querySelector('button').onclick = () => run(row); });
  $('#check-all').onclick = () => box.querySelectorAll('.check-row').forEach(run);
}

// ---- Tentang ----
function aboutHtml(c) {
  const desktop = /Electron/.test(navigator.userAgent);
  const date = c.released ? new Date(c.released + 'T00:00:00').toLocaleDateString('ms-MY', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const models = (c.models ?? []).map(m => `<li>${m.enabled ? '<span class="good">✓</span>' : '<span class="dim">–</span>'} ${esc(m.label)} <span class="dim small">${m.enabled ? 'sedia' : 'tiada key'}</span></li>`).join('');
  return `
    <div class="about-head"><span class="about-logo" aria-hidden="true"><span class="mark"></span></span>
      <div><b class="about-name">FotoLab</b><div class="dim">Versi ${esc(c.version)}${date ? ' · ' + date : ''}</div></div></div>
    <div id="upd-box" class="upd-box"><span id="upd-text" class="dim">Menyemak versi…</span><button id="upd-btn" class="outline" hidden>Semak update</button></div>
    <dl class="about-facts">
      <dt>Mod</dt><dd>${desktop ? 'App desktop (.exe)' : 'Browser (Mula FotoLab)'}</dd>
      <dt>Data & key</dt><dd>${c.dataDir ? `<code>${esc(c.dataDir)}</code>` : 'Dalam folder app'}<br><span class="dim small">Gambar, preset dan album disimpan dalam app pada komputer ini. Fail asal tak diubah.</span></dd>
    </dl>
    <h3>Apa yang ada</h3>
    <ul class="about-list">
      <li><b>Gambar</b>: import JPEG, PNG dan RAW (NEF, CR3, CR2, ARW, RAF, DNG…), maklumat kamera, susun ikut folder / tarikh / kamera / babak, preset .xmp / .cube dan preset sendiri, export resolusi penuh</li>
      <li><b>Pilih</b>: tanda gambar kabur, mata tutup dan berulang; bintang, Lindungi, Banding</li>
      <li><b>Editor</b>: Develop RAW (12 slider + lensa), putar 90°, Sync dan Samakan warna, warna, kulit, crop dan luaskan, AI Fill, buang latar, layer, undo</li>
      <li><b>Album</b>: 100 template (6 gaya), tema, export PDF dan semakan cetak, Kemas, Collage, Template, sketch jadi template, latar AI, cover dan teks, 50 font</li>
    </ul>
    <h3>Model AI (perlu key)</h3><ul class="about-list">${models}</ul>
    <h3>AI dalam komputer (tanpa key)</h3>
    <ul class="about-list"><li>Pengesan muka</li><li>Buang latar (orang)</li><li>Pengesan objek</li></ul>
    <h3>Apa baru</h3>
    <ul class="about-list">
      <li><b>0.13.0</b>: putar 90°, lens correction (herotan dan bucu gelap)</li>
      <li><b>0.12.0</b>: cetak album: panduan bleed dan kawasan selamat, PDF, DPI, bleed, sRGB / Adobe RGB, semakan cetak, album tegak dan segi empat</li>
      <li><b>0.11.0</b>: 100 template album dalam 6 gaya, tema album (bingkai, jarak, corak), nama pasangan dan tarikh, urus spread, gambar terbaik ikut bintang, Undo seluruh album</li>
      <li><b>0.10.0</b>: bintang, Lindungi dan Banding dalam tab Pilih; retouch seorang demi seorang, kurangkan kilat, jerawat; muka kecil dalam gambar berkumpulan dikesan</li>
      <li><b>0.9.0</b>: skrin Export (saiz, DPI, nama fail, EXIF, watermark, folder, semakan), tapis Dah edit / Belum edit, Sebelum / Selepas di grid, lihat besar</li>
      <li><b>0.8.0</b>: Sync setting terpilih, Samakan warna satu majlis, preset sendiri, pratonton dan Undo untuk edit pukal</li>
      <li><b>0.7.0</b>: RAW sebenar dari cakera, tab Develop (12 slider), maklumat kamera, susun ikut folder / tarikh / kamera / babak, Pause dan Batal</li>
      <li><b>0.6.0</b>: update automatik dari GitHub (FotoLab-Setup)</li>
      <li><b>0.5.0</b>: Tetapan di atas kiri, Semak AI, halaman Tentang</li>
      <li><b>0.4.0</b>: editor baru dari ChatGPT digabung dengan Design Creator album</li>
    </ul>
    <h3>Kredit</h3>
    <p class="dim small">MediaPipe (Apache 2.0) · LibRaw (LGPL 2.1 / CDDL) · Electron (MIT) · ikon Lucide (ISC) · font Google Fonts (OFL / Apache 2.0) · Plus Jakarta Sans dan Inter (OFL)</p>`;
}

// ---- update (installed desktop app only) ----
const UPD_TEXT = {
  idle: 'Tekan Semak update untuk cari versi baru.', checking: 'Sedang mencari versi baru…', latest: 'Ini versi terkini.',
};
async function updateUi() {
  const text = $('#upd-text'), btn = $('#upd-btn');
  const call = async (body) => {
    const r = await fetch('/api/update', body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
    return r.ok ? r.json() : null;
  };
  const show = st => {
    if (!$('#upd-text')) return;
    if (!st || !st.supported) {
      text.textContent = /Electron/.test(navigator.userAgent)
        ? 'Update automatik hanya untuk FotoLab yang di-install (FotoLab-Setup). Versi portable perlu dimuat turun semula.'
        : 'Mod browser: muat turun FotoLab.zip yang baru untuk update.';
      btn.hidden = true; return;
    }
    btn.hidden = false; btn.disabled = ['checking', 'downloading'].includes(st.status);
    if (st.status === 'downloading') text.textContent = `Memuat turun versi ${st.available}… ${st.percent}%`;
    else if (st.status === 'ready') text.textContent = `Versi ${st.available} sedia dipasang.`;
    else if (st.status === 'error') text.textContent = `Tak dapat semak update: ${st.error}`;
    else text.textContent = UPD_TEXT[st.status] ?? UPD_TEXT.idle;
    btn.textContent = st.status === 'ready' ? 'Mula semula & update' : 'Semak update';
    btn.classList.toggle('primary', st.status === 'ready'); btn.classList.toggle('outline', st.status !== 'ready');
    btn.onclick = async () => show(await call(st.status === 'ready' ? { install: true } : {}));
    if (['checking', 'downloading'].includes(st.status)) setTimeout(async () => show(await call()), 1000);
  };
  try { show(await call()); } catch { show(null); }
}
