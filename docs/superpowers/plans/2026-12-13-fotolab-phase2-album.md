# FotoLab Phase 2 (Smart Album + new look) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the app to the approved black/blue/red layout and add an Album tab that auto-builds print spreads (time order, moments, burst collapse, templates, face-aware crop) and exports 300 DPI JPEG spreads.

**Architecture:** Album logic is pure functions in `public/js/core/album/*.js` (Node-testable). Browser glue renders spreads on canvases from the same geometry for screen (small) and export (full size, in a worker). Album stored in IndexedDB store `albums` (DB version 2).

**Tech Stack:** as phase 1 (Node 22, vanilla ES modules, node --test, Playwright, MediaPipe).

**Spec:** `docs/superpowers/specs/2026-12-13-fotolab-phase2-album-design.md`

## Global Constraints
- Sizes (spread W×H in): 12×36 default, 12×30, 10×30, 8×24, custom. 300 DPI, 3 mm bleed each side (12×36 → 10871×3671 px).
- Normal page: white, 0.4 in outer margin, 0.15 in gutter. Hero page: full-bleed. No slot crosses the spine.
- Moment gap 20 min; burst window 3 s; similarity: mean abs diff of 32×32 grey < 12; keep sharpest (variance of Laplacian).
- Colours: ground #0B0B0E, panel #111115, line #1F1F26, text #F2F2F4, dim #9A9AA3, blue #2563EB (primary/selection), red #DC2626 (brand, brush, delete; red text uses #F87171).
- UI copy Malay, as in the mockup.

## Review Focus
1. **Photos without EXIF** (PNG, screenshots, re-exported JPEGs) — fall back to file lastModified; order stays stable. Task 1 test.
2. **Tiny albums** (1, 2, 3 photos) — valid album, no empty spread crash. Task 3 test.
3. **Group photo whose faces are wider than the slot allows** — crop stays inside the image and keeps the largest centred group of faces. Task 4 test.
4. **Changing album size after layout** — re-layout keeps the photo order; crops follow the new aspect. Task 3/4 tests use two aspects.
5. **Export memory on many spreads** — one spread rendered at a time, photos drawn one at a time and released. Task 7 e2e exports a 2-spread album and checks pixel size.

---

### Task 1: Capture time from EXIF
**Files:** Create `public/js/core/exif.js`, `test/exif.test.js`; Modify `public/js/library.js` (store `time`, `aspect` on import; backfill helper)
**Interfaces:** Produces `readCaptureTime(buf: ArrayBuffer) -> number|null` (ms since epoch, local time read as UTC-naive), `photoTime(rec) -> number` (EXIF else `rec.lastModified` else `rec.added`). Photo records gain `time`, `aspect` (w/h of oriented image).
- [ ] Tests: JPEG fixture written with DateTimeOriginal `2026:05:01 14:30:05` → `Date.UTC(2026,4,1,14,30,5)`; PNG/garbage → null; Motorola (big-endian) and Intel byte orders both parse (build two fixtures with PIL).
- [ ] Run → FAIL; implement (walk JPEG markers to APP1 Exif, IFD0 → ExifIFD pointer 0x8769 → tag 0x9003, fallback 0x0132); run → PASS; commit `feat: read capture time from EXIF`.

### Task 2: Burst collapse and moments
**Files:** Create `public/js/core/album/select.js`, `test/album-select.test.js`
**Interfaces:** `sharpness(img) -> number`; `signature(img) -> Uint8Array(1024)`; `collapseBursts(items: {id,time,sharp,sig}[], windowMs=3000, maxDiff=12) -> items[]` (time-sorted, keeps sharpest of each similar run); `groupMoments(items, gapMs=1_200_000) -> items[][]`.
- [ ] Tests: blurred image sharpness < sharp image; three similar shots 1 s apart → one kept, the sharpest; similar shots 10 s apart → all kept; different shots 1 s apart → all kept; gaps 5/30/5 min → two moments; unsorted input sorted by time.
- [ ] FAIL → implement → PASS → commit `feat: album burst collapse and moments`.

### Task 3: Page templates and album packing
**Files:** Create `public/js/core/album/layout.js`, `test/album-layout.test.js`
**Interfaces:** `TEMPLATES: {id, n, slots: {x,y,w,h}[]}[]` (normalised in the page content box; ids `1`, `2v`, `2h`, `3a`, `3b`, `4`), `HERO = {id:'hero', n:1, bleed:true, slots:[{x:0,y:0,w:1,h:1}]}`; `pickTemplate(orients: ('p'|'l')[], pageAspect) -> template`; `templatesFor(n) -> template[]`; `buildAlbum(moments: {id,orient,score}[][], pageAspect) -> {spreads: {pages: [Page, Page]}[]}` where `Page = {tpl: string, photos: string[]}` (empty page `{tpl:'blank', photos:[]}` only to fill the last spread).
- Packing: per moment, hero = max score; rest in time order chunked to pages of 2–3 (4 when ≥ 8 left; never leave a trailing 1 unless the moment has exactly 1 left); pages fill spreads left→right.
- [ ] Tests: every photo appears exactly once and in time order across pages; each moment starts with a hero page; n=1 → 1 spread [hero, blank]; n=2,3 valid; 2 portraits on a page get `2v`, 2 landscapes `2h`; slots of every template stay inside [0,1] and don't overlap; packing identical for aspects 1.0 and 1.25 except template choice.
- [ ] FAIL → implement → PASS → commit `feat: album templates and packing`.

### Task 4: Smart crop
**Files:** Create `public/js/core/album/crop.js`, `test/album-crop.test.js`
**Interfaces:** `smartCrop(imgAspect: number, faces: {x,y,w,h}[] (normalised), slotAspect: number) -> {x,y,w,h}` normalised crop of the oriented image, aspect = slotAspect (in pixels), maximal size.
- Rule: crop = largest rect of slot aspect; no faces → centred; faces → horizontally centre on faces' bbox centre, vertically put bbox centre at 1/3 from top; clamp in image; if the bbox doesn't fit, centre on the largest face.
- [ ] Tests: no faces → centred; face near left edge stays inside crop and crop inside image; wide group in portrait slot → crop inside image and contains the largest face; crop aspect matches slot aspect for slots 0.66 and 1.5.
- [ ] FAIL → implement → PASS → commit `feat: face-aware smart crop`.

### Task 5: Spread geometry
**Files:** Create `public/js/core/album/geometry.js`, `test/album-geometry.test.js`
**Interfaces:** `SIZES = [{id:'12x36',w:36,h:12,label:'12×36 inci'}, …]`; `spreadPx(size, dpi=300, bleedMm=3) -> {W,H,bleed,dpi}`; `pageRects(spread, page: 'L'|'R', tplId) -> {x,y,w,h}[]` in spread pixels (hero: page area incl. bleed on its outer edges, never past the spine; normal: margin 0.4in, gutter 0.15in); `pageAspect(size) -> number` (content box w/h).
- [ ] Tests: 12×36 → 10871×3671; left-page rects never cross x = W/2, right never < W/2; hero left page starts at x=0, y=0; normal page rects ≥ margin from page edges (+bleed); gutters ≈ 45 px at 300 DPI.
- [ ] FAIL → implement → PASS → commit `feat: spread geometry`.

### Task 6: New look (library + editor restyle)
**Files:** Modify `public/index.html`, `public/style.css`, `public/js/app.js`, `public/js/presets-ui.js`, `public/js/editor.js`, `test/e2e/library.spec.mjs`, `test/e2e/editor.spec.mjs`
- Library per mockup: top bar logo (red mark) + tabs **Gambar | Album**, Import gambar, Export N gambar (blue), ⚙; right sidebar "Preset warna" with preset cards (strip of 3 colours = LUT applied to dark/mid/light skin-ish tones), dashed "+ Import preset", Kekuatan, "Apply ke semua (N)", "Apply ke N dipilih", delete preset via ✕ on card hover. Selected tiles: blue ring + ✓.
- Editor per mockup: header (← Semua gambar, file name, Sebelum/Selepas segmented, Siap), tabs Warna / Kulit / AI Fill (Warna: preset select + Kekuatan for this photo only; Kulit: badge "N muka dikesan", Licin, Tekstur kulit; AI Fill: steps 1–3, Generate, Dah dibuat).
- Keep element ids used by tests where possible; update specs for changed controls (`#preset-select` replaced by cards: select with `page.click('.preset-card:has-text("Warm Test")')`).
- [ ] Update e2e specs first → run → FAIL; restyle → `npm run e2e` PASS; screenshots compared to mockup; commit `feat: new black/blue/red look`.

### Task 7: Album tab
**Files:** Create `public/js/album.js`, `public/js/album-render.js`, `public/js/album-worker.js`; Modify `public/js/store.js` (v2, store `albums`), `public/index.html`, `public/style.css`, `public/js/app.js`; Test `test/e2e/album.spec.mjs` (+ `test/fixtures/album/*.jpg` generated with EXIF times)
**Interfaces:** Consumes Tasks 1–5. `album-render.js`: `drawSpread(ctx, spreadPx, scale, spread, photoInfo: Map<id,{aspect,faces}>, getImage(id, maxSide) -> ImageBitmap|canvas)`. `album-worker.js`: message `{album, index, info}` → full-size JPEG Blob of that spread.
- UI: Album tab shows left panel (Sumber: Semua / Dipilih; Saiz album select; **Susun auto**; **Susun semula**; **Export album**), centre big spread (canvas), bottom strip of spreads (click to open), per-page button **Tukar layout**; drag photo onto photo to swap (within album). Empty state text when no album.
- Susun auto: backfill time/aspect, detect faces on thumbs where `recipe.faces` is null (store them), compute sharp/sig on thumbs, collapse, moments, buildAlbum, save.
- [ ] Write e2e: import 7 fixtures with EXIF times across 2 moments incl. a 3-shot burst → Susun auto → strip shows N spreads, first spread left page is hero, burst collapsed (photo count = 5); Tukar layout changes that page's template; swap by drag changes order; reload keeps album; Export (download fallback) → files `album_spread_01.jpg…` whose decoded size is 10871×3671 (12×36). → FAIL; implement → PASS; commit `feat: smart album tab`.

### Task 8: README
- [ ] Add "Album" section (Malay) + sizes; `npm test && npm run e2e` PASS; commit `docs: album`.
