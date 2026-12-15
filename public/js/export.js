// Full-resolution export with a small pool of workers.
export const outName = name => name.replace(/\.[^.]+$/, '') + '_fotolab.jpg';

export async function exportPhotos(ids, { quality = 0.95, onProgress = () => {}, job = null, heavy = false } = {}) {
  let dir = null;
  if (window.showDirectoryPicker) {
    try { dir = await window.showDirectoryPicker({ mode: 'readwrite', id: 'fotolab-export' }); }
    catch (e) { if (e.name === 'AbortError') return { done: 0, cancelled: true, errors: [] }; }
  }
  // RAW re-read from disk needs a lot of memory per photo: fewer at once
  const n = Math.max(1, Math.min(heavy ? 2 : 4, (navigator.hardwareConcurrency || 2) - 1, ids.length));
  const queue = [...ids], errors = [];
  let done = 0;
  const work = async () => {
    const w = new Worker(new URL('./export-worker.js', import.meta.url), { type: 'module' });
    try {
      while (queue.length) {
        if (job && !(await job.gate())) break;
        const id = queue.shift(); if (!id) break;
        const res = await new Promise(r => { w.onmessage = e => r(e.data); w.postMessage({ id, quality }); });
        if (res.error) errors.push(`${id}: ${res.error}`);
        else if (dir) {
          const fh = await dir.getFileHandle(outName(res.name), { create: true });
          const ws = await fh.createWritable(); await ws.write(res.blob); await ws.close();
        } else {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(res.blob); a.download = outName(res.name); a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
        }
        onProgress(++done, ids.length);
      }
    } finally { w.terminate(); }
  };
  await Promise.all(Array.from({ length: n }, work));
  return { done, errors, cancelled: false, stopped: !!job?.cancelled };
}
