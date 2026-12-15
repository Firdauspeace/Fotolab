# FotoLab Phase 9 (RAW Develop) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Edit RAW from the real 16-bit data (Develop tab), show camera info, sort the library, keep originals untouched.
**Architecture:** Pure develop maths in `core/develop-raw.js`; LibRaw decodes RAW to 16-bit linear in a worker; the local
server streams originals by path (`/api/file`); `renderBase` runs develop first. The developed full-size JPEG stays as fallback.
**Tech Stack:** vanilla ES modules, libraw-wasm 1.6, Node http server, Electron 45, node:test, Playwright.
**Spec:** docs/superpowers/specs/2026-12-15-fotolab-phase9-raw-develop-design.md

## Global Constraints
- Never write, rename or delete an original file. A missing RAW never blocks: use the stored fallback JPEG.
- Develop on an 8-bit source at default settings is an exact identity (pixel-equal).
- UI copy in Malay. Slider names: Exposure, Contrast, Highlights, Shadows, Whites, Blacks, Temp, Tint, Vibrance, Saturation, Sharpening, Noise.
- Unsupported file message names the file, the camera model when known, and suggests Adobe DNG Converter.

## Review Focus
- RAW whose folder was moved/unplugged after import: editor/export fall back silently with one toast. (Task 4 test: 404 from /api/file -> fallback render, no error.)
- Old recipes with ChatGPT `adjustments` must look the same after migration. (Task 5 test.)
- JPEG without EXIF / RAW without lens: info panel shows "–", never "undefined". (Task 2 + 6 tests.)
- Pausing then cancelling import leaves no half-saved photo. (Task 3 e2e.)
- `/api/file` with a relative path, a non-image file, or `..`: 400/404, never serves it. (Task 3 unit test.)

---

### Task 1: Develop maths (`public/js/core/develop-raw.js`)
**Produces:** `DEVELOP_DEFAULTS` (all 0); `isDefaultDevelop(d)`; `developLinear(src: Uint16Array|Float32Array rgb, n, d, {base:'raw'|'image'}) -> Uint8ClampedArray rgba`;
`developImageData(img: ImageData, d)` (in place, 8-bit sRGB source); `sharpenNoise(img, {sharpen, noise}, scale)`.
- [ ] Tests `test/develop-raw.test.js`: identity on 8-bit at defaults; +1 EV doubles linear mid-grey (sRGB 0.214 -> ~0.46 in linear-doubled out);
  Temp +50 raises R/B ratio; Highlights -100 brings a pixel at linear 1.6 below 255 in at least one channel while default clips it;
  Blacks -50 darkens shadows, Whites +50 brightens near-white; Saturation -100 gives grey; output monotonic in input luminance.
- [ ] Implement (tone: 4096-entry LUT on luminance over linear 0..4, ratio-preserving, soft shoulder above 0.8; RAW base curve = mild S); run; commit.

### Task 2: Camera info
**Produces:** `readExif(buf: ArrayBuffer) -> {make, model, lens, iso, shutter, aperture, focal, time}` (null fields when absent) in `core/exif.js`;
`formatInfo(meta) -> {camera, lens, exposure}` strings with "–" for missing; raw-worker returns `meta` the same shape from LibRaw `metadata(true)`.
- [ ] Fixture `test/fixtures/exif/full.jpg` (Make, Model, LensModel, ISO 800, 1/200, f/2.8, 85 mm). Tests for readExif + formatInfo (incl. empty).
- [ ] Implement; import stores `rec.meta`; run; commit.

### Task 3: Originals by path, import with pause/cancel, clear errors
**Produces:** `GET /api/file?path=` (absolute, image extension, exists -> bytes; else 400/404); Electron preload `window.fotolabDesktop = {pathFor(file), pickFiles(), pickFolder()}`
(native dialogs return absolute paths); `rec.source = {path, folder}` (folder also from webkitRelativePath in browser); progress bar Pause/Batal; `rawErrorText(name, err, model)`.
- [ ] Unit tests (server): serves a fixture by absolute path; 400 for relative path, 400 for `.txt`, 404 missing.
- [ ] Unit test: `rawErrorText` mentions file, model, "DNG".
- [ ] e2e: fake.CR3 import shows the DNG advice; Pause then Batal leaves tile count unchanged.
- [ ] Implement; run; commit.

### Task 4: Develop in the render pipeline + RAW source
**Produces:** `renderBase` applies `developImageData` + `sharpenNoise` first when `recipe.develop` is non-default and the bitmap is not already developed;
`loadSource(rec, maxSide) -> {bitmap, developed:boolean}` in `public/js/raw-source.js`: RAW with `source.path` -> fetch `/api/file` -> raw-worker `{mode:'linear', half}` -> developLinear -> bitmap (developed=true);
otherwise decode(blob). Used by editor and export worker. Import fallback JPEG is made with `developLinear(defaults, base:'raw')`.
- [ ] e2e (raw suite): DNG imported by path, exposure +1 in recipe -> exported JPEG brighter than default export; path removed (route 404) -> export still succeeds.
- [ ] Implement; run all e2e; commit.

### Task 5: Editor tab Develop
**Produces:** rail tab `tab-develop` (first), panel with the 12 sliders (ranges: Exposure -5..5 step 0.05, others -100..100, Sharpening/Noise 0..100), reset, live preview from cached linear preview (RAW) or 8-bit preview;
migration `migrateAdjustments(recipe)` (light->exposure light/100, contrast, warmth->temp, saturation) removing `adjustments`; "Pelarasan" sliders removed from Warna.
- [ ] Unit test migrateAdjustments; e2e: slider moves preview brighter, undo restores, Before shows original.
- [ ] Implement; run; commit.

### Task 6: Library info panel + sorting
**Produces:** `#lib-sort` select (Ikut import | Masa diambil | Folder | Kamera | Babak) persisted in localStorage; group headers `.grp-head` with name and count;
info panel `#photo-info` under presets showing camera, lens, exposure, date, folder for the single selected photo.
- [ ] Pure `groupPhotos(list, mode) -> [{key, label, ids}]` in `core/groups.js` with tests (camera, folder, scene gap 20 min, missing -> "Tanpa maklumat").
- [ ] e2e: sort by Kamera shows a header per camera; selecting a photo fills the info panel.
- [ ] Implement; run; commit.

### Task 7: Release 0.7.0
- [ ] README (RAW section, formats, DNG advice, limits), Tentang "Apa baru", version 0.7.0; full unit + e2e + electron smoke; push main (GitHub builds the installer).
