// Face landmarks via MediaPipe (runs locally, model served by our server). Returns Face[] in normalised coords.
let landmarkerP = null;

async function landmarker() {
  return (landmarkerP ??= (async () => {
    const { FaceLandmarker, FilesetResolver } = await import('/vendor/mediapipe/vision_bundle.mjs');
    const fileset = await FilesetResolver.forVisionTasks('/vendor/mediapipe/wasm');
    const lm = await FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate: 'CPU' },
      runningMode: 'IMAGE', numFaces: 10,
    });
    return { lm, FaceLandmarker };
  })().catch(e => { landmarkerP = null; throw e; }));
}

function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), q) <= 0) lower.pop(); lower.push(q); }
  for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), q) <= 0) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

// tiles: also look in overlapping squares, so the small faces of a group photo are found (slower: editor only)
export async function detectFaces(bitmap, { tiles = false } = {}) {
  const { lm, FaceLandmarker: F } = await landmarker();
  if (!bitmap?.width) return []; // closed while the model was loading (editor shut quickly)
  const W = bitmap.width, H = bitmap.height;
  const run = src => {
    try { return lm.detect(src); }
    catch (e) { landmarkerP = null; try { lm.close(); } catch { /* already broken */ } throw e; } // a failed graph stays broken: start fresh next time
  };
  const found = []; // {marks (normalised to the whole photo), box}
  const take = (res, bx, by, bw, bh, inner) => {
    for (const m of res.faceLandmarks || []) {
      const pts = m.map(p => ({ x: (bx + p.x * bw) / W, y: (by + p.y * bh) / H }));
      const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
      const box = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
      // a face cut by an inner tile edge is left to the neighbouring tile (tiles overlap)
      const e = 0.01, t = { x0: bx / W, y0: by / H, x1: (bx + bw) / W, y1: (by + bh) / H };
      if (inner && ((box.x0 < t.x0 + e && t.x0 > 0) || (box.y0 < t.y0 + e && t.y0 > 0) || (box.x1 > t.x1 - e && t.x1 < 1) || (box.y1 > t.y1 - e && t.y1 < 1))) continue;
      found.push({ pts, box });
    }
  };
  take(run(bitmap), 0, 0, W, H, false);
  if (tiles) {
    for (const k of [1, 0.5, 0.33]) {
      const side = Math.round(Math.min(W, H) * k); if (side < 200) continue;
      const step = Math.round(side * 0.7);
      for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
        const sx = Math.min(x, W - side), sy = Math.min(y, H - side);
        if ((sx === 0 && sy === 0 && side === W && side === H)) continue;
        const crop = await createImageBitmap(bitmap, sx, sy, side, side);
        try { take(run(crop), sx, sy, side, side, true); } finally { crop.close(); }
        if (x + side >= W) break;
      }
    }
  }
  // the same face found twice: keep the bigger find
  const iou = (a, b) => {
    const ix = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)), iy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
    const A = (a.x1 - a.x0) * (a.y1 - a.y0), B = (b.x1 - b.x0) * (b.y1 - b.y0);
    return (ix * iy) / Math.min(A, B);
  };
  const keep = [];
  for (const f of found.sort((a, b) => (b.box.x1 - b.box.x0) - (a.box.x1 - a.box.x0))) if (!keep.some(k => iou(k.box, f.box) > 0.4)) keep.push(f);
  keep.sort((a, b) => a.box.x0 - b.box.x0); // Muka 1, 2, … from left to right
  const pts = (marks, conns) => hull([...new Set(conns.flatMap(c => [c.start, c.end]))].map(i => [marks[i].x, marks[i].y]));
  return keep.map(({ pts: m }) => ({
    oval: pts(m, F.FACE_LANDMARKS_FACE_OVAL),
    exclude: [F.FACE_LANDMARKS_LEFT_EYE, F.FACE_LANDMARKS_RIGHT_EYE, F.FACE_LANDMARKS_LEFT_EYEBROW,
      F.FACE_LANDMARKS_RIGHT_EYEBROW, F.FACE_LANDMARKS_LIPS].map(c => pts(m, c)),
  }));
}

// Culling: face boxes plus eye-blink scores (0 open .. 1 closed). Separate detector so retouch stays as it was.
let blinkP = null;
async function blinkLandmarker() {
  return (blinkP ??= (async () => {
    const { FaceLandmarker, FilesetResolver } = await import('/vendor/mediapipe/vision_bundle.mjs');
    const fileset = await FilesetResolver.forVisionTasks('/vendor/mediapipe/wasm');
    return FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate: 'CPU' },
      runningMode: 'IMAGE', numFaces: 10, outputFaceBlendshapes: true,
    });
  })().catch(e => { blinkP = null; throw e; }));
}

export async function detectFacesBlink(bitmap) {
  const lm = await blinkLandmarker();
  if (!bitmap?.width) return [];
  let res;
  try { res = lm.detect(bitmap); }
  catch (e) { blinkP = null; try { lm.close(); } catch { /* already broken */ } throw e; }
  return (res.faceLandmarks || []).map((m, i) => {
    const xs = m.map(p => p.x), ys = m.map(p => p.y);
    const x = Math.max(0, Math.min(...xs)), y = Math.max(0, Math.min(...ys));
    const cats = res.faceBlendshapes?.[i]?.categories || [];
    const score = n => cats.find(c => c.categoryName === n)?.score ?? 0;
    return { box: { x, y, w: Math.min(1, Math.max(...xs)) - x, h: Math.min(1, Math.max(...ys)) - y }, blink: [score('eyeBlinkLeft'), score('eyeBlinkRight')] };
  });
}
