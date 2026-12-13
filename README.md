# FotoLab

Editor gambar peribadi untuk kerja harian photographer:

- **Preset warna**: import preset Lightroom (`.xmp`) atau LUT (`.cube`), kemudian **Apply semua** pada ratusan gambar sekali gus.
- **Retouch kulit**: slider *Smooth* dan *Detail*. Muka dikesan secara automatik, dan mata, kening serta bibir tak disentuh.
- **Generative fill**: conteng kawasan, tulis prompt, pilih **Nano Banana** atau **Flux**. Bahagian gambar yang tak diconteng kekal sama.
- **Export** resolusi penuh (JPEG) ke folder pilihan awak.

## Guna (Windows)

1. Double-click `FotoLab-0.1.0-portable.exe`. Tak perlu install.
   - Kali pertama, Windows mungkin keluarkan amaran "Windows protected your PC". Tekan **More info**, lepas tu **Run anyway**. Amaran ni keluar sebab app tak ada tandatangan digital berbayar.
2. Tekan **⚙** (kanan atas), kemudian isi API key:
   - **Nano Banana**: key Google Gemini dari https://aistudio.google.com/apikey
   - **Flux**: key fal.ai dari https://fal.ai/dashboard/keys
   - Cukup satu key pun boleh. Model yang tak ada key tak boleh dipilih.
   - Key disimpan dalam komputer awak sahaja.
3. Tekan **Buka folder** (atau drag folder ke dalam app).

### Aliran kerja

| Nak buat | Cara |
|---|---|
| Import preset | **Import preset** dan pilih fail `.xmp` / `.cube` (boleh drag terus ke app) |
| Apply pada semua | Pilih preset, set **Kekuatan**, tekan **Apply semua** |
| Apply pada sesetengah | Klik gambar (Ctrl/Shift untuk pilih banyak), tekan **Apply pilihan** |
| Edit satu gambar | Klik dua kali pada gambar |
| Retouch kulit | Dalam editor, gerakkan slider *Smooth* (dan *Detail* untuk kekalkan tekstur kulit) |
| Generative fill | Dalam editor, conteng, tulis prompt, **Generate**, lepas tu **Terima** / **Cuba lagi** / **Batal** |
| Banding sebelum/selepas | Tahan butang **Sebelum / Selepas** atau kekunci `\` |
| Export | **Export** (semua, atau yang dipilih sahaja), kemudian pilih folder |

Semua edit tak memusnahkan fail asal. Fail asal tak pernah diubah. Export menghasilkan `namafail_fotolab.jpg`.

## Had versi ni (fasa 1)

- **RAW (CR3, NEF, ARW) tak boleh dibuka.** Export dari kamera atau Lightroom jadi JPEG dulu.
- **Sebahagian setting `.xmp` tak boleh ditiru**: Clarity, Texture, Dehaze, Sharpening, Vignette, Grain dan masking. App akan senaraikan setting yang dilangkau masa import. Warna, tone, HSL, curve dan color grading semua disokong.
- Data EXIF (tarikh, kamera) tak disalin ke fail export. Orientasi gambar tetap betul.
- Smart album / susun layout automatik belum ada (fasa 2).

## Untuk developer

```bash
npm install
npm start          # http://localhost:5173 (dalam browser)
npm run app        # versi desktop (Electron)
npm test           # unit test
npm run e2e        # ujian dalam Chromium
npm run dist       # bina dist/FotoLab-<versi>-portable.exe
```

- Nama model AI dalam `config.js`. Kalau ada versi baru (contoh Flux baru), tukar satu baris di situ.
- Dalam mod browser, key boleh diletak dalam `.env` (salin dari `.env.example`) atau melalui ⚙.
