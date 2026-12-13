# FotoLab Phase 5 (Album lengkap) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Cover, text, slot crop and straighten. **Spec:** `docs/superpowers/specs/2026-12-13-fotolab-phase5-album-complete-design.md`

## Global Constraints
Copy in Malay ("Cover", "+ Teks", "Tukar gambar", "Elegan", "Moden", "Tangan", "Putih", "Hitam", "Crop auto", "Luruskan"). Fonts bundled in `public/fonts`. Cover = one page + 3 mm bleed.

## Review Focus
1. Old saved albums without `cover`, `texts`, `crops` open and export as before. (album e2e unchanged)
2. Fonts not yet loaded when drawing → text drawn in a fallback font. `ensureFonts()` awaited before any text draw (page and worker).
3. Text near the page edge stays where placed at any preview scale (position is relative to the page, not pixels). (Task 1 unit test)
4. Swap a cropped photo to another slot → crop follows the photo. (Task 2 e2e)
5. Rotation 0 renders identically to before (no resampling). (render guard `if (rotate)`)

### Task 1: pure maths — `coverPx(size)`, `pagePx` text helpers, `adjustedCrop(imgAspect, slotAspect, adj)`, `rotateFill(w, h, deg)`; tests in `test/album-geometry.test.js`, `test/album-crop.test.js`, `test/frame.test.js`.
### Task 2: album model + renderer + UI (cover, picker, texts, slot crop) + export; e2e `test/e2e/album-extra.spec.mjs`.
### Task 3: straighten in editor + renderer; e2e step in `compose.spec.mjs`.
### Task 4: README; full run; commit.
