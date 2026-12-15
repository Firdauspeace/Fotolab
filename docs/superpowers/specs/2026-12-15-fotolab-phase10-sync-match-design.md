# FotoLab phase 10: preset sendiri, sync terpilih, samakan warna majlis

## Intent
Owner (wedding photographer) edits one photo of a scene and wants the rest of the event to follow, choosing
what is copied (colour only, not crop or masks), seeing a preview before a bulk change, and being able to undo it.
Also: save own settings as a preset, and "samakan warna satu majlis": one reference photo, the app evens out
brightness, white balance and skin tone of the others, all reviewable.

## Approaches
- (chosen) One "Sync" dialog in the editor with setting groups as checkboxes. Same dialog: copy to targets,
  match colour to this photo, or save the ticked groups as a preset. One bulk-apply step with preview + Undo,
  also used by the library's Apply buttons.
- Lightroom-style copy/paste buttons in the library: more clicks, no preview. Rejected.
- Separate screens for presets / sync / match: three UIs for one idea. Rejected.

## Design
- Groups (pure `core/sync.js`): Cahaya (exposure..blacks), White balance (temp, tint), Warna (vibrance,
  saturation), Detail (sharpen, noise), Preset warna (presetId, amount, legacy adjustments), Retouch kulit,
  Crop & luruskan (frame, rotate; never an AI expansion), Layer (logo/teks; never the base mask).
  Default ticked: Cahaya, White balance, Warna, Detail, Preset warna. AI Fill is never copied.
- Targets: gambar dipilih (tab Gambar), babak yang sama (Babak grouping, gap > 20 min), semua gambar.
- Preview: up to 6 target photos, before/after, rendered from thumbnails before anything is saved.
- Undo: after any bulk apply a toast with **Undo** restores every changed photo's previous recipe.
- Preset sendiri: name + ticked groups saved as preset kind `user` ("Preset saya"); shows in the library list and
  the editor Warna tab; applying merges only its groups. Retouch to photos without detected faces: faces are
  detected on the thumbnail first.
- Samakan warna: per target, render with the reference's settings, measure (median luminance; mid-tone colour,
  or skin colour when both photos have faces), solve exposure / temp / tint so it matches the reference,
  refine twice. Result goes into the target's Develop sliders (visible, editable). Pure maths in `core/match.js`.

## Non-goals
Lens profiles, client gallery, AI-based colour matching, matching hue per colour band.

## Left to the builder
Dialog layout, preview size, exact stats (trimmed means), clamp ranges.
