let worker, idle;

// A photo switch may start another job while the previous one is still running.
let queue = Promise.resolve();
export async function rembg(src, pro) {
  const scale = Math.min(1, (pro ? 2048 : 1024) / Math.max(src.width, src.height));
  const width = Math.max(1, Math.round(src.width * scale)), height = Math.max(1, Math.round(src.height * scale));
  const image = await createImageBitmap(src, { resizeWidth: width, resizeHeight: height });
  const job = queue.then(() => run(image, pro, width, height));
  queue = job.catch(() => {});
  return job;
}

async function run(image, pro, width, height) {
  clearTimeout(idle);
  worker ??= new Worker(new URL('./rembg-worker.js', import.meta.url), { type: 'module' });
  try {
    const bitmap = await new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => data?.error ? reject(new Error(data.error)) : resolve(data);
      worker.onerror = e => reject(new Error(e.message));
      worker.postMessage({ image, pro }, [image]);
    });
    if (!bitmap) return null;
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    bitmap.close();
    return canvas;
  } catch (error) {
    worker.terminate();
    worker = null;
    throw error;
  } finally {
    if (worker) idle = setTimeout(() => { worker.terminate(); worker = null; }, 90000);
  }
}
