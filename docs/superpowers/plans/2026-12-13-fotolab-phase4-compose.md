# FotoLab Phase 4 (Komposisi) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Crop and AI expand per photo, non-destructive, flowing into thumbnails, Export and Album.
**Architecture:** Pure frame maths in `public/js/core/frame.js`; `render-browser.js` applies `recipe.frame`/`recipe.expand`; editor tab "Komposisi".
**Tech Stack:** as before. **Spec:** `docs/superpowers/specs/2026-12-13-fotolab-phase4-compose-design.md`

## Global Constraints
Ratios Asal, 1:1, 4:5, 2:3, 3:2, 16:9. Copy in Malay ("Komposisi", "Crop", "Luaskan guna AI", "Crop auto", "Saiz", "Generate", "Terima", "Cuba lagi", "Batal", "Buang komposisi"). Original pixels never altered by the AI.

## Review Focus
1. Ratio equal to the photo's own ratio → no expand needed: Luaskan shows "Gambar dah ikut nisbah ni", Generate disabled. (Task 1 test: expandFrame returns {0,0,1,1}.)
2. Photo with fills and retouch, then crop → fills land at the right place (render order: fills on original, then frame). (Task 2 e2e.)
3. Old recipes without frame render exactly as before. (existing e2e unchanged.)
4. AI returns a different size → stretched to the frame size (known limitation, same as AI Fill).
5. Album with a cropped photo uses the new aspect. (Task 1 frameAspect test + Task 2 e2e.)

### Task 1: Frame maths
Files: `public/js/core/frame.js`, `test/frame.test.js`. Produces `RATIOS`, `cropFrame(imgAspect, ratio, faces, size=1)`, `expandFrame(imgAspect, ratio, pos=0.5)`, `moveFrame(frame, dx, dy)`, `isExpand(frame)`, `frameAspect(imgAspect, frame)`, `mapFaces(faces, frame)`, `framedSize(W, H, frame, maxSide)`.
- [ ] Tests fail → implement → pass → commit `feat: composition frame maths`.

### Task 2: Render + editor tab + integration
Files: `public/js/render-browser.js`, `public/js/editor.js`, `public/js/library.js` (effective aspect), `public/js/album.js`, `public/style.css`, `test/e2e/compose.spec.mjs`.
- [ ] e2e: 1:1 crop → tile square, export square; expand 3:2 photo to 2:3 with mocked AI (magenta) → request image is 2:3 and mask white only top/bottom, result top magenta / centre original; Buang komposisi restores; reload keeps; album aspect uses frame. FAIL → implement → PASS → commit `feat: Komposisi tab (crop + AI expand)`.

### Task 3: README + full run → commit.
