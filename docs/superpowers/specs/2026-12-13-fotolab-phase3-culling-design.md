# FotoLab phase 3: Culling (tab "Pilih")

## Intent
After an event the owner has hundreds or thousands of photos. Choosing which to keep is the slowest step.
FotoLab flags the likely rejects (blurry, eyes closed, repeated) so the owner only confirms, fast, by keyboard.
Owner approved ("ok boleh") the proposal: tab "Pilih", Analisa, labels, P/X review, rejected photos stay out of Album and Export.

## Goals
- Tab **Pilih** next to Gambar and Album.
- **Analisa** labels every photo: **Kabur**, **Mata tutup**, **Berulang**, or none (looks fine).
- Review one photo at a time, big: `P` simpan, `X` buang, `U` belum pasti, ← → next/previous. Filter chips by label/decision.
- **Terima cadangan**: every undecided photo becomes simpan (no label) or buang (has a label).
- Decisions persist. Rejected photos: not in Album (source "Semua"), not in Export when exporting "all". Shown dimmed with a red "Dibuang" badge in Gambar.

## Non-goals
Star ratings, colour labels, face recognition (who is in the photo), expression scoring beyond eyes closed, deleting files.

## Anti-goals
Never delete or move the owner's files. Never auto-reject without the owner seeing it: labels are suggestions until P/X or Terima cadangan.

## Approaches
1. **Local analysis in the browser (picked).** Sharpness (variance of Laplacian, on the face if there is one), eyes-closed from MediaPipe face blendshapes (eyeBlinkLeft/Right), repeats from the existing burst grouping. Free, offline, fast enough (~0.1 s/photo).
2. AI vision API (Gemini) per photo: better "is this a good photo" judgement, but costs money per photo, needs internet, slow for 2000 photos.
3. Only burst grouping (no blur/eyes): too little help.

## Rules (builder's calls)
- Analyse each photo at 1024 px long side decoded from the original (480 px thumbs are too small for focus and eyes).
- Kabur: sharpness < 35% of the median sharpness of the analysed set (relative, because absolute values depend on camera and scene). With faces, sharpness is measured on the largest face box (subject focus), compared against the median of face-sharpness values.
- Mata tutup: any face covering ≥ 1% of the image with both eyeBlink scores > 0.5.
- Berulang: in a burst (≤ 3 s apart by camera time, similar picture), every frame except the sharpest. Photos without camera time are never Berulang.
- Results stored on the photo record (`cull: {sharp, faceSharp, blink, dupOf, v}`) and decision `pick: 'keep'|'reject'|undefined`. Re-running Analisa keeps decisions.
- Face blendshapes are only requested by the culling detector; the editor's retouch detection is unchanged.
