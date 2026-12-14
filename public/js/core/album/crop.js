// Face-aware crop of a photo into a slot. All coordinates normalised to the (oriented) image.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const bbox = fs => {
  const x0 = Math.min(...fs.map(f => f.x)), y0 = Math.min(...fs.map(f => f.y));
  const x1 = Math.max(...fs.map(f => f.x + f.w)), y1 = Math.max(...fs.map(f => f.y + f.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

export function faceBoxes(faces) {
  return (faces || []).map(f => bbox(f.oval.map(([x, y]) => ({ x, y, w: 0, h: 0 }))));
}

export function smartCrop(imgAspect, faces, slotAspect) {
  const w = slotAspect >= imgAspect ? 1 : slotAspect / imgAspect;
  const h = slotAspect >= imgAspect ? imgAspect / slotAspect : 1;
  let cx = 0.5, y = (1 - h) / 2;
  if (faces && faces.length) {
    let b = bbox(faces);
    if (b.w > w || b.h > h) b = faces.reduce((m, f) => (f.w * f.h > m.w * m.h ? f : m)); // group too wide: keep the main face
    cx = b.x + b.w / 2;
    y = b.y + b.h / 2 - h / 3;                     // face centre on the upper third
    y = clamp(y, b.y + b.h - h, b.y);               // but the whole face box inside
  }
  return { x: clamp(cx - w / 2, 0, 1 - w), y: clamp(y, 0, 1 - h), w, h };
}

// Owner's own crop in a slot: centre (cx, cy) in image units and zoom z >= 1 over the largest crop of the slot's aspect.
export function adjustedCrop(imgAspect, slotAspect, { cx, cy, z }) {
  const ok = v => typeof v === 'number' && Number.isFinite(v);
  if (!ok(cx)) cx = 0.5; if (!ok(cy)) cy = 0.5; if (!ok(z)) z = 1;
  const w0 = slotAspect >= imgAspect ? 1 : slotAspect / imgAspect;
  const h0 = slotAspect >= imgAspect ? imgAspect / slotAspect : 1;
  const w = w0 / Math.max(0.2, z), h = h0 / Math.max(0.2, z);
  const start = (center, span) => clamp(center - span / 2, Math.min(0, 1 - span), Math.max(0, 1 - span));
  return { x: start(cx, w), y: start(cy, h), w, h };
}
