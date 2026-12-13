# FotoLab Phase 3 (Culling) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Pilih" tab that labels likely rejects (Kabur, Mata tutup, Berulang) and lets the owner keep/reject by keyboard; rejects stay out of Album and Export.

**Architecture:** Pure labelling rules in `public/js/core/cull.js` (node-tested). Browser analysis (`public/js/cull-analyse.js`) decodes each original at 1024 px, measures sharpness (whole + largest face), eye blinks via MediaPipe blendshapes and the burst signature, and stores `cull` on the photo record. UI in `public/js/cull.js`; decisions in `photo.pick`.

**Tech Stack:** Vanilla ES modules, IndexedDB (existing `photos` store), MediaPipe tasks-vision (already vendored), node:test, Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-12-13-fotolab-phase3-culling-design.md`

## Global Constraints
- UI copy in Malay: tab "Pilih"; labels "Kabur", "Mata tutup", "Berulang"; buttons "Analisa", "Terima cadangan"; keys P simpan, X buang, U belum pasti, ← →.
- Kabur: sharpness < 0.35 × median (face-sharpness vs median of face-sharpness when the photo has a face ≥ 1% of the image; else whole-image vs median of whole-image).
- Mata tutup: a face ≥ 1% of the image with eyeBlinkLeft > 0.5 and eyeBlinkRight > 0.5.
- Berulang: burst (≤ 3000 ms apart by camera time, signature diff < 12) members except the sharpest; no camera time → never.
- Never delete/move files. Labels are suggestions until P/X or Terima cadangan. Re-running Analisa keeps `pick`.

## Review Focus
1. One photo, or a set where all photos are equally sharp → nothing is Kabur (median-relative rule must not flag ~half the set). Test in Task 1.
2. Photos imported after an analysis → shown "belum dianalisa"; Analisa only decodes those, but labels are recomputed over the whole set. Test in Task 3 e2e.
3. Everything rejected, then Album "Semua" → toast "Tiada gambar" instead of an empty album. Test in Task 3 e2e.
4. Face detector unavailable (model missing) → analysis still finishes with Kabur/Berulang only. Covered by `faces: null` path in Task 1 tests.
5. Explicitly selected rejected photos still export (owner chose them). Test in Task 3 e2e.

---

### Task 1: Labelling rules
**Files:** Create `public/js/core/cull.js`; Modify `public/js/core/album/select.js`; Test `test/cull.test.js`
**Interfaces:** Produces `burstGroups(items, windowMs=3000, maxDiff=12) -> item[][]` (select.js; `collapseBursts` reimplemented on it), `cullLabels(items) -> Map<id, string[]>` where item = `{id, time|null, sharp, faceSharp|null, faceArea, blink:[l,r]|null, sig|null}` and labels ⊂ `['kabur','mata','berulang']`, `suggest(labels) -> 'keep'|'reject'`, `LABELS = {kabur:'Kabur', mata:'Mata tutup', berulang:'Berulang'}`.
- [ ] Tests: `uniform set flags nothing`; `one photo flags nothing`; `photo at 20% of median is kabur, 50% is not`; `face sharpness compared with face medians`; `both eyes > 0.5 on a big face is mata, one eye or tiny face is not`; `burst: all but sharpest are berulang; null time never`; `suggest: any label -> reject`. Run `node --test test/cull.test.js` → FAIL.
- [ ] Implement; `npm test` → PASS (existing collapseBursts tests still pass). Commit `feat: culling rules`.

### Task 2: Browser analysis
**Files:** Create `public/js/cull-analyse.js`; Modify `public/js/faces.js`
**Interfaces:** `faces.js` adds `detectFacesBlink(bitmap) -> [{box:{x,y,w,h} normalised, blink:[l,r]}]` (own landmarker with `outputFaceBlendshapes: true`). `cull-analyse.js`: `analysePhoto(blob, time) -> {v:1, sharp, faceSharp, faceArea, blink, sig}` (1024 px long side; face fields null when no face ≥ 1%; `sig` only when time != null).
- [ ] Verified through Task 3 e2e (face.jpg: no mata, sharp; blurred copy: kabur).

### Task 3: Tab Pilih + integration
**Files:** Create `public/js/cull.js`; Modify `public/index.html` (nav button `#nav-pick`, `#view-pick`), `public/js/app.js`, `public/js/library.js` (meta gets `pick`, `cull`; tile class `rejected` + badge "Dibuang"; `setPick(ids, pick)`; export-all excludes rejects), `public/js/album.js` (source Semua excludes rejects), `public/style.css`; Test `test/e2e/pick.spec.mjs`, fixtures `test/fixtures/pick/` (sharp, blurred copy, face.jpg, a 2-frame burst).
**Interfaces:** Consumes Tasks 1–2. Produces `lib.setPick(ids, 'keep'|'reject'|null)`, `lib.keptIds()`.
- UI: left list of filter chips with counts (Semua, Kabur, Mata tutup, Berulang, Belum dianalisa, Disimpan, Dibuang) + **Analisa** + **Terima cadangan**; centre big photo with labels and decision; bottom filmstrip; buttons Simpan (P) / Buang (X) / Belum pasti (U).
- [ ] e2e: import fixtures → Pilih → Analisa → blurred copy has "Kabur", burst loser "Berulang", face.jpg no label; X/P/U and arrows change decision; Terima cadangan rejects labelled ones; reload keeps decisions; Gambar shows "Dibuang" badges; Export (all) downloads only kept; Album Semua count excludes rejects; import one more photo → "Belum dianalisa (1)", Analisa again keeps earlier decisions. → FAIL; implement → PASS. Commit `feat: Pilih tab (culling)`.

### Task 4: README + full run
- [ ] README section "Tab Pilih"; `npm test` and `npm run e2e` pass; commit `docs: culling`.
