// "Buang latar": a person cut-out mask, computed locally with MediaPipe's selfie multiclass model.
// Returns a canvas the size of the (downscaled) source whose alpha is 255 on people and 0 on the background.
let segP = null;
function segmenter() {
  return (segP ??= (async () => {
    const { ImageSegmenter, FilesetResolver } = await import('/vendor/mediapipe/vision_bundle.mjs');
    const fileset = await FilesetResolver.forVisionTasks('/vendor/mediapipe/wasm');
    return ImageSegmenter.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: '/models/selfie_multiclass.tflite', delegate: 'CPU' },
      runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false,
    });
  })().catch(e => { segP = null; throw e; }));
}

export async function personMask(source, maxSide = 1024) {
  const s = Math.min(1, maxSide / Math.max(source.width, source.height));
  const w = Math.max(1, Math.round(source.width * s)), h = Math.max(1, Math.round(source.height * s));
  const c = new OffscreenCanvas(w, h);
  c.getContext('2d').drawImage(source, 0, 0, w, h);
  const res = (await segmenter()).segment(c);
  try {
    const bg = res.confidenceMasks[0], mw = bg.width, mh = bg.height, p = bg.getAsFloat32Array();
    const m = new OffscreenCanvas(mw, mh), g = m.getContext('2d'), img = g.createImageData(mw, mh);
    for (let i = 0; i < p.length; i++) {
      const a = Math.min(1, Math.max(0, (1 - p[i] - 0.3) / 0.4)); // soft edge around 50 %
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = Math.round(a * 255);
    }
    g.putImageData(img, 0, 0);
    if (mw === w && mh === h) return m;
    const out = new OffscreenCanvas(w, h), og = out.getContext('2d');
    og.imageSmoothingQuality = 'high'; og.drawImage(m, 0, 0, w, h);
    return out;
  } finally { res.close?.(); }
}

// People split into parts (selfie multiclass): 1 hair, 2 body skin, 3 face skin, 4 clothes; 'all' = not background.
// -> {all, hair, bodySkin, faceSkin, clothes}: Float32Array 0..1 at w x h (the source scaled to maxSide)
export async function peopleParts(source, maxSide = 1024) {
  const s = Math.min(1, maxSide / Math.max(source.width, source.height));
  const w = Math.max(1, Math.round(source.width * s)), h = Math.max(1, Math.round(source.height * s));
  const c = new OffscreenCanvas(w, h); c.getContext('2d').drawImage(source, 0, 0, w, h);
  const res = (await segmenter()).segment(c);
  try {
    const m = res.confidenceMasks, mw = m[0].width, mh = m[0].height;
    const get = k => Float32Array.from(m[k].getAsFloat32Array());
    const bg = get(0), all = bg.map(v => 1 - v);
    return { w: mw, h: mh, all, hair: get(1), bodySkin: get(2), faceSkin: get(3), clothes: get(4) };
  } finally { res.close?.(); }
}
