# FotoLab phase 5: Album lengkap (cover, teks, crop dalam slot, luruskan)

## Intent
The album is what the owner hands to clients. Approved ("ok je 1 halaman"): a **cover the size of one page** (front only),
**text** on any page or the cover, **manual crop inside an album slot**, and **straighten** in the editor.

## Decisions
- Cover: first item in the spread strip ("Cover"), one photo full-bleed + texts. Size = one page + 3 mm bleed on every side
  (10×15 → 4571×3071 px at 300 DPI). Auto photo = highest-scored photo with a face (else highest score). "Tukar gambar" opens a picker of album photos.
  Exported first as `album_cover.jpg`.
- Text: "+ Teks" on a page / the cover adds a text box (default "Tajuk"); drag to move; side panel edits text (multi-line),
  font (Elegan = Playfair Display, Moden = Montserrat, Tangan = Great Vibes; bundled, OFL), colour (Putih/Hitam), size, delete.
  Stored as `{text, x, y (centre, 0..1 of the page trim box), font, color, size (fraction of page height)}`. Drawn in preview and export.
- Crop inside slot: double-click a photo in the spread → drag pans, wheel zooms (1–4×), "Crop auto" resets. Stored per page by photo id:
  `page.crops[id] = {cx, cy, z}` (centre in image units, zoom over the largest crop), so it follows the photo when swapped.
- Straighten: Komposisi tab slider "Luruskan" −10°..+10°, `recipe.rotate`. Applied after AI fill and retouch, before the frame;
  the photo is scaled so no empty corners show. The AI Fill tab shows the un-rotated photo (fills stay in original coordinates).

## Non-goals
Wrap covers (back + spine), cover materials, text effects beyond colour, per-text rotation, layers.

## Approaches
1. Extend the existing album model and renderer (picked): cover and texts are data in the saved album; one renderer for preview and export.
2. Separate cover editor screen: more UI, same result.
3. Text as images baked at add-time: no edits later, blurry at print size.
