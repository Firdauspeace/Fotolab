import { toast } from './ui.js';

// Keep the live outline separate from the mask until the pointer is released.
export function wireLasso(canvas, active, apply) {
  let drag, busy = false;
  function cancel() {
    drag?.guide.remove();
    drag = null;
  }
  function sample(e) {
    const r = canvas.getBoundingClientRect();
    const clamp = n => Math.max(0, Math.min(1, n));
    const x = clamp((e.clientX - r.left) / r.width), y = clamp((e.clientY - r.top) / r.height);
    const last = drag.points.at(-1);
    if (last && Math.hypot((x - last[0]) * r.width, (y - last[1]) * r.height) < 1) return;
    drag.points.push([x, y]);
    const g = drag.guide.getContext('2d');
    g.clearRect(0, 0, canvas.width, canvas.height);
    lassoPath(g, drag.points);
    g.strokeStyle = '#111';
    g.lineWidth = 2 * canvas.width / r.width;
    g.stroke();
    g.setLineDash([5, 4]);
    g.strokeStyle = '#fff';
    g.stroke();
    g.setLineDash([]);
  }
  canvas.addEventListener('pointerdown', e => {
    const mode = active();
    if (!mode) return;
    e.stopImmediatePropagation();
    if (busy || drag || !e.isPrimary || e.button !== 0) return;
    const guide = document.createElement('canvas');
    guide.width = canvas.width;
    guide.height = canvas.height;
    guide.className = 'overlay lasso-guide';
    canvas.parentElement.append(guide);
    canvas.setPointerCapture(e.pointerId);
    drag = { pointer: e.pointerId, guide, mode, points: [] };
    sample(e);
  }, true);
  canvas.addEventListener('pointermove', e => {
    if (!active() && !drag) return;
    e.stopImmediatePropagation();
    if (drag?.pointer === e.pointerId) sample(e);
  }, true);
  canvas.addEventListener('pointerup', async e => {
    if (drag?.pointer !== e.pointerId) return;
    e.stopImmediatePropagation();
    sample(e);
    const { points, mode } = drag;
    cancel();
    if (mode !== active() || points.length < 3) return;
    busy = true;
    try { await apply(points, mode); }
    catch (error) { if (canvas.isConnected) toast('Gagal: ' + error.message, { error: true }); }
    finally { busy = false; }
  }, true);
  canvas.addEventListener('lostpointercapture', e => { if (drag?.pointer === e.pointerId) cancel(); });
  return () => { const drawing = !!drag; cancel(); return drawing; };
}

export function lassoPath(g, points) {
  g.beginPath();
  for (const [x, y] of points) g.lineTo(x * g.canvas.width, y * g.canvas.height);
  g.closePath();
}

export function paintLasso(canvas, points, erase = false, color = '#fff') {
  const g = canvas.getContext('2d');
  g.save();
  g.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
  g.fillStyle = color;
  g.filter = 'blur(0.7px)';
  lassoPath(g, points);
  g.fill('evenodd');
  g.restore();
}
