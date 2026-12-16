// Develop "Auto" helpers (pure): white balance from a neutral sample, grey-world WB, and an automatic tone.
// Temp t moves red by 2^(0.35 t) and blue by 2^(-0.35 t); tint k moves green by 2^(-0.25 k) (t, k = slider / 100).
export const toLin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// slider change that turns this (sRGB 0..255) colour neutral grey
export function neutralWb(r, g, b) {
  const lr = Math.log2(Math.max(1e-4, toLin(r))), lg = Math.log2(Math.max(1e-4, toLin(g))), lb = Math.log2(Math.max(1e-4, toLin(b)));
  return { temp: Math.round(((lb - lr) / 0.7) * 100), tint: Math.round(((lg - (lr + lb) / 2) / 0.25) * 100) };
}
// average colour of the mid-tone pixels (linear), skipping clipped and very dark ones
export function greyWorld(data, step = 4) {
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < data.length; i += 4 * step) {
    const R = data[i], G = data[i + 1], B = data[i + 2], mx = Math.max(R, G, B), mn = Math.min(R, G, B);
    if (mx > 245 || mx < 20 || mx - mn > 120) continue; // clipped, black, or a strong colour (a red dress is not the light)
    r += toLin(R); g += toLin(G); b += toLin(B); n++;
  }
  return n ? { r: r / n, g: g / n, b: b / n } : null;
}
export function autoWb(data) {
  const m = greyWorld(data); if (!m) return { temp: 0, tint: 0 };
  const lr = Math.log2(m.r), lg = Math.log2(m.g), lb = Math.log2(m.b);
  return { temp: clamp(Math.round(((lb - lr) / 0.7) * 100), -100, 100), tint: clamp(Math.round(((lg - (lr + lb) / 2) / 0.25) * 100), -100, 100) };
}
// tone settings for a picture developed with the tone sliders at 0
export function autoTone(data, step = 4) {
  const hist = new Uint32Array(256); let n = 0;
  for (let i = 0; i < data.length; i += 4 * step) { hist[Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2])]++; n++; }
  if (!n) return null;
  const pct = q => { let c = 0; for (let v = 0; v < 256; v++) { c += hist[v]; if (c >= q * n) return toLin(v); } return 1; };
  const p1 = pct(0.01), p50 = pct(0.5), p99 = pct(0.99), p10 = pct(0.1), p90 = pct(0.9);
  const exposure = clamp(Math.round((Math.log2(0.2 / Math.max(0.002, p50)) * 0.85) / 0.05) * 0.05, -2, 2);
  const k = 2 ** exposure, hi = Math.min(1, p99 * k), lo = p1 * k, spread = Math.log2(Math.max(1e-3, p90 * k) / Math.max(1e-3, p10 * k));
  return {
    exposure: Math.abs(exposure) < 0.1 ? 0 : +exposure.toFixed(2),
    contrast: clamp(Math.round((5.5 - spread) * 6), -20, 30),
    highlights: hi > 0.9 ? -Math.round(clamp((hi - 0.9) * 600, 15, 60)) : 0,
    shadows: lo < 0.01 ? Math.round(clamp((0.01 - lo) * 3000, 5, 40)) : 0,
    whites: clamp(Math.round((0.88 - hi) * 120), -40, 40),
    blacks: clamp(Math.round((lo - 0.004) * -2500), -30, 15),
  };
}
