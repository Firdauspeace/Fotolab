import { boxBlur } from './retouch.js';
import { maskBounds } from './fillgeo.js';

// Five highlight responses per palette, from tight highlight rims to diffuse bloom.
const palettes = [
  ['Ruby', '#ff3820'], ['Amber', '#ff942f'], ['Rose', '#ff6189'],
  ['Ice', '#71d9ff'], ['Violet', '#ad76ff'], ['Pearl', '#fff3d2'],
];
const glow = [
  ['Film', 20, 140, .55], ['Rim', 7, 175, .9], ['Mist', 46, 92, .18],
  ['Neon', 28, 66, .78], ['Bloom', 72, 115, .28],
];
// Different trajectories, exposure patterns and amounts of the original retained.
const paths = [
  ['Velocity', 1, 0, .9], ['Shutter', 1, 0, .12], ['Echo', 5, 0, .82],
  ['Arc', 1, .45, .8], ['Strobe', 10, 0, .65], ['Speed lines', 1, 0, .92],
];
const directions = [
  ['Left', 180, '#33bcff', 56], ['Right', 0, '#ff8027', 50],
  ['Rise', -90, '#98eaff', 40], ['Fall', 90, '#e5baff', 38], ['Diagonal', 145, '#ff5286', 65],
];
export const effects = {
  halation: palettes.flatMap(([palette, color]) => glow.map(([style, reach, threshold, rim]) =>
    ({ name: palette + ' · ' + style, color, reach, threshold, rim }))),
  motion: paths.flatMap(([style, echoes, bend, preserve], path) => directions.map(([direction, angle, color, reach]) =>
    ({ name: style + ' · ' + direction, angle, color, reach, echoes, bend, preserve, path }))),
};

export function newEffect(kind, preset = 0) {
  const p = effects[kind][preset];
  return { kind, preset, strength: 80, reach: p.reach, color: p.color,
    angle: p.angle ?? 0, tint: kind === 'motion' && p.path === 1 ? 0 : 55 };
}

function region(bounds, pad, W, H) {
  const x = Math.max(0, bounds.x-pad), y = Math.max(0, bounds.y-pad);
  return { x, y, w: Math.min(W, bounds.x+bounds.w+pad)-x, h: Math.min(H, bounds.y+bounds.h+pad)-y };
}

function halation(img, alpha, fx, p, rgb, bounds) {
  const { width: W, height: H, data } = img;
  const r = Math.max(1, Math.round(Math.min(W,H)*fx.reach/1600));
  const { x, y, w, h } = region(bounds, 3*r, W, H);
  const light = new Float32Array(w*h);
  for (let j=0; j<h; j++) for (let i=0; i<w; i++) {
    const q = (y+j)*W+x+i, k = q*4;
    const peak = .3*data[k] + .6*data[k+1] + .1*data[k+2];
    light[j*w+i] = alpha[q]*Math.max(0, (peak-p.threshold)/(255-p.threshold));
  }
  for (let n=0; n<3; n++) boxBlur(light, w, h, r);
  for (let j=0; j<h; j++) for (let i=0; i<w; i++) {
    const q = (y+j)*W+x+i, k = q*4;
    const highlight = Math.max(data[k], data[k+1], data[k+2])/255;
    const amount = (1-Math.exp(-light[j*w+i]*4))*fx.strength/100*(1-highlight*p.rim);
    for (let c=0; c<3; c++) data[k+c] += (255-data[k+c])*amount*rgb[c]/255;
  }
}

// Walk parallel scanlines in trail direction. The sliding sums and first
// moments implement a fading shutter in constant time per pixel, regardless
// of trail length. A small ring retains the unmodified source behind us.
function straightTrail(img, alpha, fx, p, rgb, rect, distance, cos, sin) {
  const { width: W, height: H, data } = img;
  const { x, y, w, h } = rect;
  const horizontal = Math.abs(cos) >= Math.abs(sin);
  const major = horizontal ? cos : sin;
  const sign = Math.sign(major), slope = (horizontal ? sin : cos) / Math.abs(major);
  const length = horizontal ? w : h, span = horizontal ? h : w;
  const n = Math.max(1, Math.round(distance*Math.abs(major)));
  const ring = new Float64Array(n*4), sum = new Float64Array(4), moment = new Float64Array(4);
  const end = Math.round((length-1)*slope), tint = fx.tint/100;
  for (let line=Math.min(0,-end); line<span+Math.max(0,-end); line++) {
    sum.fill(0); moment.fill(0);
    let count = 0;
    for (let step=0; step<length; step++) {
      const across = line + Math.round(step*slope);
      if (across<0 || across>=span) continue;
      const along = sign > 0 ? step : length-1-step;
      const i = x + (horizontal ? along : across), j = y + (horizontal ? across : along);
      const q = j*W+i, k = q*4, slot = (count%n)*4;
      const a = (1.5*sum[3]-moment[3]/n)/n;
      const mix = Math.min(1,a*1.65)*fx.strength/100*(1-alpha[q]*p.preserve);
      const light = (data[k]+data[k+1]+data[k+2])/765;
      const stripe = p.path === 5 ? .55+.45*Math.cos((j*cos-i*sin)*900/Math.min(W,H)) : 1;
      for (let c=0; c<4; c++) {
        const value = c === 3 ? 1 : data[k+c]*(1-tint)+rgb[c]*tint*(.35+.85*light);
        const incoming = value*alpha[q]*stripe;
        const expired = count >= n ? ring[slot+c] : 0;
        if (c < 3 && a > 1e-6) {
          const trail = (1.5*sum[c]-moment[c]/n)/(n*a);
          data[k+c] += (trail-data[k+c])*mix;
        }
        sum[c] += incoming-expired;
        moment[c] += sum[c]-n*expired;
        ring[slot+c] = incoming;
      }
      count++;
    }
  }
}

// Accumulate a premultiplied exposure of the painted subject only. Work one
// channel at a time so a full-size export does not need four scratch planes.
function motion(img, alpha, fx, p, rgb, bounds) {
  const { width: W, height: H, data } = img;
  const distance = Math.max(1, Math.round(Math.min(W,H)*fx.reach/300));
  const { x, y, w, h } = region(bounds, Math.ceil(distance*1.2), W, H);
  const rad = fx.angle*Math.PI/180, cos = Math.cos(rad), sin = Math.sin(rad);
  if (p.echoes === 1 && !p.bend) return straightTrail(img, alpha, fx, p, rgb, { x, y, w, h }, distance, cos, sin);
  const steps = p.echoes > 1 ? p.echoes : Math.min(96, distance);
  const samples = [];
  for (let n=1; n<=steps; n++) {
    const t = n/steps, curve = t*t*p.bend;
    samples.push({ dx: Math.round(distance*(t*cos-curve*sin)),
      dy: Math.round(distance*(t*sin+curve*cos)), weight: (1.5-t)/steps });
  }
  const sum = new Float32Array(w*h), coverage = new Float32Array(w*h);
  const tint = fx.tint/100;
  // Freeze source brightness before writing the individual colour planes.
  const brightness = new Uint8Array(bounds.w*bounds.h);
  for (let j=0; j<bounds.h; j++) for (let i=0; i<bounds.w; i++) {
    const k = ((j+bounds.y)*W+i+bounds.x)*4;
    brightness[j*bounds.w+i] = (data[k]+data[k+1]+data[k+2])/3;
  }
  for (let c=0; c<3; c++) {
    sum.fill(0);
    for (let j=bounds.y; j<bounds.y+bounds.h; j++) for (let i=bounds.x; i<bounds.x+bounds.w; i++) {
      const q = j*W+i;
      if (!alpha[q]) continue;
      const k = q*4;
      const light = brightness[(j-bounds.y)*bounds.w+i-bounds.x]/255;
      const color = data[k+c]*(1-tint)+rgb[c]*tint*(.35+.85*light);
      const stripe = p.path === 5 ? .55+.45*Math.cos((j*cos-i*sin)*900/Math.min(W,H)) : 1;
      for (const { dx, dy, weight } of samples) {
        const u = i+dx-x, v = j+dy-y;
        if (u<0 || v<0 || u>=w || v>=h) continue;
        const a = alpha[q]*weight*stripe;
        sum[v*w+u] += color*a;
        if (!c) coverage[v*w+u] += a;
      }
    }
    for (let j=0; j<h; j++) for (let i=0; i<w; i++) {
      const index = j*w+i, a = coverage[index];
      if (!a) continue;
      const q = (j+y)*W+x+i, k = q*4+c;
      const mix = Math.min(1,a*1.65)*fx.strength/100*(1-alpha[q]*p.preserve);
      data[k] += (sum[index]/a-data[k])*mix;
    }
  }
}

export function applyEffect(img, alpha, fx) {
  const p = effects[fx?.kind]?.[fx.preset];
  if (!p || !fx.strength || !fx.reach) return;
  const bounds = maskBounds(alpha, img.width, img.height);
  if (!bounds) return;
  const rgb = [1,3,5].map(i => parseInt(fx.color.slice(i,i+2),16));
  (fx.kind === 'halation' ? halation : motion)(img, alpha, fx, p, rgb, bounds);
}
