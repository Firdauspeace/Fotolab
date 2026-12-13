# FotoLab phase 4: Komposisi (crop + AI expand)

## Intent
Owner asked from the start to "redo composition". Approved design ("ok"): editor tab **Komposisi** with ratio (Asal, 1:1, 4:5, 2:3, 3:2, 16:9) and two ways: **Crop** (local, face-aware auto placement, drag to move, size slider) and **Luaskan guna AI** (bigger canvas, drag photo inside it, AI fills the new area via Nano Banana / Flux, optional prompt, Generate → Terima / Cuba lagi / Batal). Non-destructive. Preset, retouch and AI Fill still apply; thumbnails, Export and Album use the new framing.

## Non-goals
Expanding from an album slot, straighten, moving people, free-form ratio.

## Approaches
1. **Frame in the recipe (picked).** `recipe.frame = {x,y,w,h}` normalised to the original (inside [0,1] = crop, beyond = expand) and `recipe.expand = {patchPng, prompt, modelId}` (AI image of the whole frame). Render: fills + retouch on the original pixels, then place into the frame over the AI patch, then the preset LUT over the whole output (AI border gets the same colour).
2. Bake a new image file per composition: simpler render, but destroys non-destructive editing and doubles storage.
3. Expand via a dedicated outpaint endpoint per provider: unknown/unstable APIs; the existing fill endpoint with a mask does the job.

## Rules (builder's calls)
- Crop auto = album smartCrop (face box centre on upper third, whole face inside), then the size slider (40–100%) shrinks around that centre, clamped inside the photo.
- Expand frame = smallest frame of the ratio containing the photo; position slider/drag moves the photo along the free axis. Changing ratio, position or mode drops an AI patch made for another frame.
- Expand request: frame image ≤ 1024 px long side, photo drawn in, new area filled by edge colour (stretched border pixels), mask white = new area. Prompt = "Extend the photo naturally into the masked area, seamless with the existing picture" + owner's text.
- The original sits on top of the AI patch with a feather of 1.5% of the long side on expanded sides only, so the original pixels are never changed by the AI.
- AI Fill tab shows and paints on the un-framed photo (fills stay in original coordinates).
- Album uses the framed aspect, with faces mapped into the frame.
