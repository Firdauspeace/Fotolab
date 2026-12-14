import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readSketch, tidy } from '../public/js/core/album/sketch.js';

// grey paper with uneven light, hand-ish boxes: wobbly 3 px pen lines
function paper(W, H, draw) {
  const g = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = 215 + Math.round(30 * x / W) - Math.round(20 * y / H) + ((x * 7 + y * 13) % 5);
  const ink = (x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = Math.round(x) + dx, Y = Math.round(y) + dy; if (X >= 0 && Y >= 0 && X < W && Y < H) g[Y * W + X] = 40; } };
  const rect = (x0, y0, x1, y1, wob = 2) => {
    for (let x = x0; x <= x1; x++) { ink(x, y0 + wob * Math.sin(x / 9)); ink(x, y1 + wob * Math.sin(x / 11)); }
    for (let y = y0; y <= y1; y++) { ink(x0 + wob * Math.sin(y / 7), y); ink(x1 + wob * Math.sin(y / 13), y); }
  };
  const oval = (cx, cy, rx, ry) => { for (let a = 0; a < 2 * Math.PI; a += 0.004) ink(cx + rx * Math.cos(a), cy + ry * Math.sin(a)); };
  draw({ rect, oval });
  return { data: g, width: W, height: H };
}

test('finds boxes inside a drawn spread frame, as fractions of the frame', () => {
  const img = paper(600, 220, ({ rect, oval }) => {
    rect(20, 20, 580, 200, 1);            // the spread
    rect(40, 40, 260, 180);               // big photo, left
    rect(330, 40, 440, 105);              // small top right
    rect(330, 115, 440, 180);             // small bottom right (same size as above)
    oval(510, 110, 45, 60);               // oval photo
    rect(460, 178, 560, 193, 0);          // long thin box = a line of text
  });
  const t = readSketch(img);
  assert.ok(Math.abs(t.aspect - 560 / 180) < 0.1, `frame aspect ${t.aspect}`);
  const photos = t.slots.filter(s => s.kind === 'photo'), texts = t.slots.filter(s => s.kind === 'text');
  assert.equal(photos.length, 4, JSON.stringify(t.slots));
  assert.equal(texts.length, 1);
  assert.equal(photos.filter(s => s.shape === 'oval').length, 1);
  const big = photos.reduce((a, b) => (a.w * a.h > b.w * b.h ? a : b));
  assert.ok(Math.abs(big.x - 20 / 560) < 0.03 && Math.abs(big.w - 220 / 560) < 0.03, JSON.stringify(big));
});

test('without a drawn frame the paper itself is the spread', () => {
  const img = paper(400, 200, ({ rect }) => { rect(30, 30, 190, 170); rect(220, 30, 370, 170); });
  const t = readSketch(img);
  assert.equal(t.slots.length, 2);
  assert.ok(Math.abs(t.aspect - 2) < 0.05);
});

test('tidy snaps near-equal edges and sizes', () => {
  const s = tidy([
    { x: 0.05, y: 0.10, w: 0.40, h: 0.80, kind: 'photo' },
    { x: 0.55, y: 0.11, w: 0.19, h: 0.38, kind: 'photo' },
    { x: 0.76, y: 0.105, w: 0.195, h: 0.39, kind: 'photo' },
    { x: 0.555, y: 0.52, w: 0.40, h: 0.375, kind: 'photo' },
  ]);
  const tops = new Set(s.slice(0, 3).map(r => r.y.toFixed(4)));
  assert.equal(tops.size, 1, 'tops aligned');
  assert.equal(s[1].w.toFixed(4), s[2].w.toFixed(4), 'equal widths');
  assert.equal((s[0].y + s[0].h).toFixed(4), (s[3].y + s[3].h).toFixed(4), 'bottoms aligned');
});
