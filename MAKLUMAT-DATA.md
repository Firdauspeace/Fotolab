# FotoLab: data awak disimpan di mana

## Ringkasnya
| Apa | Di mana | Boleh hilang? |
|---|---|---|
| **Gambar asal** (JPEG, RAW) | Kekal dalam folder asal di komputer. FotoLab tak salin dan tak pernah ubah. | Tidak, selagi folder tu ada |
| **Suntingan, album, preset, bintang, folder gambar, pratonton, proxy** | Dalam app, simpan **automatik** setiap kali awak ubah (pangkalan data IndexedDB, dalam folder data app) | Hilang kalau data app dipadam atau Windows di-install semula |
| **Fail `.fotolab`** | Tempat yang awak pilih (contohnya folder majlis atau Google Drive), bila awak tekan **Ctrl + S** | Tidak, ini salinan awak sendiri |
| **API key** | `settings.json` dalam folder data app, hanya di komputer ni | Hilang bersama data app |

Folder data app boleh dilihat di **Tetapan → Tentang → Data & key**.

## Fail `.fotolab`
- Satu fail berisi seluruh katalog: suntingan, album, preset, bintang, folder dan salinan ringan (proxy) gambar.
- **Gambar asal tak termasuk.** Untuk pindah komputer, salin folder gambar asal sekali, kemudian guna **Tetapan → Katalog → Cari semula…** kalau lokasinya berbeza.
- **Ctrl + S**: kali pertama FotoLab tanya nama dan tempat simpan. Selepas tu ia tulis ke fail yang sama.
- **Titik merah** pada nama katalog (bar atas) bermaksud ada perubahan yang belum ditulis ke fail.
- Bila menutup app dengan perubahan yang belum ditulis, FotoLab tanya: **Simpan dan keluar**, **Keluar tanpa simpan** atau **Batal**.
- **Tetapan → Katalog → Fail .fotolab** menunjukkan nama fail, masa simpan terakhir dan sama ada ada perubahan baharu.

## Cadangan
1. Satu katalog untuk satu majlis (**Katalog baru…**).
2. Selepas siap, **Ctrl + S** dan simpan fail `.fotolab` bersama folder gambar majlis tu.
3. Simpan salinan fail `.fotolab` di Google Drive atau cakera luar.
