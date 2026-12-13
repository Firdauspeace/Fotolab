// Page side of RAW import: a small pool of raw-worker.js (each decode holds a few hundred MB, so at most 2 at once).
const MAX = 2, idle = [], waiting = [];
let made = 0;
const spawn = () => { made++; return new Worker(new URL('./raw-worker.js', import.meta.url), { type: 'module' }); };
function worker() {
  if (idle.length) return Promise.resolve(idle.pop());
  if (made < MAX) return Promise.resolve(spawn());
  return new Promise(r => waiting.push(r));
}
function release(w) { const next = waiting.shift(); next ? next(w) : idle.push(w); }

// File -> {blob (full-size JPEG), time (ms) | null}
export async function developRaw(file) {
  const w = await worker();
  let ok = false;
  try {
    const out = await new Promise((resolve, reject) => {
      w.onmessage = e => resolve(e.data);
      w.onerror = e => reject(new Error(e.message || 'RAW gagal dibuka'));
      w.postMessage({ file });
    });
    if (out.error) throw new Error(out.error);
    ok = true;
    return out;
  } finally {
    if (ok) release(w);
    else { // a crashed decoder may be left in a bad state: replace it
      w.terminate(); made--;
      const next = waiting.shift(); if (next) next(spawn());
    }
  }
}
