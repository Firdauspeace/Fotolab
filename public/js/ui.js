export const $ = s => document.querySelector(s);

export function toast(msg, { error = false, ms = 5000, action = null } = {}) {
  const el = document.createElement('div');
  el.className = 'toast' + (error ? ' error' : '');
  el.textContent = msg;
  if (action) { // e.g. Undo after a bulk change
    const b = document.createElement('button');
    b.className = 'toast-act'; b.textContent = action.label;
    b.onclick = () => { el.remove(); action.onClick(); };
    el.append(b);
  }
  $('#toasts').append(el);
  setTimeout(() => el.remove(), error ? ms * 2 : ms);
}

export function progress(done, total, label = '') {
  const bar = $('#progress');
  if (done >= total) { bar.hidden = true; if (job && job.label === label) endJob(); return; }
  bar.hidden = false;
  bar.querySelector('div').style.width = `${(done / total) * 100}%`;
  bar.querySelector('span').textContent = `${label} ${done}/${total}`;
}

// Pause / Batal on the progress bar for long jobs (import, export).
let job = null;
export function startJob(label) {
  const waiters = [];
  const j = job = { label, paused: false, cancelled: false,
    // resolves true to go on, false once cancelled; waits while paused
    async gate() { while (j.paused && !j.cancelled) await new Promise(r => waiters.push(r)); return !j.cancelled; },
    wake() { waiters.splice(0).forEach(r => r()); } };
  const bar = $('#progress'), pause = bar.querySelector('#prog-pause'), cancel = bar.querySelector('#prog-cancel');
  pause.hidden = cancel.hidden = false; pause.textContent = 'Pause';
  pause.onclick = () => { j.paused = !j.paused; pause.textContent = j.paused ? 'Sambung' : 'Pause'; bar.classList.toggle('paused', j.paused); j.wake(); };
  cancel.onclick = () => { j.cancelled = true; cancel.disabled = true; j.wake(); };
  cancel.disabled = false;
  return j;
}
export function endJob() {
  const bar = $('#progress');
  bar.querySelector('#prog-pause').hidden = bar.querySelector('#prog-cancel').hidden = true;
  bar.classList.remove('paused'); job = null;
}

// Run async jobs with limited concurrency.
export async function pool(items, n, fn) {
  const q = [...items];
  await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) await fn(q.shift()); }));
}

// Ask for a name (the desktop app has no window.prompt). -> the text, or null when cancelled.
export function ask(message, value = '') {
  return new Promise(resolve => {
    const dlg = document.createElement('dialog'); dlg.className = 'ask-dlg';
    dlg.innerHTML = '<form method="dialog"><label class="ask-msg"></label><input class="ask-in" type="text" autocomplete="off"><div class="ask-btns"><button value="cancel" class="outline" formnovalidate>Batal</button><button value="ok" class="primary">OK</button></div></form>';
    dlg.querySelector('.ask-msg').textContent = message;
    const inp = dlg.querySelector('.ask-in'); inp.value = value ?? '';
    document.body.append(dlg);
    dlg.onclose = () => { const v = dlg.returnValue === 'ok' ? inp.value : null; dlg.remove(); resolve(v); };
    dlg.showModal(); inp.focus(); inp.select();
  });
}
