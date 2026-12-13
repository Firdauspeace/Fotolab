export const $ = s => document.querySelector(s);

export function toast(msg, { error = false, ms = 5000 } = {}) {
  const el = document.createElement('div');
  el.className = 'toast' + (error ? ' error' : '');
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), error ? ms * 2 : ms);
}

export function progress(done, total, label = '') {
  const bar = $('#progress');
  if (done >= total) { bar.hidden = true; return; }
  bar.hidden = false;
  bar.querySelector('div').style.width = `${(done / total) * 100}%`;
  bar.querySelector('span').textContent = `${label} ${done}/${total}`;
}

// Run async jobs with limited concurrency.
export async function pool(items, n, fn) {
  const q = [...items];
  await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) await fn(q.shift()); }));
}
