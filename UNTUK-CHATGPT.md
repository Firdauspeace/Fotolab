# FotoLab: brief untuk semakan

Saya photographer wedding/event. Saya bina app sendiri bernama **FotoLab** untuk kerja harian (bukan untuk dijual). Kod dalam fail zip yang dilampirkan ditulis oleh Claude (Anthropic). Saya nak pendapat kedua: tolong semak kod dan cadangkan penambahbaikan.

## Apa app ni

App web yang jalan dalam komputer sendiri (server Node.js kecil + browser), juga dibungkus jadi `.exe` Windows guna Electron. Tiada framework, tiada build step: JavaScript ES modules biasa.

Fungsi yang dah ada:
1. **Gambar**: import JPEG/PNG/RAW (RAW guna LibRaw WebAssembly), preset warna dari Lightroom `.xmp` atau LUT `.cube`, apply ke ratusan gambar, export resolusi penuh.
2. **Editor**: retouch kulit auto (MediaPipe face landmarker), crop/luaskan/luruskan (Komposisi), generative fill (Gemini "Nano Banana" atau Flux Fill di fal.ai), layer macam Photoshop (gambar, PNG, teks, blend, mask, buang latar orang secara lokal), undo/redo.
3. **Pilih** (culling): tanda gambar kabur, mata tutup, burst berulang.
4. **Album**: susun auto ikut masa dan babak; gaya Kemas, Collage dan Template; Design Creator dengan layer, template dari sketch atas kertas, template dari contoh design (Gemini vision), latar AI, AI Fill pada spread; cover; 50 font; export JPEG 300 DPI dengan bleed 3 mm.

## Susunan kod

- `server.js`, `server/`: server HTTP. API `/api/fill`, `/api/generate`, `/api/layout`, `/api/settings`, `/api/config`. Panggilan ke Gemini dan fal.ai dalam `server/providers/`.
- `config.js`: nama model AI.
- `electron/main.cjs`: app desktop.
- `public/js/core/`: logik tulen (tiada DOM), diuji dengan `node --test`.
  - `core/album/`: `collage.js` (enjin collage), `sketch.js` (baca sketch), `design.js` (spread bebas), `layout.js`, `select.js`, `crop.js`, `geometry.js`.
  - `render.js`, `lut.js`, `xmp.js`, `develop.js`, `retouch.js`, `cull.js`, `layers.js`, `history.js`.
- `public/js/*.js`: UI. Fail besar: `editor.js`, `album.js`, `album-design.js`, `library.js`.
- `test/`: unit test; `test/e2e/`: ujian Playwright.

Cara jalan: `npm install`, `npm start`, buka `http://localhost:5173`. Ujian: `npm test` dan `npm run e2e`.

## Had yang saya tahu

- Fungsi AI (fill, jana latar, baca contoh) belum diuji dengan API key sebenar, cuma dengan jawapan tiruan.
- Hasil AI sekitar 1000–1500 px, jadi lembut bila dicetak besar.
- Kesan mata tutup belum diuji dengan gambar sebenar.
- RAW CR3 belum diuji dengan fail sebenar.

## Apa saya minta

Tolong baca kod dalam zip (bukan teka dari brief ni), kemudian beri:

1. **Bug sebenar**: perkara yang akan rosak atau beri hasil salah. Untuk setiap satu: nama fail dan fungsi, apa yang berlaku, bila ia berlaku.
2. **Risiko untuk kerja photographer**: contohnya warna lari bila print, gambar hilang, export salah saiz, app perlahan dengan 1000+ gambar.
3. **Fungsi yang patut ditambah**, disusun ikut kepentingan untuk photographer wedding. Maksimum 5, dengan sebab.

Format jawapan: senarai bernombor, ringkas, setiap perkara sebut fail berkaitan. Tandakan mana yang awak **dah sahkan dalam kod** dan mana yang **sangkaan**. Jangan tulis semula seluruh fail.
