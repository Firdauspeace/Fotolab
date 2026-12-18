import { env, InferenceSession, Tensor } from '/vendor/ort/ort.wasm.min.mjs';
import { modelInput, saliency } from './core/rembg.js';
import { matteCanvas, guidedCut } from './matte.js';

env.wasm.numThreads = 1;
env.wasm.wasmPaths = new URL('/vendor/ort/', self.location.href).href;
let session;
self.onmessage = async ({ data: { image, pro } }) => {
  try {
    session ??= await InferenceSession.create('/models/u2netp.onnx', { executionProviders: ['wasm'] });
    const g = new OffscreenCanvas(320, 320).getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(image, 0, 0, 320, 320);
    const input = new Tensor('float32', modelInput(g.getImageData(0, 0, 320, 320).data), [1, 3, 320, 320]);
    const output = session.outputNames[0];
    const result = await session.run({ [session.inputNames[0]]: input }, [output]);
    const alpha = saliency(result[output].data);
    if (!alpha) return self.postMessage(null);
    const mask = matteCanvas(alpha, 320, 320);
    const { width, height } = image;
    const out = pro ? guidedCut(image, mask, width, height, true) : new OffscreenCanvas(width, height);
    if (!pro) out.getContext('2d').drawImage(mask, 0, 0, width, height);
    const bitmap = out.transferToImageBitmap();
    self.postMessage(bitmap, [bitmap]);
  } catch (error) {
    self.postMessage({ error: error.message });
  } finally {
    image.close();
  }
};
