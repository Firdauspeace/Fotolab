import { $, toast } from './ui.js';

export async function openSettings() {
  const dlg = $('#settings');
  const s = await (await fetch('/api/settings')).json();
  const state = on => (on ? '✓ sudah ada' : 'belum ada');
  dlg.innerHTML = `
    <h2 style="margin-top:0">Tetapan</h2>
    <p class="note" style="color:var(--dim)">Key disimpan dalam komputer ni sahaja. Biarkan kosong untuk kekalkan key lama.</p>
    <label for="set-gemini">Google Gemini API key (Nano Banana) — <span>${state(s.gemini)}</span></label>
    <input id="set-gemini" type="password" placeholder="AIza…" autocomplete="off">
    <div class="note" style="color:var(--dim);font-size:12px">Dapatkan di <a href="https://aistudio.google.com/apikey" target="_blank">aistudio.google.com/apikey</a></div>
    <label for="set-fal">fal.ai API key (Flux) — <span>${state(s.fal)}</span></label>
    <input id="set-fal" type="password" placeholder="xxxxxxxx:xxxxxxxx" autocomplete="off">
    <div class="note" style="color:var(--dim);font-size:12px">Dapatkan di <a href="https://fal.ai/dashboard/keys" target="_blank">fal.ai/dashboard/keys</a></div>
    <div class="btns">
      <button id="set-clear" class="ghost">Buang semua key</button>
      <button id="set-close">Tutup</button>
      <button id="set-save" class="primary">Simpan</button>
    </div>`;
  const send = async body => {
    const r = await fetch('/api/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    return j;
  };
  $('#set-close').onclick = () => dlg.close();
  $('#set-save').onclick = async () => {
    const body = {};
    if ($('#set-gemini').value.trim()) body.geminiKey = $('#set-gemini').value;
    if ($('#set-fal').value.trim()) body.falKey = $('#set-fal').value;
    try { await send(body); toast('Tetapan disimpan.'); dlg.close(); } catch (e) { toast(e.message, { error: true }); }
  };
  $('#set-clear').onclick = async () => {
    if (!confirm('Buang kedua-dua API key?')) return;
    try { await send({ geminiKey: '', falKey: '' }); toast('Key dibuang.'); dlg.close(); } catch (e) { toast(e.message, { error: true }); }
  };
  dlg.showModal();
}
