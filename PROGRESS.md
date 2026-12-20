# Progress milestone

| Milestone | Status | Catatan |
|---|---|---|
| M0 — Scaffold | Selesai | Typecheck, lint, test, build lulus; dev dan `npm start` menyajikan placeholder di loopback. |
| M1 — Logika inti murni, kartu dan combo | Selesai | 106 test lulus; seluruh contoh M1 diuji, termasuk grouping 9 kartu <50 ms. Typecheck dan lint lulus. |
| M2 — Mesin match dan game | Selesai | Engine/reducer/views, Fixture C, simulasi 200 game, dan test Explosion setelah pickup Discard tepat 5 kartu untuk 3/4 pemain. Typecheck, lint, 167 test, dan build lulus. |
| M3 — Penyimpanan, server, ruang tunggu, host, SSE | Selesai | Store atomik/pemulihan/arsip, API lengkap, lobby/host/SSE; typecheck, lint, 167 test, dan build lulus. |
| M4 — UI dasar dan ruang tunggu | Selesai | Ruang tunggu (host + 3 pemain, tandai siap, host mulai) diverifikasi di browser Chromium; smoke lobby lulus. Typecheck, lint, 203 test, build lulus. |
| M5 — UI meja permainan inti | Selesai | Meja, Hand (reorder drag + keyboard Alt+Panah), Table, Discard, Deck, giliran, Ambil dari Deck/Discard, Turunkan (Seri), Tarik kembali, Buang, dan pesan error combo diverifikasi di browser; viewport 1280. Typecheck, lint, 203 test, build lulus. |
| M6 — UI Ceki, hasil, host saat AFK, akhir game | Selesai | Satu game penuh dengan satu AFK (Citra terputus → host Lepas + Klaim kursi) sampai layar akhir dan kembali ke ruang tunggu, plus Lewati giliran dan Match berikutnya, diverifikasi di browser; layar hasil/peringkat, Hand akhir, dan pemenang tampil benar. Typecheck, lint, 203 test, build lulus. |
| M7 — Konsistensi, polish, smoke end-to-end | Selesai | Konsol browser 0 error; viewport 1280 dan 390 dicek; typecheck, lint, 203 test (termasuk smoke 3 klien sampai pemenang), build, dan offline check lulus. `CEKI_BIND_HOST` membatasi bind ke IPv4 spesifik (default loopback). Domain publik masih urusan pemilik. |
| M8 — Multi-room (PRD sudah diubah, lihat PR #1) | Menunggu verifikasi manual | Banyak room dengan kode 6 karakter, host per room, hapus room oleh host, migrasi `current.json` ke room `LEGACY`, halaman depan buat/masuk room. Typecheck, lint, 217 test, smoke, build, dan pemeriksaan offline lulus. Cek di browser (tiga peramban, halaman depan, hapus room) belum dilakukan. Server di 192.168.1.129 masih menjalankan kode lama. |
| M9 — Suara (F16) | Menunggu verifikasi manual | Suara giliran sendiri dan pengumuman Ceki dengan Web Audio, default menyala, tanpa tombol bisu. Typecheck, lint, 227 test, smoke, build, dan pemeriksaan offline lulus. Dibuat di atas `fitur/multi-room` (PR #2). Dengar di browser belum dicek. |

## Verifikasi browser 2026-12-17 (sesi agen, Playwright CLI)

- Semua butir di atas dijalankan di Chromium sungguhan (klik/snapshot/screenshot): ruang tunggu, meja, reorder Hand (drag + keyboard Alt+Panah), AFK (Lepas + Klaim kursi, Lewati giliran), dan satu game penuh dari ruang tunggu sampai layar akhir lalu kembali ke ruang tunggu.
- `fixtures/` sempat hilang dari working tree sehingga typecheck/test sempat gagal; dipulihkan dari HEAD atas izin pemilik, lalu `typecheck`, `lint`, 203 test, `build`, dan offline check hijau.
