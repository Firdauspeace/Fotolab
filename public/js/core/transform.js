// Project the drag onto the rotated diagonal. The opposite corner stays fixed.
export function resizeCorner(box, corner, dx, dy, initial, min, max) {
  const w = corner.includes('e') ? box.w : -box.w;
  const h = corner.includes('s') ? box.h : -box.h;
  const c = Math.cos(box.rad), s = Math.sin(box.rad);
  const x = w * c - h * s, y = w * s + h * c;
  const factor = 1 + (dx * x + dy * y) / (w*w + h*h);
  const size = Math.max(min, Math.min(max, initial * factor));
  const offset = (size / initial - 1) / 2;
  return { size, cx: box.cx + offset*x, cy: box.cy + offset*y };
}

export function rotation(box, start, point, stepped) {
  const angle = p => Math.atan2(p.y - box.cy, p.x - box.cx);
  const degrees = (box.rad + angle(point) - angle(start)) * 180 / Math.PI;
  const value = stepped ? Math.round(degrees / 15) * 15 : degrees;
  return ((value + 540) % 360) - 180;
}

export function snapCenter(position, pixels, enabled) {
  const snapped = enabled && Math.abs(position - 0.5) * pixels <= 7;
  return { value: snapped ? 0.5 : position, snapped };
}
