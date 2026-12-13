// Measures one photo for culling: sharpness (whole and on the largest face), eye blinks, burst signature.
import { sharpness, signature } from './core/album/select.js';
import { detectFacesBlink } from './faces.js';
import { MIN_FACE } from './core/cull.js';

const SIDE = 1024;
let facesBroken = false;

function pixels(bmp, sx = 0, sy = 0, sw = bmp.width, sh = bmp.height) {
  const c = new OffscreenCanvas(Math.max(1, Math.round(sw)), Math.max(1, Math.round(sh)));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return g.getImageData(0, 0, c.width, c.height);
}

export async function analysePhoto(blob, time) {
  const probe = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const s = Math.min(1, SIDE / Math.max(probe.width, probe.height));
  const bmp = s < 1
    ? await createImageBitmap(blob, { imageOrientation: 'from-image', resizeWidth: Math.round(probe.width * s), resizeHeight: Math.round(probe.height * s), resizeQuality: 'medium' })
    : probe;
  if (bmp !== probe) probe.close();
  try {
    const img = pixels(bmp);
    const out = { v: 1, sharp: sharpness(img), faceSharp: null, faceArea: 0, blink: null, sig: time != null ? signature(img) : null };
    if (!facesBroken) {
      let faces = [];
      try { faces = await detectFacesBlink(bmp); } catch (e) { facesBroken = true; console.warn('face detection off:', e); }
      const bigs = faces.filter(f => f.box.w * f.box.h >= MIN_FACE);
      if (bigs.length) {
        const main = bigs.reduce((a, b) => (b.box.w * b.box.h > a.box.w * a.box.h ? b : a));   // focus is judged on the main face
        const { x, y, w, h } = main.box;
        out.faceArea = w * h;
        out.faceSharp = sharpness(pixels(bmp, x * bmp.width, y * bmp.height, w * bmp.width, h * bmp.height));
        out.blink = bigs.reduce((a, b) => (Math.min(...b.blink) > Math.min(...a.blink) ? b : a)).blink; // anyone with eyes closed
      }
    }
    return out;
  } finally { bmp.close(); }
}
