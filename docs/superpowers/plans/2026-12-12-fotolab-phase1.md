# FotoLab Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local web app for one photographer: import JPEGs, batch-apply Lightroom `.xmp` / `.cube` presets, auto skin retouch, AI generative fill (Nano Banana / Flux), full-res export.

**Architecture:** Plain Node `http` server serves `public/` and proxies AI calls (keys in `.env`). All image maths are pure functions over `{data: Uint8ClampedArray, width, height}` in `public/js/core/`, importable by both browser and `node --test`. Every colour preset (XMP or CUBE) compiles to one 33³ 3D LUT, so batch apply is a single trilinear lookup per pixel. A photo's edits are a recipe rendered on demand (preview at 1600px, export at full res in Web Workers).

**Tech Stack:** Node 22, vanilla ES modules (no build step), `@mediapipe/tasks-vision` (face landmarks), `node --test`, Playwright (pre-installed) for smoke tests.

**Spec:** `docs/superpowers/specs/2026-12-12-fotolab-design.md`

## Global Constraints
- No runtime dependency except `@mediapipe/tasks-vision`; no bundler, no framework.
- `npm start` → server on `http://localhost:5173` (override with `PORT`). `npm test` → all unit tests.
- Keys: `GEMINI_API_KEY`, `FAL_KEY` from `.env` (gitignored). Missing key → that model disabled in the UI, never a crash. Keys never sent to the browser.
- Model ids only in `config.js`.
- Generative fill never changes pixels outside the feathered mask.
- Input JPEG/PNG only; RAW rejected with a message.
- UI copy in Bahasa Melayu (casual), short.

## Review Focus
1. **Portrait photos from camera (EXIF orientation 6/8)** must display and export upright. Decode with `createImageBitmap(blob, {imageOrientation: 'from-image'})` everywhere. Pinned by a Playwright check in Task 9 using a fixture with orientation 6.
2. **Photo with no detected face**: retouch does nothing, panel shows "Tiada muka dikesan". Pinned in Task 5 (`skinMask` with `[]` faces is all zero) and Task 10.
3. **Bad preset file** (malformed XML, `.cube` with `LUT_1D_SIZE`, XMP with zero supported keys): clear error toast, library unchanged. Pinned in Tasks 2 and 3.
4. **Mask touching the photo edge**: crop box clamps to the image, composite still lines up. Pinned in Task 6.
5. **AI call fails** (no key, HTTP error, blocked/safety, response without image, >120 s timeout): error shown, photo unchanged. Pinned in Task 7.

---

### Task 1: Scaffold, server, config

**Files:**
- Create: `package.json`, `.gitignore`, `.env.example`, `config.js`, `server.js`, `server/env.js`, `public/index.html` (placeholder), `test/server.test.js`

**Interfaces:**
- Produces: `config.js` exports `MODELS: Array<{id, label, provider: 'gemini'|'fal', model: string}>` with entries `nano-banana` → gemini `gemini-2.5-flash-image`, `nano-banana-pro` → gemini `gemini-3-pro-image-preview`, `flux-fill` → fal `fal-ai/flux-pro/v1/fill`.
- Produces: `createServer({env, fetchImpl}) -> http.Server` from `server.js` (`node server.js` starts it). Routes: static `public/`; `/vendor/mediapipe/*` → `node_modules/@mediapipe/tasks-vision/*`; `/models/face_landmarker.task` → cached in `models/` (downloaded once from `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task`); `GET /api/config` → `{models: [{id,label,enabled}]}`.
- Produces: `loadEnv(path) -> object` in `server/env.js` (KEY=VALUE lines, `#` comments, merged under `process.env`).

- [ ] **Step 1: Write failing tests** `test/server.test.js`: `GET /api/config` with `env={GEMINI_API_KEY:'x'}` → nano-banana models `enabled:true`, flux-fill `enabled:false`; `GET /` → 200 `text/html`; `GET /../package.json` → 404 (path traversal); `loadEnv` parses `A=1\n# c\nB="two"` → `{A:'1',B:'two'}`.
- [ ] **Step 2: Run** `npm test` → FAIL (module not found).
- [ ] **Step 3: Implement** the files above. `package.json`: `"type":"module"`, scripts `start: node server.js`, `test: node --test test/`.
- [ ] **Step 4: Run** `npm test` → PASS; `npm start` then `curl localhost:5173/api/config` → JSON.
- [ ] **Step 5: Commit** `feat: server scaffold and model config`

### Task 2: LUT core and `.cube` import

**Files:** Create `public/js/core/lut.js`, `test/lut.test.js`

**Interfaces:**
- Produces: `type Lut = {size: number, data: Float32Array}` (RGB triples 0..1, red fastest, as in .cube).
- Produces: `parseCube(text: string) -> Lut` — throws `Error('Fail .cube tak sah: …')` on 1D LUT, missing size, wrong row count; honours `DOMAIN_MIN/MAX` only if default (else throw).
- Produces: `identityLut(size=33) -> Lut`, `buildLut(fn: (r,g,b)=>[r,g,b], size=33) -> Lut`, `applyLut(img, lut, amount=1) -> void` (in place, trilinear, alpha untouched, `amount` blends with original).

- [ ] **Step 1: Failing tests:** identity LUT leaves a random 64-px image unchanged (±1); a size-2 cube that inverts maps (255,0,128)→(0,255,127±1); `amount=0.5` on invert gives ~128; `LUT_1D_SIZE 16` throws matching `/tak sah/`; title/comment lines ignored.
- [ ] **Step 2: Run** `node --test test/lut.test.js` → FAIL.
- [ ] **Step 3: Implement.** Precompute index/fraction tables for 0..255 so the inner loop does no division.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: 3D LUT core and .cube parser`

### Task 3: XMP preset parser

**Files:** Create `public/js/core/xmp.js`, `test/xmp.test.js`, `test/fixtures/sample.xmp`

**Interfaces:**
- Produces: `parseXmp(text) -> {name: string, settings: DevelopSettings, unsupported: string[]}`. Reads `crs:*` both as attributes and child elements; curves from `crs:ToneCurvePV2012{,Red,Green,Blue}` `<rdf:Seq><rdf:li>x, y</rdf:li>`. Name from `crs:Name` / `<rdf:Alt>` else `'Preset'`.
- `DevelopSettings` keys (numbers, default 0; curves default identity `[[0,0],[255,255]]`): `exposure, contrast, highlights, shadows, whites, blacks, temperature, tint, vibrance, saturation, hue{Red,Orange,Yellow,Green,Aqua,Blue,Purple,Magenta}, sat{…}, lum{…}, curve, curveR, curveG, curveB, shadowHue, shadowSat, highlightHue, highlightSat, midHue, midSat, gradeBalance`. Map: `Exposure2012, Contrast2012, Highlights2012, Shadows2012, Whites2012, Blacks2012, IncrementalTemperature|Temperature→temperature, IncrementalTint|Tint→tint, Vibrance, Saturation, HueAdjustmentRed…, SaturationAdjustment…, LuminanceAdjustment…, SplitToningShadowHue/Saturation, SplitToningHighlightHue/Saturation, SplitToningBalance, ColorGradeMidtoneHue/Sat, ColorGradeShadowLum… (ignored → unsupported)`. Absolute `Temperature` (Kelvin) converted relative to 5500K: `temperature = clamp((K-5500)/40, -100, 100)`.
- `unsupported` = every other non-zero/non-default `crs:` key that alters the look (e.g. `Clarity2012, Texture, Dehaze, Sharpness, PostCropVignetteAmount, GrainAmount`), excluding metadata keys (`Version, ProcessVersion, PresetType, UUID, SupportsAmount, …`).
- Throws `Error('Fail .xmp tak sah …')` if no `crs:` keys found or XML unparseable. Uses regex scanning, not DOMParser, so it runs in Node.

- [ ] **Step 1: Failing tests** with `sample.xmp` (fixture includes Exposure2012=+0.50, Contrast2012=+20, HueAdjustmentOrange=-10, a 3-point ToneCurvePV2012, Clarity2012=+15, attribute and element forms): asserts the parsed values, `unsupported` contains `'Clarity2012'` and not `'Version'`, `Temperature="6300"` → `temperature===20`, empty string throws `/tak sah/`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: Lightroom XMP preset parser`

### Task 4: Develop settings → LUT

**Files:** Create `public/js/core/develop.js`, `public/js/core/curve.js`, `test/develop.test.js`

**Interfaces:**
- Consumes: `buildLut` (Task 2), `DevelopSettings` (Task 3).
- Produces: `curveTable(points: [x,y][]) -> Float32Array(256)` (monotone cubic / Fritsch–Carlson, values 0..1, clamped).
- Produces: `developToLut(settings, size=33) -> Lut`.

Pipeline per grid colour (sRGB in, sRGB out), in order: (1) white balance: `R*=1+t*0.003, B*=1-t*0.003`, tint on G `*=1-tint*0.002` (t=temperature); (2) to linear, `*2^exposure`, back to sRGB; (3) contrast: S-curve `y = x + c/100*0.5*sin(2πx)/(2π)*… ` — any smooth S around 0.5 whose slope at 0.5 grows with contrast; (4) tonal: on luma L, add `highlights/100*0.25*w_h(L)` etc. with smooth weights peaking at L≈0.75 (highlights), 0.25 (shadows), 1.0 (whites), 0.0 (blacks), applied as RGB ratio scale; (5) master curve then R/G/B curves; (6) HSL: convert to HSL, 8 hue centres (0,30,60,120,180,240,270,300°), raised-cosine weights of width ±45°, hue shift ±30° at ±100, sat ×(1+s/100), lum ±0.2·weight·sat; (7) vibrance (boost scaled by 1−sat) and saturation; (8) colour grading: tint shadows/mids/highlights toward hue at sat/100·0.15 with luma weights shifted by `gradeBalance`.

- [ ] **Step 1: Failing tests:** default settings → LUT within 1/255 of identity; `exposure:+1` makes mid-grey 0.5 sRGB brighter (>0.68); `contrast:+50` darkens 0.25 and brightens 0.75; `saturation:-100` gives r≈g≈b; `curveTable([[0,0],[128,64],[255,255]])[128]≈64/255` and is monotone; `hueOrange` shift doesn't move pure blue.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: compile develop settings to LUT`

### Task 5: Skin retouch core

**Files:** Create `public/js/core/retouch.js`, `test/retouch.test.js`

**Interfaces:**
- Produces: `type Face = {oval: [x,y][], exclude: [x,y][][]}` (pixel coords at the image's own scale; `exclude` = eye, brow, lip polygons).
- Produces: `skinMask(img, faces: Face[]) -> Float32Array(w*h)` 0..1: inside the face oval scaled ×1.15 plus a neck band below the chin (oval width, 0.5× oval height), × soft skin-tone score in YCbCr (Cb 77–127, Cr 133–173, 8-unit soft edges), minus exclude polygons dilated by 3% of face width, then box-blurred by 1.5% of face width.
- Produces: `smoothSkin(img, mask, {smooth: 0..100, detail: 0..100, radius: number}) -> void` in place: base = guided filter (radius, eps = (0.02+smooth/100·0.08)²) per channel; fine = img − gaussian(img, max(1, radius/12)); out = base + fine·detail/100; img = lerp(img, out, mask·smooth/100).
- Produces: `faceRadius(faces) -> number` = 3% of median face width (min 2).

- [ ] **Step 1: Failing tests:** `skinMask(img, [])` all zeros; on a synthetic 200×200 skin-coloured image with a square oval and one exclude square, mask > 0.8 at oval centre, < 0.1 inside exclude, 0 far outside; `smoothSkin` on noisy skin patch lowers std-dev inside mask by >40% at smooth=100, detail=0, leaves pixels with mask 0 byte-identical; detail=100 keeps std-dev higher than detail=0.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (box filters via integral images for speed). **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: skin mask and edge-preserving smoothing`

### Task 6: Generative fill geometry

**Files:** Create `public/js/core/fillgeo.js`, `test/fillgeo.test.js`

**Interfaces:**
- Produces: `maskBounds(mask: Uint8Array, w, h) -> {x,y,w,h} | null`.
- Produces: `cropBox(bounds, imgW, imgH, pad=0.35, maxSide=1024) -> {x,y,w,h,scale}`: expand by `pad`·max(bounds side) each way, make square-ish, clamp inside the image, `scale = min(1, maxSide/max(w,h))`.
- Produces: `featherMask(mask, w, h, radius) -> Float32Array` (box blur ×3, then values where original mask=1 forced ≥ 0.98).
- Produces: `compositePatch(img, patch, box, feather) -> void`: `patch` is `{data,width,height}` already resized to `box.w×box.h`; blends into `img` at `box` with weight `feather[(y)*W + x]` (feather in full-image coords); pixels with weight 0 untouched.

- [ ] **Step 1: Failing tests:** mask touching the right/bottom edge → box stays within image and still contains bounds; empty mask → `maskBounds` null; compositing a red patch with a centre-circle mask leaves every pixel with feather 0 byte-identical and makes the centre red.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: generative fill crop and composite`

### Task 7: AI fill endpoint

**Files:** Create `server/providers/gemini.js`, `server/providers/fal.js`, `server/fill.js`; Modify `server.js`; Test `test/fill.test.js`

**Interfaces:**
- Consumes: `MODELS` (Task 1).
- Produces: `POST /api/fill` JSON `{modelId, prompt, image: dataURL PNG, mask: dataURL PNG (white = edit)}` → `200 {image: dataURL}` or `4xx/502 {error: string}` (Malay message). Body limit 25 MB.
- `geminiFill({apiKey, model, prompt, imageB64, maskB64, fetchImpl}) -> Buffer`: POST `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, header `x-goog-api-key`, parts: text instruction (“Edit only the area that is white in the second image (the mask). Inside it: ${prompt}. Keep everything else, the lighting, perspective and grain identical. Return the full image at the same size.”), image, mask; `generationConfig.responseModalities: ['IMAGE']`. Returns the first `inlineData` image; none → throw `'Model tak pulangkan gambar (mungkin disekat).'`.
- `falFill({apiKey, model, prompt, imageDataUrl, maskDataUrl, fetchImpl}) -> Buffer`: POST `https://fal.run/${model}`, header `Authorization: Key …`, body `{prompt, image_url, mask_url, output_format:'png'}`, then fetch `images[0].url`.
- 120 s timeout via `AbortSignal.timeout`.

- [ ] **Step 1: Failing tests** with a fake `fetchImpl`: gemini happy path returns decoded bytes and sent header/model correctly; gemini response with only text → 502 with `/tak pulangkan/`; fal happy path (two fetches); disabled model (no key) → 400 `/API key/`; unknown modelId → 400; upstream 500 → 502 with the upstream message included.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: AI generative fill proxy (Gemini, fal)`

### Task 8: Recipe renderer, storage, export worker

**Files:** Create `public/js/core/render.js`, `public/js/store.js`, `public/js/export-worker.js`, `public/js/export.js`; Test `test/render.test.js`

**Interfaces:**
- Produces: `type Recipe = {presetId: string|null, amount: number (0..1), retouch: {smooth, detail} | null, faces: Face[] (normalised 0..1 coords) | null, fills: {box:{x,y,w,h} normalised, maskPng: Blob, patchPng: Blob}[]}`; `defaultRecipe()`.
- Produces: `renderPixels(img, recipe, {lut, fills: decoded [{box,mask,patch}]}) -> void` order: fills (in pixel space at this scale) → retouch (faces scaled to this size) → LUT. Pure, Node-testable.
- Produces (browser): `store.js`: `putPhoto({id, name, blob, recipe})`, `getPhoto(id)`, `listPhotos()`, `updateRecipe(id, recipe)`, `deletePhoto(id)`, `putPreset({id, name, kind:'xmp'|'cube', lut:{size,data}, unsupported})`, `listPresets()`, `deletePreset(id)` — IndexedDB `fotolab` v1, stores `photos`, `presets`.
- Produces (browser): `exportPhotos(ids, {quality=0.95, onProgress})`: asks `showDirectoryPicker()` (fallback: individual downloads), runs a pool of `min(4, hardwareConcurrency-1)` workers; each worker decodes with `createImageBitmap(blob,{imageOrientation:'from-image'})`, renders full res on `OffscreenCanvas`, writes `<name>_fotolab.jpg`, closes the bitmap.

- [ ] **Step 1: Failing tests:** `renderPixels` with no preset/no retouch/no fills leaves pixels identical; with an invert LUT at amount 1 inverts; faces given in normalised coords are scaled (retouch changes pixels only inside the scaled face area).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: recipe renderer, storage and export`

### Task 9: Library UI — import, presets, batch apply, export

**Files:** Create `public/index.html`, `public/style.css`, `public/js/app.js`, `public/js/library.js`, `public/js/presets-ui.js`; Test `test/e2e/library.spec.mjs` (plain Playwright script run by `npm run e2e`), fixtures `test/fixtures/portrait-orient6.jpg`, `test/fixtures/warm.cube`

**Interfaces:**
- Consumes: Tasks 2–4, 8.
- UI: top bar — `Buka folder` (showDirectoryPicker / file input with `multiple`), drag-drop (files and folders via `webkitGetAsEntry`), preset dropdown + `Import preset` (.xmp/.cube, multiple), amount slider, `Apply semua` / `Apply pilihan`, `Export`. Grid of thumbnails (400px, rendered with recipe), click selects (shift/ctrl multi), double-click opens editor (Task 10). Non-JPEG/PNG files skipped with toast "N fail RAW/lain dilangkau — export JPEG dulu". XMP with `unsupported` keys → toast listing them. Progress bar during apply/export.

- [ ] **Step 1: Write e2e script:** start server, open page, upload the two fixtures + a fake `.CR3`, import `warm.cube`, Apply semua, assert toast about skipped file, thumbnail of orient6 is taller than wide, a thumbnail pixel got warmer than before; trigger export (fallback download path) and assert a JPEG download.
- [ ] **Step 2: Run** `npm run e2e` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS; take screenshot for review.
- [ ] **Step 5: Commit** `feat: library UI with batch presets and export`

### Task 10: Editor UI — before/after, retouch, generative fill

**Files:** Create `public/js/editor.js`, `public/js/faces.js`, `public/js/fill-ui.js`; Modify `public/js/app.js`, `public/style.css`; Test `test/e2e/editor.spec.mjs`

**Interfaces:**
- Consumes: Tasks 5–8, `/api/config`, `/api/fill`.
- `faces.js`: `detectFaces(bitmap) -> Face[]` normalised, via MediaPipe FaceLandmarker (`/vendor/mediapipe/vision_bundle.mjs`, wasm `/vendor/mediapipe/wasm`, model `/models/face_landmarker.task`, `numFaces: 10`), oval from `FACE_LANDMARKS_FACE_OVAL`, excludes from left/right eye, brows, lips connection sets. Cached in recipe on first detection.
- Editor: 1600px preview, hold `\` or button for before/after; panel "Retouch kulit" with Smooth/Detail sliders (debounced 150 ms re-render), shows "Tiada muka dikesan" when none; "Generative fill": brush size, paint/erase on overlay canvas, prompt box, model dropdown (disabled entries say "tiada API key"), `Generate` → spinner → preview result, `Terima` / `Cuba lagi` / `Batal`; list of fills with delete. Generation runs on the full-res original crop (`cropBox` with `maxSide` 1024), result resized back to crop size and stored as `patchPng`. Recipe saved to IndexedDB on every change; `Esc` back to grid.

- [ ] **Step 1: Write e2e script:** mock `/api/fill` via `page.route` returning a solid-magenta PNG; open a fixture, paint a stroke, prompt "tukar jadi bunga", Generate → Terima; assert a pixel under the stroke is magenta-ish and a corner pixel is unchanged; mock returning 502 shows the error toast and leaves the image unchanged; a no-face fixture shows "Tiada muka dikesan".
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS; screenshot.
- [ ] **Step 5: Commit** `feat: editor with skin retouch and generative fill`

### Task 11: README (Malay)

**Files:** Create `README.md`
- [ ] **Step 1:** Write: install Node, `npm install`, copy `.env.example` → `.env` and where to get each key (Google AI Studio for Gemini, fal.ai dashboard for FAL), `npm start`, workflow walkthrough, limits (no RAW, EXIF not copied, XMP keys not supported), how to change model ids in `config.js`.
- [ ] **Step 2:** `npm test && npm run e2e` → all PASS.
- [ ] **Step 3: Commit** `docs: README`

### Task 12: Windows .exe (added after owner asked for an exe)

**Files:** Create `electron/main.cjs`, `public/js/settings-ui.js`, `scripts/fetch-model.mjs`; Modify `server.js`, `package.json`, `public/index.html`; Test `test/settings.test.js`

**Interfaces:**
- Consumes: `createServer` (Task 1).
- `createServer({env, fetchImpl, settingsPath, modelsDir})`: keys = `settings.json` (if present) over `env`. `GET /api/settings` → `{gemini: boolean, fal: boolean}` (never the keys). `POST /api/settings {geminiKey?, falKey?}` → writes file (empty string clears), `/api/config` reflects it immediately.
- `electron/main.cjs`: starts `createServer` on `127.0.0.1:0` with `settingsPath = app.getPath('userData')/settings.json`, `modelsDir = process.resourcesPath/models` when packaged; opens a 1400×900 BrowserWindow on it; no node integration in the page.
- `npm run dist` → `electron-builder --win portable nsis --x64` → `dist/FotoLab-<ver>-portable.exe` and installer. `scripts/fetch-model.mjs` downloads the face model into `models/` (run before build).

- [ ] **Step 1: Failing tests:** POST settings then GET `/api/config` shows gemini models enabled; GET `/api/settings` body contains no key text; empty string clears the key.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS; `npm run dist` → exe exists in `dist/`.
- [ ] **Step 5: Commit** `feat: Windows exe packaging and in-app API key settings`
