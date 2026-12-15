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

// Ask a worker; message is {file|bytes, mode, half}. Rejects with err.model set when the camera is known.
async function run(msg, transfer = []) {
  const w = await worker();
  let ok = false;
  try {
    const out = await new Promise((resolve, reject) => {
      w.onmessage = e => resolve(e.data);
      w.onerror = e => reject(new Error(e.message || 'RAW gagal dibuka'));
      w.postMessage(msg, transfer);
    });
    ok = true;
    if (out.error) throw Object.assign(new Error(out.error), { model: out.model });
    return out;
  } finally {
    if (ok) release(w);
    else { // a crashed decoder may be left in a bad state: replace it
      w.terminate(); made--;
      const next = waiting.shift(); if (next) next(spawn());
    }
  }
}

// File -> {blob (full-size JPEG, default develop), w, h, meta}
export const developRaw = file => run({ file, mode: 'import' });
// RAW bytes -> {w, h, data: Uint16Array linear RGB, meta}
export const decodeLinear = (bytes, half = false) => run({ bytes, mode: 'linear', half }, [bytes.buffer]);
