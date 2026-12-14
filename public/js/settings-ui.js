import { $, toast } from './ui.js';
import { providers } from './ai-client.js';

export async function openSettings() {
  const dlg = $('#settings');
  if (dlg.open) return;
  const { profiles, localImageUrl, cloudflareAccountIdConfigured } = await (await fetch('/api/config')).json();
  dlg.innerHTML = `
    <h2>Tetapan API key</h2>
    <label for="provider">Penyedia</label><select id="provider"></select>
    <p class="dim" id="role"></p>
    <div id="slots"></div>
    <p class="dim">Pilih bulatan untuk aktifkan satu slot. Key disimpan dalam settings.json pada komputer ini.</p>
    <p id="settings-error" role="alert"></p>
    <div class="btns"><button id="set-close">Batal</button><button class="primary" id="set-save">Simpan</button></div>`;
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
}
