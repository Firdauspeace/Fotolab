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

export async function detectFaces(bitmap) {
  const { lm, FaceLandmarker: F } = await landmarker();
  const res = lm.detect(bitmap);
  const pts = (marks, conns) => hull([...new Set(conns.flatMap(c => [c.start, c.end]))].map(i => [marks[i].x, marks[i].y]));
  return (res.faceLandmarks || []).map(m => ({
    oval: pts(m, F.FACE_LANDMARKS_FACE_OVAL),
    exclude: [F.FACE_LANDMARKS_LEFT_EYE, F.FACE_LANDMARKS_RIGHT_EYE, F.FACE_LANDMARKS_LEFT_EYEBROW,
      F.FACE_LANDMARKS_RIGHT_EYEBROW, F.FACE_LANDMARKS_LIPS].map(c => pts(m, c)),
  }));
}
