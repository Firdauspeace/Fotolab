# FotoLab: design (fasa 1)

## Intent
Personal photo-editing tool for a photographer's own daily work (likely wedding/event). Replace the repetitive part of the workflow: apply a favourite colour preset to hundreds of photos, retouch skin automatically, and use AI generative fill on single photos. For the owner's use only: no login, no billing, no multi-user.

## Goals (fasa 1)
- Grid of photos: drag a folder/files in, see thumbnails.
- Presets: import Lightroom `.xmp` presets and `.cube` LUTs, save them, apply one to all (or selected) photos in one click.
- Skin retouch: "Smooth" and "Detail" sliders; faces detected automatically; skin softened while eyes, brows, lips, hair keep their sharpness and texture survives.
- Generative fill: open a photo, paint a region, type a prompt, choose model (Nano Banana / Flux) from a dropdown, preview the result, accept or retry.
- Export all edited photos at full resolution (JPEG), as a zip or individually.

## Non-goals (fasa 1)
- Smart album auto-layout (fasa 2).
- Full Photoshop layers/brush/clone tools.
- RAW files (CR3/NEF/ARW): browsers cannot decode them. Input is JPEG/PNG (e.g. exported from camera or Lightroom).
- Selling the app, accounts, cloud sync.

## Anti-goals
- Retouch that makes skin plastic/blurry or smears eyes and hair.
- Generative fill that changes pixels outside the painted region.
- Batch apply so slow it is faster to do it in Lightroom.
- API keys exposed anywhere other than the owner's own machine.

## Approaches considered
1. **Local web app: small Node server + browser UI** (chosen). Runs on the laptop with `npm start`, opens in the browser. Server serves the UI and proxies AI calls, so API keys live in a local `.env`. Fast to build, easy to change by asking Claude.
2. Desktop app (Electron/Tauri). Native feel and file access, but heavier to build and package; no real gain for a single user.
3. Pure browser page with keys typed into the page. Simplest, but keys stored in the browser and some AI APIs block browser calls (CORS).

## How (builder's calls, stated to the owner)
- Node 22, no framework on the server (plain `http`), vanilla JS ES modules in the browser, no build step. Tests with `node --test`; one Playwright smoke test.
- Image processing in the browser. Preview runs on a downscaled copy; export runs full-res in Web Workers so the UI stays responsive.
- `.cube`: parse 3D LUT, apply with trilinear interpolation.
- `.xmp`: support the common Lightroom sliders: Exposure, Contrast, Highlights, Shadows, Whites, Blacks, Temperature/Tint (relative), Vibrance, Saturation, HSL (hue/sat/lum for 8 colours), Tone Curve (PV2012 point curves incl. R/G/B), Color Grading / Split Toning, Clarity approximation skipped in v1. Unsupported keys are listed to the user, not silently ignored.
- Skin retouch: MediaPipe Face Landmarker (bundled via npm, model file downloaded once) to find faces and exclude eyes/brows/lips; skin mask from skin-tone colour within/around faces, feathered; smoothing via edge-preserving (guided) filter on the low-frequency layer, "Detail" re-adds fine high-frequency texture.
- Generative fill: crop a box around the mask (padding), scale to model limits, send image + mask + prompt. Flux uses its fill/inpaint endpoint with the mask; Nano Banana (Gemini image) gets the image, the mask and an instruction. The result is always composited back only inside the feathered mask, so the rest of the photo is pixel-identical.
- Model ids live in config, not code, so a new version (e.g. a newer Flux) is a one-line change.
- Edits are non-destructive per photo: original + recipe (preset, retouch values, fill patches); rendered on export.

## Left to the builder
UI layout details, exact filter parameters, tile/worker counts, file naming on export.

## Builder's calls made while writing (owner can veto)
- AI providers: Nano Banana through Google's Gemini API (`GEMINI_API_KEY`), Flux through fal.ai (`FAL_KEY`). Both keys go in `.env`; the app runs without them and simply disables that model in the dropdown.
- Presets and photo edits are stored in the browser (IndexedDB), so the session survives a reload.
