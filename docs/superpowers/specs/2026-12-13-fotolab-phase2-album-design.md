# FotoLab phase 2: Smart Album + new look — design

## Intent
The owner (wedding/event photographer, personal tool) wants the app to lay out a printed album automatically: pick the edited photos, press one button, get spreads in story order with clean crops, tweak a little, export files for the print lab. Also apply the approved minimalist black/blue/red look (canvas "FotoLab layout baru").

## Goals
1. **New look** across the app, as approved in the mockup: black ground, blue for primary actions and selection, red for brand mark, AI-fill brush and delete. Library: top bar (Import gambar, Export N gambar, ⚙), photo grid, right sidebar with preset *cards* (colour strip), Kekuatan slider, "Apply ke semua (N)" / "Apply ke N dipilih". Editor: back button, Sebelum/Selepas toggle, "Siap", right panel with tabs **Warna / Kulit / AI Fill**; Kulit sliders named **Licin** and **Tekstur kulit**; AI Fill as numbered steps 1 Conteng, 2 Tulis, 3 Pilih AI, Generate, "Dah dibuat" list.
2. **Capture time**: read EXIF DateTimeOriginal at import (and lazily for photos already in the library); fall back to file lastModified.
3. **Album tab** ("Album" in the top bar). Choose source (all photos or the selected ones) and album size; press **Susun auto**:
   - order by capture time; a gap > 20 min starts a new *moment*;
   - near-duplicates (shot ≤ 3 s apart and visually similar) collapse to the sharpest one;
   - each moment opens with a single full-bleed hero page (the sharpest photo with the largest face, else sharpest), then pages of 1–4 photos using templates that suit the photos' orientations;
   - a spread = left + right page; the album is a list of spreads.
4. **Smart crop**: each photo is cropped to its slot's aspect, as large as possible, keeping all detected faces inside and placing them on the upper third; photos without faces are centre-cropped.
5. **Spread view**: big spread in the middle, strip of all spreads below. Drag a photo onto another to swap; **Tukar layout** cycles the templates that fit that page's photo count; **Susun semula** re-runs the auto layout; photo count per spread shown.
6. **Export**: one JPEG per spread at 300 DPI including 3 mm bleed on every side, white background, using the edited (recipe-rendered) full-resolution photos. Files `album_spread_01.jpg …` into a chosen folder.
7. Album saved in the browser (IndexedDB) and survives a reload.

## Non-goals
Cover design, text/captions, choosing the best photos from thousands (culling), per-photo manual crop handles, PDF export, more than one album at a time.

## Anti-goals
- Faces cut by a crop or by the spine (the middle fold of a spread) when avoidable.
- Story order scrambled (photos out of time order).
- Export that looks different from what the screen shows.
- Export that crashes the browser on a 30-spread album.

## Constraints
- Same stack as phase 1: plain Node server, vanilla ES modules, pure functions in `public/js/core/` tested with `node --test`; Playwright e2e.
- Album sizes (spread, W×H inches): 12×36 (default), 12×30, 10×30, 8×24, custom. 300 DPI, 3 mm bleed → 12×36 = 10871×3671 px.
- Page style: white background, 0.4 in outer margin and 0.15 in gutter on normal pages; hero pages are full-bleed; slots never cross the spine.

## Approaches
1. **Template library + rule-based packing (chosen).** A fixed set of page templates (normalised slot rectangles) picked per page by photo count and orientation; time-based moments; deterministic. Predictable, testable, fast, no API cost.
2. Free-form packing (justified-row / treemap per page). More varied, but odd slot shapes, harder to guarantee nice crops, harder to tweak.
3. Ask an AI model to design each spread. Slow, costs credits per album, non-deterministic, still needs approach 1 to render.
Owner approved the behaviour described; approach 1 is the builder's call.

## Builder's calls (owner can veto)
- Default size 12×36 in (owner didn't name one); selectable list plus custom.
- Moment gap 20 min; burst window 3 s; sharpness = variance of Laplacian on the 480 px thumbnail; similarity = mean abs difference of 32×32 greyscale < 12.
- Faces for cropping come from the stored recipe faces; photos never opened in the editor get detection run on their thumbnail during Susun auto.
- One album stored (key `current`).

## Left to the builder
Exact template geometry, strip/thumbnail sizes, worker count for export, wording of small labels.
