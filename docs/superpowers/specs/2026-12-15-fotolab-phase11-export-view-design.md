# FotoLab phase 11: Export screen, edited filter, before/after and large view

## Intent (owner's words, paraphrased)
"A button to see the photos I've edited, all photos (edited and not), easy to look at them, with before and after.
Export with size, DPI, export settings and which folder." Plus phase 11 from the plan: export presets by use
(Client full resolution, WhatsApp, Facebook, Album print), sequential names, watermark, metadata, pre-export checks,
resume an export that stopped.

## Design
- Library: filter **Semua (N) / Dah edit (N) / Belum edit (N)**; edited tiles carry a small blue mark.
  "Apply ke semua" and Ctrl+A act on what is shown. **Sebelum/Selepas** button (and holding `\`) shows originals.
- Large view (`Lihat`): Space or the eye button on a tile. Big photo, ← → for next, Sebelum/Selepas, Edit, Esc.
- Export screen (replaces the old one-click export): which photos (dipilih / dah edit / semua kecuali Dibuang),
  preset (Client resolusi penuh, WhatsApp, Facebook, Instagram, Cetak album, Custom), size (penuh / sisi panjang px /
  cetak inci × DPI), DPI written into the JPEG, quality, names (asal + akhiran, or turutan with a prefix), keep camera
  metadata (EXIF written fresh), watermark (PNG logo, corner, size, opacity), folder (picker, remembered;
  Downloads fallback), skip files already in the folder (= resume). Settings remembered.
- Semakan sebelum export: too dark, highlights burnt, crop cuts a face, not edited, would be upscaled (blurry print).
  Owner chooses: export all, or skip the flagged ones; a flagged photo can be opened in the editor.
- Colour space: sRGB only in this phase (Adobe RGB / print profiles belong to phase 14).

## Builder's calls
Pure modules with tests: `core/edited.js`, `core/export-opts.js` (presets, sizes, names), `core/jpegmeta.js`
(JFIF density + EXIF writer), `core/precheck.js`. Thresholds: dark = median sRGB < 0.16; burnt = >3% pixels with a
channel ≥ 254 (on the edited render); face cut = a face box only partly inside the crop.
