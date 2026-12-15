import { DB } from './store.js';
// Full-resolution export with a small pool of workers. Names, size, DPI, EXIF and watermark come from the Export screen.
export const outName = name => name.replace(/\.[^.]+$/, '') + '_fotolab.jpg';

async function exists(dir, name) {
  try { await dir.getFileHandle(name); return true; } catch { return false; }
}

// ids + names (same order) -> {done, skipped, errors, stopped}
export async function exportPhotos(ids, { names = ids.map(outName), dir = null, opts = {}, onProgress = () => {}, job = null, heavy = false } = {}) {
  // RAW re-read from disk needs a lot of memory per photo: fewer at once
  const n = Math.max(1, Math.min(heavy ? 2 : 4, (navigator.hardwareConcurrency || 2) - 1, ids.length));
  const queue = ids.map((id, i) => [id, names[i]]), errors = [];
  let done = 0, skipped = 0;
  const work = async () => {
    const w = new Worker(new URL('./export-worker.js', import.meta.url), { type: 'module', name: DB });
    try {
      while (queue.length) {
        if (job && !(await job.gate())) break;
        const item = queue.shift(); if (!item) break;
        const [id, name] = item;
        if (dir && opts.skipExisting && await exists(dir, name)) { skipped++; onProgress(++done, ids.length); continue; }
        const res = await new Promise(r => { w.onmessage = e => r(e.data); w.postMessage({ id, opts }); });
        if (res.error) errors.push(`${res.name || id}: ${res.error}`);
        else if (dir) {
          const fh = await dir.getFileHandle(name, { create: true });
          const ws = await fh.createWritable(); await ws.write(res.blob); await ws.close();
        } else {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(res.blob); a.download = name; a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
        }
        onProgress(++done, ids.length);
      }
    } finally { w.terminate(); }
  };
  await Promise.all(Array.from({ length: n }, work));
  return { done, skipped, errors, stopped: !!job?.cancelled };
}
