# AGENTS.md

Aturan kerja untuk agent yang membangun Ceki. Baca file ini di awal setiap sesi.

## Proyek

Ceki adalah aplikasi web untuk memainkan permainan kartu Ceki (3 sampai 4 pemain) bersama teman, dengan server di laptop pemilik sebagai wasit aturan dan penghitung skor. Teman masuk lewat domain publik yang diarahkan NPM/cloudflared di luar aplikasi. Server bind ke loopback secara default; untuk NPM Docker, bind hanya ke IP gateway bridge yang spesifik, bukan wildcard. Detail produk ada di dokumen, bukan di file ini.

## Dokumen dan prioritasnya

| File | Isi | Siapa yang boleh mengubah |
|---|---|---|
| `PRD.md` | Apa yang dibangun dan kapan dianggap selesai | Hanya pemilik |
| `STYLE.md` | Batas visual | Hanya pemilik |
| `AGENTS.md` | Cara kerja (file ini) | Hanya pemilik |
| `DECISIONS.md` | Keputusan kecil yang kamu ambil sendiri | Kamu |
| `PROGRESS.md` | Status milestone | Kamu |

- Perilaku produk: `PRD.md` menang. Tampilan: `STYLE.md`. Cara kerja: file ini.
- Jangan mengedit `PRD.md`, `STYLE.md`, atau `AGENTS.md`. Jika menurutmu ada yang salah atau kurang, tulis usulannya di laporan akhir.
- Awal sesi: baca `AGENTS.md`, `PROGRESS.md`, bagian PRD yang relevan dengan milestone, dan `DECISIONS.md`. Jangan mengandalkan ingatan dari sesi lain.

## Cara kerja

1. **Satu milestone per sesi**, sesuai bagian Milestone di PRD. Jangan mulai milestone berikutnya. Berhenti dan lapor di akhir.
2. Kerjakan hanya yang tertulis. Bagian "Non-goals" dan "Nanti" jangan dibangun, jangan ditambah sebagai bonus, dan jangan dibuatkan placeholder UI-nya.
3. Jika PRD diam soal sesuatu: pilih opsi paling sederhana yang tidak melanggar PRD, lalu tulis satu baris di `DECISIONS.md` (tanggal, keputusan, alasan singkat).
4. **Berhenti dan tanya** (jangan memutuskan sendiri) jika:
   - dua bagian PRD saling bertentangan
   - keputusanmu akan mengubah format file game (`current.json`), skema event log, aturan domain inti (PRD bagian 6), atau kontrak API (PRD 8.4)
   - kriteria selesai sebuah milestone tidak bisa dipenuhi dengan stack yang ditetapkan
5. Jangan menambah dependensi baru tanpa alasan kuat. Jika menambah, catat di `DECISIONS.md` apa dan kenapa.
6. Jangan melonggarkan, menghapus, atau melewati test agar hasil jadi hijau. Test yang salah diperbaiki dengan penjelasan di laporan.

## Command

Jalankan dari root repo.

- `npm run dev`: menjalankan server dan klien dengan hot reload di `http://127.0.0.1:8787`.
- `npm run build`: membangun klien ke `dist/client` dan server ke `dist/server`.
- `npm start`: menjalankan hasil build. `CEKI_BIND_HOST` memilih IP address IPv4 spesifik (default `127.0.0.1`); jangan gunakan `0.0.0.0`. Untuk NPM Docker, gunakan gateway bridge host pada network bersama. Mencetak URL host.
- `npm test`: semua test (unit, integrasi, simulasi, smoke, pemeriksaan offline).
- `npm run typecheck`: `tsc --noEmit` untuk server dan klien.
- `npm run lint`: ESLint.

Sebuah milestone tidak boleh dilaporkan selesai sebelum typecheck, lint, dan test semuanya lulus dan kamu benar-benar menjalankannya pada sesi itu.

## Konvensi kode

- TypeScript strict, tanpa `any`.
- Nama kode, komentar, dan commit dalam bahasa Inggris. Teks UI dalam bahasa Indonesia, dikumpulkan di satu modul (`src/client/i18n/id.ts`), bukan tersebar di komponen.
- Logika inti hidup di modul murni (tanpa dependensi UI/IO) dan harus punya test **sebelum** UI memakainya.
- Semua angka aturan (target skor, batas Hand, tabel poin, penalti, timeout) hanya ada di `src/shared/constants.ts` dan masuk ke engine lewat objek `rules`. Tidak ada angka aturan di tempat lain.
- State game, skor, status Ceki, Trap, Overtaken, dan akhir match selalu diturunkan dari log event lewat reducer murni. Skor tidak pernah disimpan sebagai total.
- Kartu selalu berupa id kanonik (`10h`, `Kd`) dan masuk lewat `parseCard`. Tidak ada perbandingan string kartu mentah.
- Informasi tersembunyi (Hand pemain lain sebelum match berakhir, urutan Deck, himpunan kartu dicari pemain Ceki, pasangan Jago, `sessionId`, kunci host) tidak pernah dikirim ke klien. Semua view dibuat lewat satu fungsi di `src/engine/views.ts`.
- Pengocokan deck memakai `crypto.randomInt`. `Math.random` dilarang di `src/engine` dan `src/server`.
- Data pengguna hanya disimpan oleh server ke file di direktori data yang bisa dikonfigurasi. State tampilan lewat URL bila relevan.
- Penulisan file harus atomik (tulis sementara lalu rename).
- Tidak ada request jaringan keluar saat runtime. Font dan aset dibundel lokal.
- Visual mengikuti `STYLE.md`. Warna, spasi, radius, dan ukuran teks lewat token di satu tempat, bukan nilai mentah di komponen.
- Komponen dan file dijaga kecil. Pecah jika satu file memuat lebih dari satu tanggung jawab.

## Keamanan data

- **Test tidak boleh menyentuh direktori data asli.** Test memakai direktori sementara.
- Jangan menghapus, menimpa, atau memigrasi isi direktori data di luar fitur yang diminta PRD.
- Server default bind ke `127.0.0.1`. Untuk NPM Docker, `CEKI_BIND_HOST` boleh menunjuk hanya ke IP gateway bridge host yang spesifik; wildcard seperti `0.0.0.0` ditolak. Batasi akses eksternal melalui NPM/tunnel.
- Jangan menjalankan perintah destruktif (`rm -rf` di luar direktori build/temp, `git reset --hard`, `git push --force`, mengubah history). Jangan `git push`.

## Git

- Jika repo belum ada, `git init`.
- Satu commit di akhir milestone yang lulus, dengan pesan `M<n>: <ringkasan>`. Commit tambahan di tengah milestone boleh, selama kondisi build tidak rusak.
- Jangan commit isi direktori data kecuali fixture di `fixtures/`.

## Laporan akhir milestone

Tulis singkat, dengan urutan ini:

1. **Selesai:** apa yang kini berfungsi, mengacu ke kriteria selesai milestone di PRD.
2. **Diverifikasi:** command yang kamu jalankan dan hasilnya. Sebutkan jelas bagian yang **tidak** sempat atau tidak bisa kamu verifikasi (misal tampilan di browser). Jangan menyatakan sesuatu "sudah dites" jika tidak dijalankan.
3. **Keputusan baru:** isi tambahan `DECISIONS.md` pada sesi ini.
4. **Usulan perubahan dokumen:** jika ada.
5. **Cara cek manual:** 3 sampai 5 langkah singkat agar pemilik bisa memastikan sendiri.

Perbarui `PROGRESS.md` (status milestone dan catatan satu-dua baris) sebelum menulis laporan.
