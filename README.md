# FotoLab

Editor gambar peribadi untuk kerja harian photographer:

- **Preset warna**: import preset Lightroom (`.xmp`) atau LUT (`.cube`), kemudian **Apply ke semua** pada ratusan gambar sekali gus.
- **Retouch kulit**: slider *Licin* dan *Tekstur kulit*. Muka dikesan secara automatik, dan mata, kening serta bibir tak disentuh.
- **Komposisi**: crop semula ikut nisbah (muka diletak cantik secara auto), atau luaskan gambar guna AI.
- **Layer**: gabung gambar dan PNG, teks 50 font, blend mode, mask berus, buang latar auto, logo ke semua gambar.
- **Generative fill**: conteng kawasan, tulis prompt, pilih **Nano Banana** atau **Flux**. Bahagian gambar yang tak diconteng kekal sama.
- **Pilih (culling)**: app tanda gambar kabur, mata tutup dan berulang. Awak semak laju guna papan kekunci.
- **Smart album**: susun gambar jadi spread album secara automatik, siap untuk dicetak.
- **Export** resolusi penuh (JPEG) ke folder pilihan awak.

## Mula guna (dalam browser)

1. Pasang **Node.js** (versi LTS) dari https://nodejs.org. Sekali sahaja.
2. Extract `FotoLab.zip` ke mana-mana folder (contoh `Documents\FotoLab`).
3. Double-click **`Mula FotoLab.bat`** (Windows) atau **`Mula FotoLab.command`** (Mac). App terbuka sendiri dalam browser di **http://localhost:5173**. Jangan tutup tetingkap hitam tu selagi guna app.
4. Tekan **⚙** (kanan atas), kemudian isi API key:
   - **Nano Banana**: key Google Gemini dari https://aistudio.google.com/apikey
   - **Flux**: key fal.ai dari https://fal.ai/dashboard/keys
   - Cukup satu key pun boleh. Model yang tak ada key tak boleh dipilih.
   - Key disimpan dalam komputer awak sahaja (fail `settings.json`).
5. Tekan **Import gambar**, atau seret folder ke dalam app.

Guna Chrome atau Edge: kedua-duanya boleh simpan export terus ke folder yang awak pilih.

### Tab Gambar

| Nak buat | Cara |
|---|---|
| Import preset | **+ Import preset** dan pilih fail `.xmp` / `.cube` (boleh seret terus ke app) |
| Apply pada semua | Klik kad preset, set **Kekuatan**, tekan **Apply ke semua**. Pratonton keluar dulu (sekarang / selepas), kemudian tekan **Apply**. Lepas tu ada butang **Undo** |
| Sync setting ke gambar lain | Dalam editor, tekan **Sync…**. Tanda apa yang disalin: Cahaya, White balance, Warna, Detail, Preset warna, Retouch kulit, Crop & luruskan, Layer. Pilih ke mana: gambar dipilih, babak yang sama, atau semua. **Pratonton**, kemudian **Sync**. Ada **Undo** |
| Samakan warna satu majlis | Buka gambar rujukan, **Sync…** → **Samakan warna**. Setiap gambar lain dilaras Exposure, Temp dan Tint supaya kecerahan, white balance dan warna kulit sama dengan rujukan. Hasilnya nampak dalam slider Develop gambar tu, boleh diubah lagi |
| Preset sendiri | Dalam **Sync…**, tanda apa yang nak disimpan, tekan **Simpan jadi preset…**. Preset tu keluar sebagai *Preset saya* dalam senarai preset (tab Gambar) dan tab Warna editor |
| Apply pada sesetengah | Klik gambar (Ctrl/Shift untuk pilih banyak), tekan **Apply ke N dipilih** |
| Import RAW | Terus import fail **NEF, CR3, CR2, ARW, RAF, DNG, ORF, RW2, PEF** dan lain-lain (enjin LibRaw). Kira-kira 2–3 saat setiap gambar. Kalau ada RAW dan JPEG kamera dengan nama sama, hanya RAW diambil. Butang **Pause** / **Batal** pada bar kemajuan |
| Edit RAW sebenar | Dalam app desktop, app ingat lokasi fail RAW asal. Editor dan export baca semula data RAW 16-bit dari cakera. Kalau fail tu dialih atau drive dicabut, app guna salinan yang dibuat masa import, dan beritahu dalam tab Develop |
| Susun atur editor | Macam Lightroom Develop. **Kiri:** Navigator (pratonton kecil, zoom Muat / 100% / 200% / 300%, klik untuk alih pandangan), **Preset** ikut folder (butang **+ Preset** simpan setting gambar ni ke folder pilihan, **+ Folder** buat folder sendiri, **Import** .xmp / .cube), **Snapshot** (+ untuk simpan keadaan sekarang, klik untuk kembali), **Sejarah** (setiap langkah bernama, klik untuk kembali ke langkah tu), **Salin… / Tampal** (pilih kumpulan setting). **Tengah:** gambar, zoom (butang, kekunci, atau scroll tetikus atas gambar), bintang; filmstrip penuh di bawah. **Kanan:** histogram (bucu menyala bila bayang terpotong atau cerah terbakar) dan maklumat kamera, butang alat, panel, dan **Sebelumnya** (salin setting dari gambar yang diedit sebelum ni) / **Set semula** (buang semua edit, boleh Undo) |
| Album: storyboard | Tab **Album**, macam Smart Albums: spread di atas; **storyboard** di tengah (semua gambar album ikut turutan, satu kotak setiap spread: seret untuk alih, **✂** antara dua gambar untuk pecah spread, **⟷** untuk gabung dengan spread seterusnya, ruang kosong antara kotak = spread baru); **pelayar gambar** di bawah (Semua / Belum guna / Dah guna, nombor spread pada gambar yang dah guna, seret ke storyboard atau spread, klik dua kali masuk spread ni, seret balik ke pelayar untuk keluarkan). Garis antara storyboard dan pelayar boleh diseret untuk besarkan ruang gambar. **↑ ↓** pilih antara ~100 susun atur auto untuk gambar spread ni (pecah halaman, baris, lajur, satu gambar besar, rapat / lapang / penuh), **← →** tukar spread. **+** / **✕** pada kotak storyboard: tambah spread kosong / buang spread. Klik gambar dalam spread, kemudian **Edit gambar (Crop, Develop…)** untuk buka dalam Editor; **Siap** kembali ke album. Grid spread di panel kanan. Gambar yang dah tiada dalam katalog ditanda, dengan butang **Buang dari album** |
| Menu Fail & simpan katalog | Klik nama katalog di bar atas: **Katalog baru…**, **Buka katalog…** (`Ctrl+O`), senarai katalog untuk tukar, **Simpan katalog** (`Ctrl+S`), **Simpan katalog sebagai…** (`Ctrl+Shift+S`), **Import gambar…** (`Ctrl+Shift+I`), **Export…** (`Ctrl+Shift+E`), **Urus katalog…**. Edit sentiasa disimpan automatik dalam app; `Ctrl+S` tulis katalog ke fail .fotolab di komputer (tanya tempat sekali sahaja, lepas tu fail yang sama). Titik merah pada nama katalog = ada perubahan yang belum ditulis ke fail tu |
| Folder gambar | Bar **Folder** di atas grid: **Semua gambar**, folder awak, **+ Folder** (gambar yang dipilih masuk terus). Klik folder untuk buka; import masa folder dibuka masuk ke folder tu; import satu folder dari komputer buat folder FotoLab dengan nama yang sama. Pindah gambar dengan **Pindah ke folder…** atau seret gambar ke folder. ✎ tukar nama, ✕ buang folder (gambar tak dipadam). Editor (filmstrip, ← →) dan Export ikut folder yang dibuka |
| Export macam Lightroom | **Fail:** JPEG, PNG atau TIFF; sRGB atau Adobe RGB (1998). **Saiz:** resolusi penuh, sisi panjang, sisi pendek, megapiksel atau saiz cetak; DPI; **Jangan besarkan**. **Tajamkan untuk output:** skrin, kertas matte atau glossy (rendah / standard / tinggi). **Metadata:** semua, hak cipta sahaja, atau tiada, dengan nama jurugambar dan hak cipta; lokasi GPS tak pernah disalin. **Preset export sendiri:** + Simpan sebagai preset export, ✕ untuk buang |
| Proxy | Masa import, app simpan salinan ringan (proxy) untuk edit, grid dan album: 60% saiz asal (tukar dalam **Tetapan → Katalog**: 40%, 60%, 80% atau 100%). Export dan album sentiasa guna gambar asal penuh, dengan saiz dan DPI pilihan awak |
| Bahasa | **Tetapan**, di atas: **Bahasa / Language**, pilih Bahasa Melayu atau English. App buka semula dalam bahasa tu. Setiap teks baru dalam app mesti ada English (ujian `test/i18n.test.js` gagal kalau tertinggal; senarai dalam `public/js/i18n-en.js`) |
| Develop | Editor, tab **Develop**, ikut susunan Lightroom: **Asas** (Rawatan Warna / Hitam putih; WB: penitis ⌖, Seperti diambil / Auto / Custom, Temp, Tint; Tone dengan butang **Auto**: Exposure, Contrast, Highlights, Shadows, Whites, Blacks; Presence: Texture, Clarity, Dehaze, Vibrance, Saturation), **Pencampur warna (HSL)** (8 warna), **Color grading**, **Detail** (Sharpening, Noise, Noise warna), **Pembetulan lensa** (herotan, bucu gelap, chromatic aberration, fringe), **Transform** (perspektif), **Kesan** (Vignette, Grain), **Lens blur**. Klik dua kali slider untuk kembali ke 0 |
| Buang objek | Editor, tab **Buang** (kekunci `Q`): sapu atas habuk, tompok, wayar atau objek kecil. App bina semula kawasan tu dari tekstur sekeliling (macam content-aware fill), bukan salin dari satu tempat. **Cari habuk & tompok auto** buang tompok kecil pada dinding, langit dan latar sekaligus (muka tak disentuh). Saiz berus dengan `[` `]`. Tanpa AI dan tanpa internet |
| Luruskan auto | Tab **Crop**: **Luruskan auto** cari garisan lurus (dinding, pintu, ufuk) dan luruskan gambar. Laras lagi dengan slider **Luruskan**, atau tekan **0°** |
| Bulatan berus | Semua berus (Buang, Mask, AI Fill, Layer) tunjuk bulatan saiz berus bawah tetikus, dan bila slider saiz diubah. `[` `]` untuk kecil / besar |
| Kekunci pintas editor | Senarai di bawah gambar. `←` `→` tukar gambar, `Z` zoom 100% / muat, `Ctrl +` / `Ctrl −` zoom, `Ctrl 0` muat, `\` sebelum, `Y` sebelah, `D` Develop, `W` Warna, `K` Kulit, `R` Crop, `Q` Buang, `M` Mask, `[` `]` saiz berus, `P` / `X` / `U` simpan / buang / kosong, `1`–`5` bintang, `G` atau `Esc` balik ke grid, `Ctrl Z` undo |
| Mask (edit terpilih) | Editor, tab **Mask**: **+ Mask baru** dengan jenis **Subjek**, **Objek (klik)** (app tunjuk kotak orang dan objek yang dikesan; klik satu untuk pilih bentuknya, atau klik di luar kotak untuk pilih kawasan warna yang sama), **Sapu objek** (sapu kasar atas benda; app cari bentuk penuhnya), **Kotak objek** (seret kotak keliling objek sendiri), **Langit**, **Latar**, **Orang** (Semua orang atau seorang sahaja; seluruh orang, kulit muka, kulit badan, rambut, pakaian, mata, kening, bibir), **Berus**, **Linear**, **Radial**, **Julat warna** (klik warna atas gambar), **Julat kecerahan**. Kemaskan mana-mana mask dengan **Berus + Tambah / − Tolak** (saiz dengan `[` `]`, bulatan berus ikut tetikus). Gabungkan bahagian dengan **+ Tambah**, **− Tolak** atau **∩ Silang**, **Terbalikkan** jika perlu, kemudian laras Exposure, Contrast, Highlights, Shadows, Whites, Blacks, Temp, Tint, Saturation dan Clarity dalam mask tu sahaja |
| RAW tak boleh dibuka | App sebut nama fail dan model kamera. Tukar fail tu ke DNG guna Adobe DNG Converter (percuma), kemudian import DNG |
| Maklumat kamera | Pilih satu gambar: panel kanan tunjuk kamera, lensa, ISO, shutter, aperture, focal length, masa diambil dan folder |
| Susun gambar | Menu **Susun** di atas grid: Ikut import, Masa diambil (ikut hari), Folder, Kamera, Babak (jarak lebih 20 minit = babak baru). Klik tajuk kumpulan untuk pilih semua dalam kumpulan tu |
| Edit satu gambar | Klik dua kali pada gambar |
| Retouch kulit | Dalam editor, tab **Kulit**: *Licin*, *Tekstur kulit* (kekalkan liang kulit), *Kurangkan kilat* (muka berminyak / kena flash) dan *Jerawat & bintik* (sementara: hanya pada gambar, bukan kekal) |
| Retouch seorang sahaja (gambar berkumpulan) | Tab **Kulit**: setiap muka bernombor atas gambar. Klik muka (atau butang **Muka 2**) dan laras slider untuk orang tu sahaja. Buang tanda **Retouch muka ni** untuk biar muka tu asli. **Saiz kawasan muka** besarkan atau kecilkan bulatan retouch. **Ikut tetapan semua muka** untuk kembali |
| Crop semula | Dalam editor, tab **Komposisi**: pilih nisbah (1:1, 4:5, 2:3, 3:2, 16:9), mod **Crop**. Seret kotak untuk alih, slider **Saiz** untuk zoom, **Crop auto** untuk mula semula |
| Luruskan gambar senget | Tab **Komposisi**, slider **Luruskan** (−10° hingga +10°). Gambar dibesarkan sikit supaya tiada bucu kosong |
| Putar 90° dan flip | Tab **Crop / Komposisi**: **⟲ Putar kiri** / **Putar kanan ⟳**, **⇋ Flip mendatar** / **⇵ Flip menegak**. Crop, AI Fill, tompok, mask dan muka diset semula (boleh Undo) |
| Lens correction | Tab **Develop**, kumpulan **Lensa**: *Herotan (lengkung)* (+ untuk betulkan garisan melengkung keluar dari lensa lebar, − untuk melengkung ke dalam) dan *Bucu gelap* (+ cerahkan bucu yang gelap, − gelapkan bucu untuk kesan vignette). Laras sendiri: app tiada profil lensa. Boleh disalin ke gambar lain guna **Sync…** (kumpulan Lensa) |
| Luaskan guna AI | Tab **Komposisi**, mod **Luaskan guna AI**: pilih nisbah, seret gambar dalam kanvas, prompt tak wajib, **Generate**, lepas tu **Terima** / **Cuba lagi** / **Batal** |
| Generative fill | Dalam editor, tab **AI Fill**: conteng (atau **Muka** / **Orang** / **Objek** untuk pilih automatik: orang ikut bentuk badan setiap seorang, muka sampai garis rambut, tepi dilembutkan), tulis prompt, pilih AI, **Generate**, lepas tu **Terima** / **Cuba lagi** / **Batal** |
| Layer (gabung gambar, PNG, teks) | Tab **Layer**: **+ Gambar / PNG** atau **+ Teks** (50 font). Setiap layer ada opacity, blend (Multiply, Screen, Overlay, Soft light), saiz, putar, dan butang ● untuk sorok. Klik layer atas gambar untuk pilih, seret untuk alih, scroll untuk besar / kecil |
| Tukar latar | Butang **Latar**, atau tab **Layer** pada *Gambar asal*: **Buang latar** dengan **Subjek auto** (orang, dan objek seperti kek, bunga dalam pasu, kereta, produk) atau **Orang sahaja**. Atau pilih **Klik subjek** dan klik benda yang nak dikekalkan; klik lagi untuk tambah. Kemas tepi dengan **Berus sorok** / **Berus tunjuk**. Untuk latar baru: tambah gambar latar, **Penuhkan kanvas**, **↓ Turun** sampai di bawah *Gambar asal* |
| Logo / watermark ke semua gambar | Tab **Layer**: tambah logo PNG, letak di tempat yang awak nak, tekan **Guna di semua gambar** (atau yang dipilih sahaja). Tekan sekali lagi lepas ubah: salinan lama diganti |
| Undo / Redo | Butang **↶ Undo** / **↷ Redo** di atas editor, atau `Ctrl+Z` / `Ctrl+Y` (`Ctrl+Shift+Z`). Sampai 100 langkah, selagi editor gambar tu terbuka |
| Banding sebelum/selepas | Butang **Sebelum / Selepas** di atas, atau kekunci `\`. **Sebelah** (kekunci `Y`): gambar asal di kiri, hasil edit di kanan, terus berubah bila awak edit, dalam semua tab (Develop, Warna, Kulit, Buang, Mask, Crop, AI Fill, Layer) |
| Sync semua | Editor, butang **Sync semua**: warna gambar ni (preset, Develop, lensa) disalin ke semua gambar lain, dengan pratonton dan Undo |
| Cari gambar | Kotak **Cari** di atas grid: nama fail (contoh `IMG_12`) atau tarikh diambil (contoh `12 Dis`, `2026-12-12`, `Sabtu`) |
| Besar / kecil gambar di grid | Butang **− / +** atau slider di atas grid, atau **Ctrl + scroll** |
| Padam gambar | Pilih gambar, tekan **Padam** di atas grid (atau Delete). Fail asal tak disentuh |
| Set semula edit | **Set semula edit**: semua edit dibuang (yang dipilih, atau semua yang ditunjuk). Pratonton dulu, ada Undo |
| Folder preset | Preset tersusun dalam folder: **FotoLab** (sedia ada), **Diimport**, **Preset saya**, dan folder sendiri (**+ Folder**). Pindah preset dengan menu folder pada kad atau seret ke folder. Buka folder sebelum import untuk import terus ke dalamnya |
| Tengok gambar dah edit / belum | Butang **Semua / Dah edit / Belum edit** di atas grid. Gambar yang dah diedit ada titik biru di bucu |
| Sebelum / Selepas di grid | Butang **Sebelum / Selepas** di atas grid, atau tahan kekunci `\` |
| Lihat besar | Butang mata pada gambar, atau pilih gambar dan tekan **Space**. ← → untuk gambar lain, scroll / **− +** untuk zoom (seret untuk alih, klik dua kali untuk 100%), **Sebelum / Selepas**, **Edit**, Esc untuk tutup |
| Export | Butang **Eksport**: pilih gambar (dipilih / dah edit / semua kecuali Dibuang), **Guna untuk** (Client resolusi penuh, WhatsApp, Facebook, Instagram, Cetak album, Custom), saiz (penuh / sisi panjang px / ikut inci cetak), **DPI**, kualiti, nama fail (nama asal + akhiran, atau turutan dengan nombor), maklumat kamera (EXIF), watermark logo PNG, dan **folder** tempat simpan. Setting diingat |
| Semakan sebelum export | Lepas tekan **Semak & export**, app tanda gambar yang terlalu gelap, highlight terbakar (sebab edit), crop potong muka, belum diedit, atau terlalu kecil untuk saiz cetak. Pilih **Export semua** atau **Langkau yang bertanda**, atau klik gambar untuk buka dalam editor |
| Sambung export yang terhenti | Export semula ke folder yang sama dengan **Langkau fail yang dah ada** ditanda |

Semua edit tak memusnahkan fail asal. Fail asal tak pernah diubah. Export menghasilkan `namafail_fotolab.jpg`.

### Tab Pilih

1. Tekan **Analisa**. App periksa setiap gambar (dalam komputer awak, tanpa internet) dan beri tanda:
   - **Kabur**: jauh kurang tajam berbanding gambar lain dalam set ni. Kalau ada muka, ketajaman muka yang dikira.
   - **Mata tutup**: ada muka yang cukup besar dengan kedua-dua mata tertutup.
   - **Berulang**: gambar burst (hampir sama, dalam 3 saat). Yang paling tajam tak ditanda.
2. Semak satu-satu: **P** simpan, **X** buang, **U** belum pasti, **← →** gambar lain. Klik penapis di kiri (contoh *Kabur*) untuk semak satu jenis sahaja.
3. Atau tekan **Terima cadangan**: semua yang belum diputuskan jadi *Dibuang* kalau ada tanda, dan *Disimpan* kalau tiada.
4. **AI pilih terbaik**: satu setiap burst, tiada yang kabur atau mata tutup, kemudian yang paling tajam dengan muka jelas (pilih: semua yang elok, 70%, 50% atau 30%). Yang terpilih jadi *Disimpan* dan ada dalam penapis **Terbaik (AI)**, yang lain *Dibuang*. Bintang 4+ dan yang dilindungi sentiasa disimpan. Ada Undo.
5. **Bintang**: kekunci **1–5** (**0** buang bintang), atau klik bintang di atas. Penapis *Ada bintang*.
6. **Lindungi**: kekunci **L** atau butang 🔒. Gambar dilindungi tak boleh ditanda Buang, tak kena *Terima cadangan*, dan tak dibuang dengan Delete di tab Gambar. Penapis *Dilindungi*.
7. **Banding**: kekunci **C** atau butang **Banding**. Gambar burst (atau gambar sebelah) ditunjuk sebelah-menyebelah, yang paling tajam ditanda. Klik satu, kemudian P / X / bintang kena pada gambar tu. Esc untuk keluar.

Gambar *Dibuang* tak dipadam. Ia cuma tak masuk **Export** (bila export semua) dan tak masuk **Album** (pilihan *Semua*). Dalam tab Gambar ia nampak pudar. Kalau awak pilih gambar tu sendiri lepas tu tekan Export, ia tetap di-export. Gambar baru yang diimport selepas tu ditanda *Belum dianalisa*. Tekan Analisa sekali lagi dan keputusan lama tak berubah.

### Tab Album

1. Pilih **Semua** gambar, atau **Dipilih** (pilih dulu di tab Gambar).
2. Pilih **Saiz album** ikut saiz satu halaman (landscape): **10×15**, **10×18**, **8×12**, 12×18 atau 12×15 inci. Spread terbuka ialah dua halaman, contohnya 10×15 jadi spread 10×30.
3. Tekan **Susun auto**. App akan:
   - susun gambar ikut **masa diambil** (dari data kamera);
   - pecahkan kepada **babak** bila ada jarak lebih 20 minit (contoh akad, sanding, makan);
   - buka setiap babak dengan **satu gambar besar** penuh satu muka (pilih yang paling tajam, utamakan yang ada muka);
   - simpan hanya gambar **paling tajam** dari setiap burst (gambar hampir sama dalam 3 saat);
   - letak 1–4 gambar sehalaman, dengan layout ikut bentuk gambar (portrait / landscape);
   - crop setiap gambar supaya **muka tak terpotong**.
4. Ubah sendiri kalau perlu:
   - **Seret** satu gambar ke gambar lain untuk tukar tempat.
   - Halakan tetikus ke halaman, tekan **Tukar layout** untuk cuba susunan lain.
   - Klik spread di bawah untuk lompat, atau kekunci ← →.
   - **Klik dua kali** gambar dalam spread untuk alih crop sendiri: seret untuk alih, scroll untuk zoom (1–4×). **Crop auto** untuk kembali, **Siap** atau Esc untuk keluar.
   - **+ Teks** pada halaman: taip tulisan, pilih satu dari **50 font** (tapis ikut **Tangan** untuk wedding, **Elegan** atau **Moden**), warna putih atau hitam, dan saiz. Seret teks untuk alih. **Buang teks** untuk padam.
   - **Susun semula** untuk mula dari awal (perubahan tangan akan hilang).
5. **Cover** ialah item pertama dalam senarai di bawah. App pilih gambar terbaik yang ada muka. Tekan **Tukar gambar** untuk pilih lain, dan **+ Teks** untuk tajuk (contoh nama pengantin dan tarikh).
6. Tekan **Export album**: `album_cover.jpg` (satu halaman) dan satu fail JPEG setiap spread (`album_spread_01.jpg`, `02`, …), 300 DPI, dengan **bleed 3 mm** di setiap tepi. Untuk album 10×15: cover 4571×3071 px, spread 9071×3071 px.

#### Gaya album dan Design Creator

Di bawah **Saiz album** ada **Gaya** untuk Susun auto:
- **Kemas**: kotak tersusun macam di atas.
- **Collage**: gambar ikut bentuk sendiri, saiz berbeza, kedudukan bebas, condong sedikit, dengan bingkai putih dan bayang. Enjin cuba ratusan susunan dan pilih yang paling cantik ikut peraturan komposisi: gambar utama di titik 1/3, seimbang kiri-kanan, ada ruang kosong, tiada muka tertutup atau jatuh di lipatan tengah.
- **Template**: guna template awak sendiri dan template sedia ada.

Panel kanan (**Gaya spread**) tukar gaya untuk spread yang sedang dibuka sahaja: Kemas, Collage (**Acak lagi** untuk susunan lain), Template, atau **Bebas** (rupa sama, tapi semua jadi layer).

- **Layer**: macam Photoshop. Klik untuk pilih, seret untuk alih, scroll atau pemegang bucu untuk saiz, pemegang bulat untuk putar. Setiap layer ada opacity, blend, tunjuk/sorok, naik/turun, salin, buang, kunci. Gambar: tukar gambar, segi/oval, bingkai putih, bayang, klik dua kali untuk alih crop. **+ Teks** (50 font), **+ Gambar** (slot baru), **+ PNG** (hiasan), dan warna **Latar**. Undo/Redo dengan ↶ ↷ atau Ctrl+Z / Ctrl+Y.
- **Template**:
  - **Dari sketch**: lukis layout atas kertas (kotak = gambar, kotak nipis panjang = teks, bulat = oval; kotak luar = tepi spread), ambil gambar dengan telefon, pilih fail tu. App cari kotak-kotak, luruskan dan samakan saiz, lepas tu simpan sebagai template dan terus guna pada spread.
  - **Dari contoh (AI)**: gambar contoh design (contoh dari Pinterest). AI Gemini baca kedudukan gambar dan teks. Perlu API key Gemini.
  - **Simpan spread ni jadi template** untuk guna semula.
- **AI**:
  - **Jana latar**: Nano Banana jana latar belakang (kertas, bunga, tekstur) untuk seluruh spread, sebagai layer paling bawah yang dikunci. Tanda **Ikut gaya contoh design** untuk tiru gaya contoh terakhir yang dibaca.
  - **AI Fill kawasan**: tekan **Pilih kawasan**, seret kotak atas spread, tulis prompt, **Generate**. Hasil jadi layer baru (boleh buang atau undo).

#### 100 template, tema dan custom album

- **100 template** dalam 6 gaya: Minimalis, Klasik, Moden, Romantik, Tradisional Melayu, Mewah. Setiap gaya ada beberapa warna (contoh Songket Merah, Hijau Diraja, Hitam Emas, Blush). Tab **Template** di panel kanan: tapis ikut gaya, bilangan gambar dan orientasi; pratonton ikut saiz album. **Import pek template (.json)** untuk tambah template kemudian.
- **Butiran & tema album** (panel kiri): nama pasangan, tarikh majlis dan tajuk. Teks nama / tarikh / tajuk dalam template terisi sendiri dan ikut bila diubah (kecuali teks yang awak taip sendiri).
- **Tema**: pilih gaya + warna, bingkai gambar (tiada, putih nipis / tebal, emas, hitam), jarak gambar (rapat, sederhana, lapang), corak latar (songket, bunga, marmar, titik) dan warna latar. **Guna pada semua spread** untuk tukar semua spread Template / Collage / Bebas sekali gus.
- **Bilangan gambar**: kosong = semua; nombor = yang terbaik sahaja (bintang, tajam, muka jelas), tanpa gambar berulang. Gambar 5 bintang dan yang dilindungi sentiasa masuk. **Bilangan spread**: anggaran bilangan spread (gaya Template dan Collage).
- **Urus spread** (bar atas): ◀ ▶ alih spread, **Salin**, **+ Spread** kosong, 🔒 **kunci** (tak berubah bila Susun semula), **Set semula** susunan spread ni, ✕ buang. Semua boleh **Undo / Redo** (↶ ↷ atau Ctrl+Z / Ctrl+Y).
- **Gambar belum guna** (bawah senarai spread): seret gambar ke spread untuk masukkan atau ganti. Seret gambar dari spread ke situ untuk keluarkan.

#### Cetak

- **Saiz album**: landskap (10×15, 10×18, 8×12, 12×18, 12×15), **tegak** (8×10, 8×12, 10×15) dan **segi empat** (10×10, 12×12, 8×8).
- **Panduan cetak** (butang atas spread): jalur merah = bleed (akan dipotong), garis merah = garis potong, garis biru putus-putus = kawasan selamat (0.25 inci dari tepi), jalur kuning = lipatan tengah. Gambar yang resolusinya rendah dapat label DPI merah (bawah 150 DPI: akan kabur) atau oren (150–199 DPI: mungkin kurang tajam).
- **Export album**: pilih **JPEG setiap spread**, **PDF satu fail**, atau kedua-dua; resolusi 300 / 240 / 200 DPI; bleed 3 mm / 5 mm / tiada; ruang warna **sRGB** (kebanyakan kedai cetak) atau **Adobe RGB** (lab profesional). DPI dan profil warna disimpan dalam fail. PDF ada TrimBox dan BleedBox untuk kedai cetak.
- **Semakan cetak** sebelum export: gambar terlalu kecil untuk saiz cetak, teks di luar kawasan selamat, muka dekat tepi potong atau di lipatan tengah. Klik untuk buka spread tu; awak masih boleh export.

Album disimpan dalam browser, jadi masih ada bila app dibuka semula. Gambar dalam album guna versi yang dah diedit (preset, retouch, AI fill).


## Katalog: di mana gambar dan suntingan disimpan

- **Gambar asal kekal dalam folder asal** di komputer awak. Dalam app desktop, JPEG, PNG dan RAW yang diimport tak disalin: katalog cuma ingat lokasinya, dan editor serta export baca terus dari situ. Fail asal tak pernah diubah atau dipadam.
- **Katalog** menyimpan suntingan, album, preset, bintang dan pratonton kecil (dalam folder data app, lihat Tetapan → Tentang). Kalau drive dicabut, app guna pratonton tu dan beritahu dalam editor.
- **Tetapan → Katalog** (atau klik nama katalog di bar atas):
  - **+ Katalog baru**: contohnya satu katalog untuk setiap majlis atau setiap tahun. Tukar katalog dengan **Buka**.
  - **Folder gambar asal**: senarai folder dengan status. Kalau gambar dialih, **Cari semula…** dan pilih folder baru: app padankan ikut nama fail.
  - **Simpan katalog ke fail (.fotolab)**: untuk simpanan (backup) atau pindah ke komputer lain. **Buka katalog dari fail** untuk buka semula. Gambar asal perlu disalin berasingan.
- Import dalam browser (bukan app desktop) masih simpan salinan gambar dalam katalog, sebab browser tak boleh baca fail terus dari folder.

## Install dan update automatik

1. Muat turun **FotoLab-Setup-x.y.z.exe** dari halaman Releases: https://github.com/Firdauspeace/Fotolab/releases/latest
2. Double-click dan install (sekali sahaja). Kalau keluar amaran biru, tekan **More info**, kemudian **Run anyway**.
3. Lepas tu FotoLab semak versi baru sendiri setiap kali dibuka. Bila siap dimuat turun, logo di atas kiri dapat titik merah: klik logo, kemudian **Mula semula & update**. Gambar, album, preset dan key kekal.

Untuk terbitkan versi baru (developer): naikkan `version` dalam `package.json`, commit dan push ke `main`. GitHub Actions bina installer di Windows dan terbitkan Release `vX.Y.Z` (sekali untuk setiap versi).

## Tetapan, Semak AI dan Tentang

- **Logo di atas kiri** buka **Tentang**: versi, tarikh, lokasi data, model AI, apa baru, kredit.
- **Tetapan** (bawah logo) buka **API key**: isi key setiap penyedia (5 slot).
- **Semak AI**: tekan **Semak semua**. App tanya Google/OpenAI sama ada key sah dan nama model dalam `config.js` wujud untuk key tu. Tiada gambar dijana, jadi tiada caj. Kalau model bertanda ✕, app tunjuk nama model gambar yang ada; tukar nama tu dalam `config.js`.

## Had versi ni

- **Luaskan guna AI**: AI pulangkan gambar sekitar 1000 px, jadi bahagian yang ditambah lebih lembut daripada gambar asal bila dicetak besar. Gambar asal sendiri tak diubah oleh AI. Kalau AI pulangkan nisbah lain, hasilnya diregang supaya muat.
- Tab AI Fill tunjuk gambar penuh tanpa crop. Conteng di situ macam biasa; crop dan luaskan tetap diguna masa export.

- **RAW**: diuji dengan fail sebenar Sony ARW (FX30), Nikon NEF (D3S), Canon CR2 (5D Mark II) dan DNG. **CR3 dan Fujifilm RAF belum diuji dengan fail sebenar** (LibRaw menyokongnya). Warna asas lain sikit daripada Lightroom kerana enjinnya lain, jadi preset `.xmp` mungkin tak 100% sama.
- **RAW asal dari cakera hanya dalam app desktop.** Dalam browser, editor guna salinan yang dibuat masa import. Fail RAW asal tak pernah ditulis atau dipadam.
- **Lens correction** dilaras dengan tangan (tiada pangkalan data profil lensa).
- **Langit** dikesan ikut warna dan kecerahan yang bersambung dengan tepi atas gambar (tiada model AI langit). Langit kelabu mendung atau senja mungkin perlu dikemaskan dengan Berus.
- **Subjek** dan **Lens blur** guna pengesan orang. Untuk subjek bukan orang (kek, kereta), guna Berus atau Radial.
- **Samakan warna** padankan kecerahan, white balance dan warna kulit secara keseluruhan (bukan setiap warna satu-satu). Gambar yang suasananya sangat lain (contoh dalam dewan vs luar) mungkin perlu dilaras sikit lagi.
- **Undo** hanya untuk editor yang sedang terbuka. Tutup editor, sejarah undo gambar tu hilang (edit tetap disimpan).
- **Sebahagian setting `.xmp` tak boleh ditiru**: Clarity, Texture, Dehaze, Sharpening, Vignette, Grain dan masking. App akan senaraikan setting yang dilangkau masa import. Warna, tone, HSL, curve dan color grading semua disokong.
- Export gambar (tab Gambar): sRGB. Export album: sRGB atau Adobe RGB. CMYK tak dibuat oleh app: kedai cetak tukar sendiri ikut mesin mereka.
- Album: cover satu halaman depan sahaja (tiada cover balut dengan tulang buku). Gambar tanpa masa kamera (contoh screenshot) disusun ikut tarikh fail, dan tak dikira sebagai burst.
- Album: 50 font dibungkus dalam app (Google Fonts, percuma untuk cetakan komersial). Belum boleh tambah font sendiri.
- Layer: kedudukan layer ikut gambar akhir (selepas crop). Kalau crop ditukar selepas buat mask pada *Gambar asal*, tekan **Buang latar** semula.
- Subjek auto kenal orang dan benda biasa (kek, pasu, kereta, kerusi…). Benda lain: guna **Klik subjek**. Dalam versi browser, model dimuat turun kali pertama (~16 MB dan ~30 MB).
- Belum ada: adjustment layer dan kumpulan layer (group).
- Design Creator: latar AI dan AI Fill dijana sekitar 1000–1500 px, jadi lebih lembut daripada gambar bila dicetak besar (sesuai untuk latar dan hiasan). Jana latar hanya dengan Nano Banana. Sketch perlu garisan gelap yang tertutup atas kertas cerah.
- Luruskan: muka yang dikesan untuk crop auto dikira dari gambar sebelum diluruskan, jadi kedudukannya lari sikit kalau sudut besar.

## Untuk developer

Dari source: `npm install --omit=dev` kemudian `npm start`. Ujian: `npm test` dan `npm run e2e`.


```bash
npm install
npm start          # http://localhost:5173 (dalam browser)
npm test           # unit test
npm run e2e        # ujian dalam Chromium (library, editor, album, pick, compose)
npm run app        # versi desktop (Electron), pilihan
npm run dist       # bina dist/FotoLab-<versi>-portable.exe, pilihan
```

- Nama model AI dalam `config.js`. Kalau ada versi baru (contoh Flux baru), tukar satu baris di situ.
- Dalam mod browser, key boleh diletak dalam `.env` (salin dari `.env.example`) atau melalui ⚙.
- Fixture album ujian dijana oleh `python3 scripts/make-album-fixtures.py` (perlu Pillow).

Data awak disimpan di mana, dan cara guna fail `.fotolab`: lihat [MAKLUMAT-DATA.md](MAKLUMAT-DATA.md).
