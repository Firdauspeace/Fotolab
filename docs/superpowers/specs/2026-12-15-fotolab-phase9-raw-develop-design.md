# FotoLab phase 9: real RAW editing (Develop), camera info, sorting

## Intent
The owner (wedding/event photographer) wants FotoLab to replace Lightroom for RAW work: open RAW from Nikon, Canon,
Sony, Fujifilm and others, edit from the real RAW data without touching the original, see camera info, and sort a
big shoot by folder, date, camera and scene. Today a RAW is developed once at import into an 8-bit JPEG and every
edit works on that JPEG, so highlight recovery and white balance are weak.

## Approaches
- (a) **Lightroom way (picked by owner)**: remember where each RAW file sits on disk; edits are settings; the
  editor and export re-read the RAW and develop it from 16-bit linear data. Desktop app only (the local server can
  read disk). A full-size developed JPEG is still kept in the app as a fallback (as today), so thumbnails, album,
  culling and AI keep working, and export still works if the drive is unplugged (without the RAW headroom).
- (b) Store a copy of every RAW inside the app: always available, but 30-50 GB per 1000 photos. Rejected.
- (c) Keep developing once to JPEG and only add sliders: cheapest, but no real RAW headroom. Rejected.

## Goals
- Formats: whatever LibRaw (libraw-wasm 1.6) reads: NEF, CR3, CR2, ARW, RAF, DNG, ORF, RW2, PEF, SRW, ...
  Verified with real files here: NEF, ARW, CR2, DNG. CR3 and RAF can't be fetched in this environment: untested.
- Import keeps the file's path (desktop): via file picker, folder picker (native dialogs) and drag-drop.
- Camera info per photo: make, model, lens, date, ISO, shutter, aperture, focal length (RAW via LibRaw, JPEG via EXIF).
  Shown in an info panel in the Gambar tab and in the editor.
- Library sorting/grouping: Ikut import, Masa diambil, Folder, Kamera, Babak (gap > 20 min, same rule as album).
- Editor tab **Develop** (first tab): Exposure, Contrast, Highlights, Shadows, Whites, Blacks, Temp, Tint,
  Vibrance, Saturation, Sharpening, Noise reduction. Works on every photo; on a RAW whose file is reachable it
  works from 16-bit linear data (preview downscaled for speed, export full size). Undo/redo, reset, Before/After
  use the existing editor machinery. ChatGPT's 4 "Pelarasan" sliders are folded into Develop (old values migrated).
- Clear errors: name the file and camera (if known), say the format/camera isn't supported yet, suggest Adobe DNG
  Converter (free) to make a DNG. Missing RAW file: say the drive/folder can't be found, fallback is used.
- Import progress with Pause and Batal.

## Non-goals (later phases)
Lens profile correction (needs a lens database), 90-degree rotate, own presets / selective sync (phase 10),
export dialog (phase 11), culling rating/compare (phase 12), albums (13-14), client gallery.

## Anti-goals
Never write to, rename or delete an original file. Never block the app if a RAW folder is missing.

## How (builder's calls)
- Develop maths in a pure module (`core/develop-raw.js`): linear RGB in, sRGB 8-bit out. WB gains from temp/tint,
  exposure in EV, tone by a 1D luminance curve (shadows/highlights/whites/blacks/contrast) with a soft highlight
  shoulder so negative exposure / highlights recover clipped areas; vibrance/saturation; sRGB encode. For an 8-bit
  source (JPEG or the fallback) the defaults are an exact identity; a RAW gets a mild base curve at defaults, and
  the fallback JPEG is made with that same pipeline so preview and export match.
- Sharpening (unsharp mask on luma) and noise reduction (chroma blur + light luma smoothing) as image passes.
- LibRaw decode for editing: 16-bit, linear gamma, camera WB, no auto-bright, highlight blend; half-size for preview.
- Server: `GET /api/file?path=` streams an original image file (absolute path, image extensions only; the existing
  host/origin guard applies). Electron preload exposes the path of dropped files; native dialogs for file/folder import.
- Render order: develop first (before AI fills, retouch, preset, frame, layers).
