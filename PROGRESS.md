# Progress milestone

| Milestone | Status | Catatan |
|---|---|---|
| M0 — Scaffold | Selesai | Typecheck, lint, test, build lulus; dev dan `npm start` menyajikan placeholder di loopback. |
| M1 — Logika inti murni, kartu dan combo | Selesai | 106 test lulus; seluruh contoh M1 diuji, termasuk grouping 9 kartu <50 ms. Typecheck dan lint lulus. |
| M2 — Mesin match dan game | Selesai | Engine/reducer/views, Fixture C, simulasi 200 game, dan test Explosion setelah pickup Discard tepat 5 kartu untuk 3/4 pemain. Typecheck, lint, 167 test, dan build lulus. |
| M3 — Penyimpanan, server, ruang tunggu, host, SSE | Selesai | Store atomik/pemulihan/arsip, API lengkap, lobby/host/SSE; typecheck, lint, 167 test, dan build lulus. |
| M4 — UI dasar dan ruang tunggu | Menunggu verifikasi manual | UI lobby, token, SSE reconnect; smoke tiga pemain dengan host tanpa kursi lulus. Build/typecheck/lint/test lulus; pemilik masih perlu cek tampilan di browser. |
| M5 — UI meja permainan inti | Menunggu verifikasi manual | UI F15 dan test group/error selesai; typecheck, lint, 181 test, dan build lulus. Cek tiga peramban dan viewport 1280 masih perlu dilakukan pemilik. |
| M6 — UI Ceki, hasil, host saat AFK, akhir game | Menunggu verifikasi manual | Layar hasil/peringkat, Hand akhir, pemenang, kontrol host dan klaim kursi ditambahkan; typecheck, lint, 188 test dan smoke lobby lulus. Alur satu game penuh dengan AFK belum diverifikasi di browser. |
| M7 — Konsistensi, polish, smoke end-to-end | Menunggu verifikasi manual | Bind production kini dapat diarahkan ke IP gateway Docker spesifik melalui `CEKI_BIND_HOST` (default loopback; wildcard ditolak); typecheck, lint, 203 test, build, offline check, dan smoke HTTP sementara dari container NPM ke gateway `172.21.0.1:8788` lulus. Proses lama masih bind ke loopback; upstream NPM perlu diganti ke `172.21.0.1:8787` lalu server direstart dengan env tersebut. Domain dan M4–M6 masih menunggu cek manual. |
| M8 — Multi-room (PRD sudah diubah, lihat PR #1) | Menunggu verifikasi manual | Banyak room dengan kode 6 karakter, host per room, hapus room oleh host, migrasi `current.json` ke room `LEGACY`, halaman depan buat/masuk room. Typecheck, lint, 217 test, smoke, build, dan pemeriksaan offline lulus. Cek di browser (tiga peramban, halaman depan, hapus room) belum dilakukan. Server di 192.168.1.129 masih menjalankan kode lama. |
| M9 — Suara (F16) | Menunggu verifikasi manual | Suara giliran sendiri dan pengumuman Ceki dengan Web Audio, default menyala, tanpa tombol bisu. Typecheck, lint, 227 test, smoke, build, dan pemeriksaan offline lulus. Dibuat di atas `fitur/multi-room` (PR #2). Dengar di browser belum dicek. |
