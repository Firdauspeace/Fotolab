// The round brush outline that follows the pointer (and shows the size while a size slider moves).
const $ = s => document.querySelector(s);
let hideTimer = null;
function el() {
  const wrap = $('.stage .main-wrap') || $('#ed-canvas')?.parentElement; if (!wrap) return null;
  let c = $('#brush-cursor');
  if (!c || c.parentElement !== wrap) { c?.remove(); c = document.createElement('div'); c.id = 'brush-cursor'; c.hidden = true; wrap.append(c); }
  return c;
}
// r: radius in screen pixels; sub: a removing brush (dashed, −)
export function brushAt(e, r, sub = false) {
  const c = el(); if (!c) return;
  if (!e || !r) { c.hidden = true; return; }
  clearTimeout(hideTimer);
  const w = c.parentElement.getBoundingClientRect();
  Object.assign(c.style, { width: r * 2 + 'px', height: r * 2 + 'px', left: e.clientX - w.left - r + 'px', top: e.clientY - w.top - r + 'px' });
  c.classList.toggle('sub', !!sub); c.hidden = false;
}
export const hideBrush = () => { const c = $('#brush-cursor'); if (c) c.hidden = true; };
// size slider moved: show the circle in the middle of the photo for a moment
export function flashBrush(r, sub = false) {
  const c = el(); if (!c) return;
  const w = c.parentElement.getBoundingClientRect();
  brushAt({ clientX: w.left + w.width / 2, clientY: w.top + w.height / 2 }, r, sub);
  hideTimer = setTimeout(() => { c.hidden = true; }, 900);
}
