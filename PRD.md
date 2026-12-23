# PRD: Ceki

Versi 1.0 • 2026-11-30 • Eksekutor: agentic AI (coding agent)

## 0. Cara membaca dokumen ini

- Dokumen ini berisi keputusan final. Hal yang tidak dibahas: pilih opsi paling sederhana yang tidak melanggar PRD, lalu tulis satu baris di `DECISIONS.md`.
- Dokumen pendamping: `STYLE.md` (batas visual), `AGENTS.md` (aturan kerja agent), `WORKFLOW.md` (panduan pemilik, bukan untuk agent). Agent membuat dan merawat `DECISIONS.md` dan `PROGRESS.md`.
- Penanda: **Wajib** (harus ada agar milestone dianggap selesai), **Sebaiknya** (dikerjakan bila tidak mengganggu yang Wajib; jika ditunda, tulis di laporan akhir), **Nanti** (tidak boleh dibangun di v1). Butir tanpa penanda berarti Wajib.
- "Ceki" hanya nama kerja. Nama itu disimpan di satu konstanta `APP_NAME`.
- `Ceki.md` (aturan permainan versi 3.0 milik pemilik) hanya latar belakang. Jika berbeda dengan PRD, PRD menang. Perbedaan utama:
  1. Tidak ada istilah "Seri mati". Seri selalu boleh diturunkan. Hanya Reel yang butuh Seri aktif.
  2. Status Ceki diumumkan server. Tidak ada klaim Ceki, "lupa announce", atau penalti klaim palsu.
  3. Gap bukan Jago.
  4. Combo di Table masih bisa diubah selama turn berjalan, dan final setelah Discard.
  5. Saat Explosion, pemain lain mendapat 0 di match itu.
- Semua kalimat "harus" dan "tidak boleh" di dokumen ini diuji, baik oleh test otomatis maupun oleh cek manual pemilik.

## 1. Ringkasan

Ceki adalah aplikasi web yang dijalankan di laptop pemilik untuk memainkan permainan kartu Ceki (3 sampai 4 pemain, 1 deck 52 kartu) bersama teman. Tiap pemain memakai perangkat sendiri. Server memegang deck dan hand semua pemain, menjadi wasit aturan, dan menghitung skor. Pemilik adalah host dan ikut bermain.

Masalah yang diselesaikan:

1. Aturan Ceki rumit (Jago, Seri aktif, Trap, Overtaken). Skor dan Overtaken yang dihitung manual rawan sengketa.
2. Bermain tanpa kartu fisik menuntut hand setiap pemain tersembunyi dari pemain lain.
3. Pemain bisa AFK atau terputus di tengah game. Harus ada cara melanjutkan permainan tanpa otomatisasi yang mengubah jalannya permainan.
4. Pemilik masih menyetel aturan. Semua angka aturan harus ada di satu tempat, dan skor harus bisa dihitung ulang dari log.

Posisi aplikasi: bukan layanan publik. Satu game pada satu waktu, tanpa akun, tanpa bot. Teman masuk lewat tunnel yang dijalankan pemilik di luar aplikasi.

## 2. Non-goals v1

Tidak dibangun dan tidak dibuatkan placeholder UI-nya:

- Bot atau pemain komputer.
- Daftar room publik. Room hanya bisa dimasuki dengan kode.
- Login, akun, OAuth, atau pendaftaran.
- Mengelola, menjalankan, atau mengonfigurasi cloudflared atau tunnel apa pun.
- Penonton (pengunjung tanpa kursi).
- Suara.
- Timer giliran, giliran otomatis, status "away" otomatis, atau aksi otomatis lain untuk pemain AFK.
- Kick pemain di tengah game, pemindahan host, atau undo.
- Hint Jago, hint combo, peringatan Explosion, dan penyusunan atau pengelompokan Hand otomatis oleh aplikasi (urutan tampilan yang dinyalakan pemain sendiri tidak termasuk, lihat F15 butir 2).
- Input skor manual atau koreksi skor manual.
- Antarmuka riwayat game atau replay.
- Lebih dari 4 pemain, varian aturan lain, atau konfigurasi aturan lewat UI.
- Pengiriman data ke luar komputer pemilik (telemetry, analytics, font atau skrip dari CDN).

## 3. Alur penggunaan utama

Skenario nyata, 4 pemain: pemilik dan tiga teman.

1. **[Di luar aplikasi]** Pemilik menjalankan server dengan `CEKI_BIND_HOST=172.21.0.1 npm start` pada setup saat ini. `172.21.0.1` adalah gateway host untuk Docker network NPM `thanos-network`; bila gateway berubah, pemilik memakai alamat gateway aktual. Konsol mencetak URL host: `http://172.21.0.1:8787/?host=<kunci>`.
2. **[Di luar aplikasi]** Proxy host NPM untuk `ceki.thanosproject.web.id` meneruskan HTTP ke gateway host yang sama pada port 8787. Cloudflared tetap diarahkan ke NPM. Pemilik mengirim `https://ceki.thanosproject.web.id/` (tanpa kunci host) ke tiga teman; mereka cukup membuka domain itu. Tidak ada login, jadi siapa pun yang mengetahui domain dapat mencoba bergabung.
3. **[Di dalam]** Pemilik membuka aplikasi dan memilih "Buat room". Server membuat room dengan kode 6 karakter dan kunci host. Pemilik otomatis menjadi host room itu dan masuk ruang tunggu. Layar menampilkan kode room dan URL host berkunci, dengan pesan bahwa URL host tidak dibagikan. Teman memasukkan kode room atau membuka `/r/<kode>`.
4. **[Di dalam]** Tiga teman membuka URL tunnel, mengisi nama, dan masuk ruang tunggu. Masing-masing menekan Siap. Pemilik juga menekan Siap.
5. **[Di dalam]** Pemilik menekan Mulai. Server mengocok deck dan membagi 7 kartu per pemain. Pemain pertama di kursi 0 mulai.
6. **[Di dalam]** Pada gilirannya, pemain mengambil 1 kartu dari Deck, atau dari Discard bila punya Jago yang cocok. Pemain menurunkan combo ke Table bila mau, lalu membuang 1 kartu. Giliran berpindah searah urutan kursi.
7. **[Di dalam]** Server mengumumkan status Ceki seorang pemain ke semua pemain secara otomatis. Pemain lain bisa menyesuaikan kartu yang dibuang.
8. **[Di dalam]** Seorang teman terputus saat gilirannya. Pemilik melihat status "terputus" di kursi itu, menunggu sebentar, lalu memilih Lewati giliran. Jika teman itu ganti perangkat, pemilik memilih Lepas kursi dan teman itu mengklaim kursinya dari sesi baru.
9. **[Di dalam]** Match berakhir. Semua pemain melihat layar hasil: penyebab match, hand semua pemain, rincian skor, dan peringkat. Pemilik menekan Match berikutnya.
10. **[Di dalam]** Match berulang sampai seorang pemain mencapai total 100 atau lebih. Layar akhir menampilkan pemenang. Pemilik menekan Kembali ke ruang tunggu.
11. **[Di luar aplikasi]** Pemilik menghentikan server dan tunnel.

## 4. Glosarium

Istilah milik pemilik, dengan penyesuaian di PRD ini.

| Istilah | Arti |
|---|---|
| Match | Satu ronde permainan dari pembagian kartu sampai salah satu syarat akhir match terpenuhi. |
| Game | Rangkaian match sampai seorang pemain mencapai total 100 atau lebih, atau host membatalkan. |
| Seri | 3 kartu atau lebih, satu simbol, berurutan. Angka berurutan 2 sampai 10, atau tepat J-Q-K. Ace tidak bisa ada di Seri. |
| Reel | 3 atau 4 kartu bernilai sama, simbol berbeda semua. |
| 4 Ace | Reel A♠ A♥ A♦ A♣. Reel khusus: boleh diturunkan tanpa Seri aktif dan mengaktifkan Seri setelah diturunkan. |
| Jago | Dua kartu di Hand yang membentuk calon combo: dua kartu berurutan satu simbol, atau dua kartu bernilai sama. Syarat mengambil dari Discard. Gap bukan Jago. |
| Hand | Kartu di tangan pemain. Tersembunyi dari pemain lain. |
| Table | Combo yang sudah diturunkan, terbuka untuk semua pemain. |
| Discard | Tumpukan kartu buangan, terbuka seluruhnya, urutan penting. Kartu paling atas adalah yang terakhir dibuang. |
| Deck | Kartu tersisa yang belum diambil, tersembunyi. |
| Seri aktif | Kondisi pemain punya minimal 1 Seri di Table atau 4 Ace di Table. Syarat menurunkan atau mengambil Reel. Seri atau 4 Ace yang masih di Hand tidak mengaktifkan. |
| Ceki | Status pemain yang Hand-nya tinggal menunggu satu kartu untuk menjadi combo semua kecuali 1 kartu Finisher. Diumumkan otomatis oleh server. |
| Finisher | Kartu yang dibuang pemain Ceki pada saat Hand-nya menjadi combo semua. Menutup match. |
| Trap | Kejadian pemain membuang kartu yang dicari pemain Ceki di giliran berikutnya, dan pemain Ceki itu mengambilnya. Pembuang kena penalti. |
| Explosion | Hand melebihi batas (7 untuk 4 pemain, 9 untuk 3 pemain) setelah lay down dan Discard. Mengakhiri match. |
| Overtaken | Skor pemain A disalip pemain B sehingga skor A kembali ke 0 (aturan lengkap di 6.11). |
| Unmatched | Kartu di Hand saat match berakhir yang tidak termasuk combo. |
| Lay down | Menurunkan combo dari Hand ke Table. |
| Host | Sesi yang memegang wewenang mengelola ruang dan game. Pemilik. |
| Kursi | Posisi pemain di game, bernomor 0 sampai jumlah pemain dikurangi 1, searah jarum jam. |
| Ruang tunggu | Layar tempat pemain berkumpul sebelum game. |

Istilah "Seri mati" di `Ceki.md` tidak dipakai. Yang ada adalah Reel yang tidak boleh diturunkan karena Seri belum aktif.

## 5. Data model

### 5.1 Kartu

- Kartu punya `rank` dan `suit`. Rank: `A 2 3 4 5 6 7 8 9 10 J Q K`. Suit: `s` (♠), `h` (♥), `d` (♦), `c` (♣).
- Id kanonik kartu adalah rank huruf besar digabung suit huruf kecil: `As`, `10h`, `Kd`. Id adalah identitas kartu. Deck berisi 52 id unik.
- Kelas nilai: angka (2 sampai 10), huruf (J, Q, K), ace (A).
- Urutan kanonik untuk tampilan dan penyimpanan: suit `s h d c`, lalu rank `A 2 ... 10 J Q K`. Combo disimpan terurut: Seri naik menurut rank, Reel menurut urutan suit.

### 5.2 Konstanta aturan

Semua angka aturan hidup di `src/shared/constants.ts`. Fungsi engine menerima objek `rules` (default dari konstanta), sehingga test bisa menimpa nilai, misalnya `TARGET_SCORE = 10`. Tidak boleh ada angka aturan di tempat lain.

| Konstanta | Nilai |
|---|---|
| `TARGET_SCORE` | 100 |
| `MIN_PLAYERS`, `MAX_PLAYERS` | 3, 4 |
| `HAND_LIMIT` | 3 pemain: 9, 4 pemain: 7. Juga jumlah kartu awal per pemain. |
| `COMBO_POINTS` | angka 1, huruf 2, ace 3 |
| `FINISHER_POINTS` | angka 5, huruf 10, ace 15 |
| `UNMATCHED_POINTS` | angka -1, huruf -2, ace -3 |
| `TRAP_POINTS` | angka -5, huruf -10, ace -15 |
| `EXPLOSION_PENALTY` | -25 |
| `NAME_MAX` | 20 |
| `LOBBY_DISCONNECT_MS` | 30000 |
| `SSE_HEARTBEAT_MS` | 15000 |
| `SESSION_COOKIE` | `ceki_sid` |
| `SESSION_MAX_AGE_DAYS` | 30 |
| `DEFAULT_PORT` | 8787 |
| `BODY_LIMIT_BYTES` | 16384 |
| `ROOM_CODE_LENGTH` | 6 |
| `ROOM_CODE_ALPHABET` | huruf dan angka tanpa karakter mirip (tanpa 0, O, 1, I, L). Kode dibuat dengan `crypto.randomInt`. |
| `MAX_ROOMS` | tidak dibatasi. Room disimpan sampai host menghapusnya. |

### 5.3 Game dan log event

Satu room disimpan sebagai satu file JSON: `<dataDir>/rooms/<roomCode>.json`. Berisi `roomCode` dan `hostKeyHash` (hash kunci host, bukan kunci mentah). `current.json` dari versi sebelumnya dibaca sebagai room dengan kode `LEGACY` dan tetap disimpan. Kode `LEGACY` tidak bisa dibuat lewat "Buat room".

```
{
  "schemaVersion": 1,
  "gameId": "<uuid>",
  "createdAt": "<ISO>",
  "players": [ { "seat": 0, "playerId": "<8 hex>", "sessionId": "<32 hex>", "name": "..." } ],
  "events": [ { "type": "...", "at": "<ISO>", ... } ]
}
```

Event adalah satu-satunya sumber kebenaran. Seluruh state, skor, status Ceki, Trap, Overtaken, dan akhir match diturunkan dengan reducer murni dari `events`. Skor tidak disimpan sebagai total.

| Event | Isi | Dibuat oleh |
|---|---|---|
| `match_started` | `matchIndex` (mulai 1), `starterSeat`, `deck` (urutan 52 id, kartu teratas di indeks 0) | server saat game mulai dan saat host memulai match berikutnya |
| `drew_from_deck` | `seat` | pemain |
| `drew_from_discard` | `seat`, `target` | pemain |
| `table_set` | `seat`, `groups` (array array id) | pemain |
| `discarded` | `seat`, `card` | pemain |
| `turn_skipped` | `seat` | host |
| `seat_released` | `seat` | host |
| `seat_claimed` | `seat`, `sessionId`, `playerId` | sesi baru |
| `game_cancelled` | tanpa isi | host |

Header `players` menggantikan event `game_started`. Pembagian kartu tidak punya event sendiri: `match_started` memuat urutan deck, dan reducer membagi dari deck itu (kursi 0 menerima kartu pertama sampai kartu ke-limit, dan seterusnya per kursi berurutan, blok per pemain).

Awal match yang tidak ditulis eksplisit tetapi diturunkan: akhir match (Explosion, Ceki win, Deck habis), Trap, status Ceki, skor, Overtaken, akhir game.

### 5.4 State turunan

- **Match:** `matchIndex`, `deck` (sisa), `discard` (bawah ke atas), `hands[seat]`, `table[seat]` (combo final), `pending` (`{seat, groups}` atau null), `turn` (`number` mulai 1 per match, `seat`, `phase`: `draw` atau `arrange`, `take`: null atau `{target, pairs}` dengan `pairs` himpunan pasangan Jago yang valid dari Hand awal turn), `status` (`running` atau `ended`), `endReason` (`ceki`, `explosion`, `deck_empty`), `endSeat`, `finisher`, `traps` (daftar `{makerSeat, card}`), `ceki[seat]` (boolean).
- **Game:** `status` (`active`, `finished`, `cancelled`), `matches[]` (hasil per match: `deltas[seat]`, rincian, penyebab), `totals[seat]`, `reachedAt[seat]` (indeks match terakhir ketika total pemain itu berubah, mulai 0), `totalsPrev[seat]` (total sebelum match terakhir), `overtaken[]` (daftar pemain yang direset di match terakhir), `winnerSeat`.
- **Kursi:** `seat`, `playerId`, `sessionId`, `name`, `released` (boolean).

Himpunan kartu yang dicari pemain Ceki (K) dan himpunan pasangan Jago hanya hidup di server. Keduanya tidak pernah dikirim ke klien.

### 5.5 Ruang tunggu (hanya di memori, tidak disimpan)

`players`: daftar `{playerId, sessionId, name, ready, connected, disconnectedAt}`. `hostSessionId`: sesi host atau null. `phase`: `lobby` atau `in_game`. Kunci host dibuat acak saat room dibuat dan hanya hidup di memori. Setiap room punya kunci sendiri.

### 5.6 Identitas

- `sessionId`: 128 bit acak (32 hex), dibuat server, disimpan di cookie `ceki_sid` (HttpOnly, SameSite=Lax, Path=/, Max-Age 30 hari). Rahasia: tidak boleh muncul di view yang dikirim ke klien. Satu sesi sama dengan satu pemain.
- `playerId`: 8 hex acak, publik. Dipakai di view dan sebagai target aksi host.
- Nama: setelah trim 1 sampai 20 karakter, tanpa karakter kontrol, unik tanpa membedakan huruf besar dan kecil di antara pemain yang sedang ada.

### 5.7 Aturan integritas

- Setelah event apa pun, setiap kartu dari 52 kartu ada tepat di satu tempat: Deck, Discard, salah satu Hand, salah satu Table final, atau pending. Test properti wajib memeriksanya (6.5).
- Event yang tidak valid terhadap state tidak pernah ditulis ke log.
- Log yang gagal divalidasi saat dimuat dianggap rusak (lihat F12).

### 5.8 Menghapus, mengarsipkan, default

- Aplikasi tidak menghapus file data kecuali host menghapus room lewat aksi eksplisit (file room dihapus). Game yang selesai atau dibatalkan dipindah (rename atomik) ke `<dataDir>/archive/<gameId>.json`.
- Direktori data: env `TCEKI_DATA_DIR`, default `./data`. Direktori dibuat bila belum ada.
- Pemain yang keluar dari ruang tunggu langsung hilang dari daftar. Kursi di game tidak pernah dihapus, hanya dilepas (`seat_released`).

## 6. Aturan domain

Setiap aturan punya modul sendiri di `src/engine/`. Modul itu murni (tanpa I/O, tanpa UI, tanpa Fastify, tanpa React). Notasi kartu di contoh memakai simbol untuk dibaca manusia. Test memakai id kanonik.

### 6.1 Notasi kartu dan normalisasi

**Aturan.** `parseCard(text)` mengubah teks menjadi id kanonik. Ia memangkas spasi di tepi, tidak membedakan huruf besar kecil, dan menerima simbol suit ♠ ♥ ♦ ♣ sebagai ganti `s h d c`. Rank yang diterima hanya `A 2 3 4 5 6 7 8 9 10 J Q K`. Hasil selalu id kanonik. `buildDeck()` menghasilkan 52 id unik.

**Benar.** `" 10H "` menjadi `10h`. `kd` menjadi `Kd`. `a♠` menjadi `As`. `10♥` menjadi `10h`.

**Salah.** `1h`, `11s`, `10`, `h`, teks kosong, `AA`, `10x`, `Q`, `0s`, `T♠`, `Kdd`, `10 h` (spasi di tengah).

**Input tidak valid.** `parseCard` mengembalikan error bertipe `invalid_card` (bukan melempar exception mentah). API menolak kartu tidak dikenal dengan kode `invalid_card`. Id kartu di API harus sudah kanonik. Id non-kanonik (misal `kd`) ditolak, bukan dinormalisasi diam-diam.

**Test wajib.** Tabel benar dan salah di atas. `buildDeck` punya 52 id unik dan 13 per suit. Round trip `parseCard(format(card))`.

### 6.2 Combo

**Aturan.** `classifyCombo(cards)` mengembalikan `{kind: 'seri'}`, `{kind: 'reel'}`, `{kind: 'reel', fourAce: true}`, atau `null`. Urutan kartu masukan bebas.

- Seri: minimal 3 kartu, satu suit, berurutan penuh tanpa gap dalam salah satu kelompok: angka 2,3,...,10 (panjang 3 sampai 9), atau tepat J,Q,K (panjang 3). Kelompok tidak bergabung. Ace tidak boleh ada di Seri.
- Reel: 3 atau 4 kartu, rank sama, semua suit berbeda. Ace boleh. 4 Ace adalah Reel dengan `fourAce: true`.
- Kartu duplikat, kartu tidak dikenal, atau kurang dari 3 kartu menghasilkan `null`.

**Benar.** 2♠3♠4♠. 5♥6♥7♥8♥9♥10♥. 2♣ sampai 10♣ (9 kartu). J♦Q♦K♦. 6♠6♥6♦. Q♠Q♥Q♦Q♣. A♠A♥A♦ (Reel 3 Ace). A♠A♥A♦A♣ (4 Ace).

**Salah.** 9♠10♠J♠ (angka tercampur huruf). 10♥J♥Q♥. Q♥K♥ (2 kartu). K♣A♣. A♠2♠3♠. 3♠4♥5♠ (suit campur). 4♠6♠7♠ (gap). Q♥K♥A♥. 5♠5♥ (2 kartu). 5♠5♠5♥ (suit ganda). Reel 5 kartu.

**Input tidak valid.** Engine mengembalikan `null`. API menolak group dengan kode `invalid_combo`.

**Test wajib.** Semua contoh di atas. Urutan masukan diacak menghasilkan hasil sama. Panjang Seri angka 9 valid dan 10 mustahil.

### 6.3 Seri aktif

**Aturan.** Pemain Seri aktif jika Table-nya memuat minimal 1 Seri atau 4 Ace. Dua konteks:

- **Table final:** combo yang sudah final. Dipakai untuk syarat mengambil Reel dari Discard (dihitung dari awal turn), untuk status Ceki, dan untuk pengelompokan Hand akhir.
- **Table kerja:** Table final ditambah combo pending turn ini. Dipakai untuk memvalidasi `table_set` dan untuk syarat Seri pada Reel yang diambil dari Discard di turn yang sama.

Reel selain 4 Ace hanya boleh ada di Table jika Seri aktif pada Table kerja. 4 Ace boleh diturunkan kapan saja. Seri atau 4 Ace di Hand tidak mengaktifkan apa pun.

**Benar.** Table kosong, `table_set` `[[2♠,3♠,4♠],[7♠,7♥,7♦]]` diterima. Table kosong, `[[A♠,A♥,A♦,A♣]]` diterima. Table punya Seri, `[[7♠,7♥,7♦]]` diterima.

**Salah.** Table kosong, `[[7♠,7♥,7♦]]` ditolak (`reel_needs_seri`). Table kosong, `[[A♠,A♥,A♦]]` ditolak (Reel 3 Ace tidak punya privilege 4 Ace).

**Input tidak valid.** Kode `reel_needs_seri`; state tidak berubah.

**Test wajib.** Contoh di atas. Seri di Hand tidak memberi akses ke Reel. Seri yang dibongkar kembali ke Hand dalam `table_set` yang sama dengan Reel membuat seluruh `table_set` ditolak.

### 6.4 Jago dan target dari Discard

**Aturan.**

- Pasangan Jago adalah dua kartu di Hand. Dua jenis:
  - Pasangan Seri: satu suit, rank bersebelahan dalam satu kelompok (angka atau huruf).
  - Pasangan Reel: rank sama, suit berbeda.
- Sebuah kartu T melengkapi pasangan jika: untuk pasangan Seri, T satu suit dengan rank tepat di bawah rank terendah atau tepat di atas rank tertinggi pasangan itu, dalam kelompok yang sama; untuk pasangan Reel, T berank sama dengan suit yang belum dipakai pasangan.
- Target T dari Discard valid untuk pemain jika semua syarat ini terpenuhi:
  1. `turn.number` lebih besar dari jumlah pemain (setelah 1 putaran penuh; giliran yang dilewati host dihitung).
  2. T ada di Discard.
  3. Ada pasangan Jago di Hand awal turn (sebelum Draw) yang dilengkapi T.
  4. Jika T melengkapi pasangan Reel saja (tidak ada pasangan Seri yang dilengkapi T): pemain Seri aktif pada Table final awal turn. Pengecualian: T adalah Ace dan Hand awal turn memuat 3 Ace lain (Ace ke-4); pengecualian ini tidak butuh Seri aktif.
- Mengambil T berarti mengambil T dan semua kartu di atasnya di Discard. Semuanya masuk Hand.
- Ace ke-2 tidak pernah bisa diambil dari Discard (tidak ada pasangan). Ace ke-3 mengikuti aturan Reel biasa. Ace ke-4 memakai pengecualian di atas.

**Benar.**
- Hand 5♠6♠, target 4♠ atau 7♠.
- Hand J♥Q♥, target K♥ (10♥ tidak). Hand Q♥K♥, target J♥.
- Hand 2♠3♠, target 4♠ (tidak ada 1♠). Hand 9♠10♠, target 8♠ (J♠ tidak).
- Hand 3♠5♠6♠, target 4♠ (pasangan 5♠6♠) atau 7♠.
- Hand 8♠8♥, target 8♦ atau 8♣, hanya jika Seri aktif.
- Hand A♠A♥A♦, target A♣, tanpa Seri aktif.
- Discard dari bawah ke atas: 9♦, 4♠, 7♠, 2♣. Hand 5♠6♠. Target 4♠ mengambil 4♠, 7♠, 2♣.

**Salah.**
- Hand 3♠5♠, target 4♠ (gap bukan Jago).
- Hand 3♠5♠6♠, target 2♠ (tidak ada pasangan yang dilengkapi 2♠).
- Hand A♠A♥, target A♦ tanpa Seri aktif.
- Hand A♠, target A♥ (tidak ada pasangan).
- Hand 10♠J♠ bukan pasangan Seri.
- Setiap target di turn 1 sampai turn jumlah pemain.

**Input tidak valid.** Target tidak ada di Discard: `unknown_target`. Sebelum 1 putaran: `too_early`. Tidak ada pasangan: `no_jago`. Reel tanpa Seri aktif: `reel_needs_seri`. Semua error tidak mengubah state.

**Test wajib.** Setiap contoh di atas, ditambah: 3 kartu bernilai sama di Hand dan target kartu ke-4 non-Ace butuh Seri aktif. Pengambilan memotong Discard dengan benar. Pasangan Jago dihitung dari Hand awal turn, bukan dari kartu yang baru diambil.

### 6.5 Lay down, area kerja, dan penguncian

**Aturan.**

- Pemain boleh menurunkan Seri sebelum Draw (fase `draw`). Setelah Draw, pemain berada di fase `arrange`. Aksi `table_set(groups)` mengatur combo pending. `groups` adalah daftar array id kartu. Setiap group harus combo valid (6.2). Semua kartu harus berasal dari Hand saat ini atau dari pending saat ini. Reel harus lolos 6.3. Hasilnya: pending menjadi `groups`, dan Hand menjadi sisa kartu. `table_set` boleh diulang sebanyak yang pemain mau. `groups = []` mengembalikan semua kartu pending ke Hand.
- Selama belum Discard, combo pending boleh ditambah, dibongkar, dan ditarik kembali ke Hand. Combo di Table final dari turn sebelumnya tidak bisa diubah oleh siapa pun.
- Pending tampil ke semua pemain langsung, dan menjadi final saat Discard.
- **Hand awal turn** untuk pasangan Jago adalah Hand sebelum turn dimulai, yaitu Hand sekarang ditambah kartu pending turn ini.
- **Penguncian (turn yang mengambil dari Discard).** Saat Discard, target T harus berada di salah satu group pending, dan group itu harus memuat kedua kartu dari minimal satu pasangan Jago yang dihitung dari Hand awal turn untuk T. Kartu lain, termasuk kartu di atas target yang ikut terambil, bebas diatur. Jika syarat gagal, Discard ditolak dengan `lock_violated` dan state tidak berubah. Syarat ini selalu bisa dipenuhi oleh pemain, jadi tidak membuat deadlock.
- Turn yang mengambil dari Deck tidak punya penguncian.
- Kartu yang tidak diturunkan tetap di Hand selama jumlahnya lolos batas (6.6).

**Benar.** Hand awal 3♠5♠6♠ dan kartu lain. Discard (bawah ke atas): 4♠, 7♠. Pemain mengambil target 4♠. Hand sekarang memuat 3♠4♠5♠6♠7♠. Susunan yang diterima:
- `[[3♠,4♠,5♠,6♠,7♠]]`.
- `[[4♠,5♠,6♠]]`, 3♠ dan 7♠ tetap di Hand.
- `[[4♠,5♠,6♠,7♠]]`.

**Salah.**
- `[[3♠,5♠,6♠,7♠]]`: bukan combo valid dan tidak memuat target.
- `[[5♠,6♠,7♠]]` dengan 4♠ tetap di Hand: Discard ditolak `lock_violated`.
- `[[4♠,7♠,...]]` yang memisahkan 4♠ dari pasangan 5♠6♠.

**Input tidak valid.** Kartu tidak ada di Hand atau pending: `card_not_available`. Group tidak valid: `invalid_combo`. Reel tanpa Seri aktif: `reel_needs_seri`. Aksi di fase `draw`: `wrong_phase`. Pada semua error, pending sebelumnya tetap.

**Test wajib.** Setiap contoh di atas. `table_set` dua kali berturut-turut dengan susunan berbeda. Setelah Discard, `table_set` yang memakai kartu Table final ditolak. Test properti: setelah event apa pun dalam simulasi, jumlah kartu 52 dan tiap id muncul tepat sekali.

### 6.6 Batas Hand dan Explosion

**Aturan.** Batas Hand: 7 kartu untuk 4 pemain, 9 untuk 3 pemain. Hand yang dihitung hanya kartu di tangan (tidak termasuk Table final dan pending). Batas dicek sekali, tepat setelah Discard. Jika Hand lebih besar dari batas, terjadi Explosion dan match berakhir. Server tidak memperingatkan, tidak memblokir Discard, dan tidak menandai kartu. Cek Explosion didahulukan dari cek Ceki win.

**Contoh (4 pemain, batas 7).**
- Draw dari Deck: Hand 8. Discard satu kartu: Hand 7. Aman.
- Hand 7, ambil target dengan 3 kartu di atasnya (4 kartu masuk): Hand 11. Lay down Seri 3 kartu: Hand 8. Discard: 7. Aman.
- Hand 7, ambil target dengan 4 kartu di atasnya (5 kartu masuk): Hand 12. Penguncian 6.5 mewajibkan target dan pasangan Jago diturunkan (3 kartu): Hand 9. Discard: 8. Explosion. Menurunkan combo tambahan sampai Hand setelah Discard 7 atau kurang menghindarinya.
- Pada turn pengambilan Discard, Discard tanpa group yang memenuhi penguncian ditolak `lock_violated` dan tidak pernah sampai ke cek Explosion.
- Hand 8 setelah Discard karena semua kartu disimpan sebagai combo di Hand (belum diturunkan): Explosion, walaupun semua kartu combo.

**Input tidak valid.** Tidak ada. Explosion bukan error.

**Test wajib.** Empat contoh di atas untuk 4 pemain dan padanannya untuk 3 pemain (batas 9). Explosion mengalahkan Ceki win.

### 6.7 Ceki dan Trap

**Aturan Ceki.**

- Status Ceki pemain yang sedang giliran dihitung ulang setelah setiap Draw dan Turunkan, dengan susunan sementara ikut dihitung. Status Ceki semua pemain dihitung ulang setelah Discard dan saat match dimulai. Pemain yang tinggal satu kartu dan sisanya sudah diturunkan berstatus Ceki karena sudah bisa Tutup. Hand di atas batas + 1 dianggap tidak Ceki.
- Pemain Ceki jika ada kartu K dan kartu L sehingga: K bukan anggota Hand pemain dan bukan kartu di Table final siapa pun, L adalah anggota Hand ∪ {K}, dan Hand ∪ {K} tanpa L bisa dibagi habis menjadi combo valid yang disjoint. Reel dalam pembagian itu mengikuti 6.3 terhadap Table final pemain itu (4 Ace selalu boleh).
- Himpunan semua K valid untuk pemain disebut K(pemain). K(pemain) tidak dikirim ke klien. Klien hanya menerima boolean Ceki per kursi.
- Pemain dengan Hand kosong tidak dihitung (match sudah berakhir).

**Contoh Ceki.** Table 2♠3♠4♠ (Seri aktif), Hand 7♥ 7♦ 9♣. K = 7♠ atau 7♣ (Reel 7, sisa Finisher 9♣). Jika 7♠ sudah ada di Table pemain mana pun, K = 7♣ saja. Hand 7♥ 9♣ J♦ tidak Ceki. Hand 7♥ 7♦ 9♣ tanpa Seri aktif tidak Ceki.

**Aturan Trap.**

- Pemain P membuang kartu c. Pemain berikutnya N (kursi berikutnya) berstatus Ceki setelah turn P selesai, dan c ada di K(N). Itu Trap potensial.
- Trap tercatat (`traps`) jika N pada giliran berikutnya mengambil c dari Discard. Mengambil dari Deck, mengambil kartu lain, atau giliran N dilewati host: tidak ada Trap.
- Penalti Trap dikenakan ke P sesuai kelas c (6.9), apa pun cara match berakhir kecuali Explosion.
- Hanya pembuang yang tepat sebelum pemain Ceki yang bisa kena Trap.

**Contoh Trap.** 4 pemain. P2 Ceki dengan Table Seri 2♠3♠4♠ dan Hand 7♥ 7♦ 9♣. P1 membuang 7♠ di turn 5. Di turn 6, P2 mengambil 7♠ (turn 6 lebih besar dari 4), menurunkan `[[7♠,7♥,7♦]]`, dan membuang 9♣. Hand P2 kosong, match berakhir karena Ceki win. Finisher 9♣. P1 kena Trap 7♠ (angka: -5).

**Input tidak valid.** Tidak ada aksi pemain untuk Ceki. Tidak ada klaim.

**Test wajib.** Contoh Ceki dan Trap di atas. Ceki dihitung ulang setelah pemain lain menurunkan kartu K ke Table. K tidak pernah muncul di view mana pun. Trap tidak tercatat jika N Draw dari Deck.

### 6.8 Akhir match

**Aturan.** Tiga penyebab. Urutan pengecekan setelah event `discarded`: Explosion, lalu Ceki win, lalu Deck habis.

1. **Explosion:** 6.6.
2. **Ceki win:** setelah Discard (dan tanpa Explosion), Hand kosong atau seluruh Hand bisa dibagi habis menjadi combo valid disjoint (Reel mengikuti 6.3 terhadap Table final pemain itu, 4 Ace selalu boleh). Kartu yang baru dibuang adalah Finisher. Tutup: pemain yang sedang Arrange boleh menutup match jika sisa Hand bisa dibagi habis menjadi combo sah. Tutup selalu memakai Finisher: pemain memilih satu kartu di Hand (setelah Draw) sebagai Finisher. Kartu itu ditaruh sebagai penutup, bukan di Buangan. Meski seluruh Hand sudah combo sebelum Draw, Tutup tetap menunggu Draw. Combo sisa dibagi otomatis dan diturunkan saat Tutup. Pemain tidak wajib menurunkan semua kartu lebih dulu. Jika mengambil kartu dari Buangan, kelompok yang memuat kartu itu harus sudah diturunkan. Tombol Ceki (hanya saat berstatus Ceki) memutar suara Ceki di semua pemain room, tanpa mengubah permainan. Kartu sisa itu menjadi Finisher dan ditaruh sebagai penutup, bukan masuk Buangan. Ceki win karena Tutup (Hand kosong). Pemain bisa menahan (hold) dengan membuang kartu lain, sehingga Hand tidak lagi habis terbagi dan match berlanjut.
3. **Deck habis:** match berakhir setelah pemain yang mengambil kartu Deck terakhir membuang kartu (setelah cek Explosion dan Ceki win). Match tidak berakhir sebelum itu, dan tidak ada giliran lain di antaranya.

Finisher hanya ada pada Ceki win. Ceki win bisa terjadi saat kartu yang dicari adalah kartu terakhir Deck. Match yang berakhir karena Deck habis tidak punya Finisher.

**Contoh.**
- 4 pemain, Hand 7♥ 7♦ 9♣ plus Table Seri aktif, mengambil 7♣ dari Deck, menurunkan 7♣7♥7♦, membuang 9♣: Ceki win, Finisher 9♣.
- Kondisi sama, tetapi pemain tidak menurunkan Reel dan menyimpannya di Hand: Hand 7♣ 7♥ 7♦ 9♣. Membuang 9♣ menyisakan 7♣ 7♥ 7♦ yang habis terbagi: Ceki win. Membuang 7♦ menyisakan 7♣ 7♥ 9♣ yang tidak habis terbagi: match berlanjut (hold).
- Deck kosong, pemain berikutnya tidak punya Jago untuk satu pun kartu Discard: match berakhir Deck habis.

**Input tidak valid.** Tidak ada.

**Test wajib.** Ketiga penyebab. Explosion mendahului Ceki win. Match tidak berakhir saat Hand habis terbagi sebelum Discard. Siklus Deck kosong dengan pengambilan dari Discard selalu berakhir (setiap pengambilan memindahkan target ke Table, jadi tidak berulang tanpa batas).

### 6.9 Skor match

**Tabel.**

| Kategori | Angka (2 sampai 10) | Huruf (J, Q, K) | Ace |
|---|---|---|---|
| Combo (per kartu) | +1 | +2 | +3 |
| Finisher (sekali) | +5 | +10 | +15 |
| Unmatched (per kartu) | -1 | -2 | -3 |
| Trap (sekali, ke pembuang) | -5 | -10 | -15 |
| Explosion | -25 tetap | | |

**Aturan.**

- Skor match pemain = Combo + Finisher + Unmatched + Trap.
- Combo = poin semua kartu di Table final pemain ditambah poin kartu Hand yang masuk pengelompokan 6.10.
- Unmatched = poin negatif kartu Hand yang tidak masuk pengelompokan.
- Finisher hanya untuk pemenang Ceki win, dihitung dari kartu Finisher.
- Trap hanya untuk pemain yang menjadi pembuang pada Trap yang tercatat.
- **Ceki win dan Deck habis:** semua pemain dihitung dengan rumus di atas.
- **Explosion:** pelaku tepat -25. Pemain lain tepat 0. Combo, Unmatched, dan Trap tidak dihitung untuk siapa pun.
- Skor match tidak pernah disimpan. Selalu dihitung ulang dari log.

**Contoh (4 pemain, Ceki win oleh kursi 1, Trap oleh kursi 0 dengan 7♠).**

| Kursi | Rincian | Skor match |
|---|---|---|
| 0 | Table Seri J♠Q♠K♠ (+6), Hand 9♠ 10♥ (-2), Trap 7♠ (-5) | -1 |
| 1 (pemenang) | Table Seri 2♠3♠4♠ (+3), Reel 7♠7♥7♦ (+3), Finisher 9♣ (+5) | +11 |
| 2 | Hand 3♥ 5♦ K♣ 2♦ tidak ada combo (-1 -1 -2 -1) | -5 |
| 3 | Table Seri 8♥9♥10♥ (+3), Hand 4♣5♣6♣ terkelompok (+3), A♦ (-3) | +3 |

**Contoh Explosion.** Kursi 2 Explosion. Kursi 2: -25. Kursi 0, 1, 3: 0, apa pun isi Table dan Hand mereka.

**Contoh Deck habis.** Skor sama seperti tabel di atas tanpa baris Finisher. Pemilik Trap tetap kena penalti jika Trap tercatat.

**Input tidak valid.** Tidak ada.

**Test wajib.** Contoh tabel di atas persis. Explosion dengan pemain lain berisi combo mahal tetap 0. Perubahan `rules` (misal `FINISHER_POINTS`) mengubah hasil. Skor dari log setelah restart sama dengan skor sebelum restart.

### 6.10 Pengelompokan Hand akhir

**Aturan.** Saat match berakhir (kecuali Explosion), tiap Hand dibagi otomatis oleh server menjadi sekumpulan combo valid yang disjoint dengan jumlah poin kartu tercakup paling besar. Kartu yang tersisa adalah Unmatched. Reel dalam pengelompokan mengikuti 6.3 terhadap Table final pemain itu (4 Ace selalu boleh). Seri di Hand selalu boleh dikelompokkan. Jika ada beberapa pengelompokan dengan jumlah poin tercakup sama, skor tetap sama (pilihan mana pun boleh).

**Contoh.**
- Hand 4♣5♣6♣ A♦, tanpa Seri aktif: Combo +3, Unmatched -3.
- Hand 7♠7♥7♦ 2♣, tanpa Seri aktif: tidak ada combo, Unmatched -1 -1 -1 -1 = -4. Dengan Seri aktif: Combo +3, Unmatched -1.
- Hand 5♠ 5♥ 5♦ 4♠ 6♠ 7♠, Seri aktif: pengelompokan terbaik adalah Seri 4♠5♠6♠7♠ (+4) dengan 5♥ 5♦ Unmatched (-2), total +2. Pengelompokan Reel 5♠5♥5♦ (+3) dengan 4♠ 6♠ 7♠ Unmatched (-3) hanya 0.

**Input tidak valid.** Tidak ada.

**Test wajib.** Contoh di atas. Pengelompokan optimal pada Hand 9 kartu dengan pilihan tumpang tindih (misal 5♠6♠7♠ dan 5♠5♥5♦ yang berbagi 5♠) memilih skor tertinggi. Waktu hitung Hand 9 kartu di bawah 50 ms.

### 6.11 Peringkat, Overtaken, akhir game

**Aturan.** Setelah match berakhir:

1. Hitung `delta[seat]` (skor match, 6.9). `total'[seat] = total[seat] + delta[seat]`.
2. Perbarui `reachedAt'[seat] = matchIndex` untuk pemain yang `delta` bersih tidak nol. Selain itu `reachedAt` tetap.
3. **Perbandingan peringkat** `above(x, y)` (x lebih atas dari y) memakai urutan berikut, berhenti pada kriteria pertama yang berbeda:
   1. total lebih besar,
   2. `reachedAt` lebih kecil (lebih dulu mencapai skor itu),
   3. total sebelum match terakhir lebih besar.
   Jika semuanya sama, `above` salah di kedua arah.
4. **Overtaken.** Pemain A tersalip pemain B jika: `above(A, B)` benar pada keadaan sebelum match (total, `reachedAt`, dan total sebelumnya di akhir match sebelumnya); `above(B, A)` benar pada keadaan setelah match tanpa reset (`total'`, `reachedAt'`, total sebelum match ini sebagai total sebelumnya); dan `delta[B]` lebih besar dari 0. A yang tersalip oleh minimal satu pemain dan `total'[A]` lebih besar dari 0 direset ke 0 (`reachedAt[A] = matchIndex`). A yang `total'`-nya 0 atau negatif tidak berubah. Reset dievaluasi serentak dari keadaan sebelum reset, tidak berantai, dan A direset sekali walau tersalip banyak pemain.
5. **Akhir game.** Setelah Overtaken, jika `total` tertinggi sama dengan atau lebih besar dari `TARGET_SCORE`, game selesai dan pemenang adalah pemain dengan peringkat tertinggi (kriteria 1 sampai 3, lalu kursi terkecil bila semua sama).
6. **Starter match berikutnya:** pemain peringkat tertinggi menurut kriteria 1 sampai 3, lalu kursi terkecil bila semua sama. Match 1 dimulai kursi 0.

**Contoh.**
- Sebelum match 5: A = 40 (`reachedAt` 2), B = 40 (`reachedAt` 4), jadi A di atas B. Match 5: A -3, B +12. Setelah: A = 37, B = 52. B di atas A, `delta[B]` positif, A positif: A direset ke 0. Hasil A = 0, B = 52.
- Sebelum: A = 60, B = 50. Match: A Explosion -25, B 0. Setelah: A = 35, B = 50. B di atas A, tetapi `delta[B]` = 0. Tidak ada Overtaken. A tetap 35.
- Sebelum: A = -10, B = -20. Match: B +30. Setelah: A = -10, B = 10. B menyalip A, tetapi A negatif. A tetap -10.
- Match 1: semua 0 di awal, kriteria 1 sampai 3 sama untuk semua. Tidak ada Overtaken di match 1.
- A = 95, B = 90. Match: A +8 menjadi 103, B +25 menjadi 115. B menyalip A, A direset ke 0. B menang (115 lebih besar dari 100).

**Input tidak valid.** Tidak ada.

**Test wajib.** Semua contoh di atas. Tiga pemain tersalip sekaligus. Reset tidak berantai. Dua pemain di atas 100 di match yang sama. Perbandingan peringkat dengan kriteria 2 dan 3.

### 6.12 Wewenang host dan AFK

**Aturan.** Tidak ada aksi otomatis untuk pemain AFK. Tidak ada timer di dalam game. Server menampilkan status terhubung atau terputus per pemain. Seorang pemain terhubung jika sesinya punya minimal 1 koneksi SSE terbuka. Wewenang host (hanya host):

- **Lewati giliran** (`turn_skipped`): hanya pada fase `draw` pemain yang sedang giliran. Tidak ada Draw dan Discard, Hand tidak berubah, `turn.number` bertambah 1, giliran pindah ke kursi berikutnya. Host tidak bisa melewati giliran kursinya sendiri. Jika fase `arrange`, ditolak `skip_wrong_phase`.
- **Lepas kursi** (`seat_released`): hanya untuk kursi yang terputus. Hand, Table, dan pending tetap. Kursi menunggu diklaim.
- **Klaim kursi** (`seat_claimed`): sesi yang tidak punya kursi di game dapat mengklaim kursi yang dilepas (nama kursi tidak berubah). Sesi pertama yang mengklaim mendapatkannya.
- **Batalkan game** (`game_cancelled`): game ditandai batal tanpa pemenang dan diarsipkan.
- **Match berikutnya** dan **Kembali ke ruang tunggu**.
- Tidak ada kick di tengah game.

Di ruang tunggu: pemain yang tidak punya koneksi lebih dari `LOBBY_DISCONNECT_MS` dihapus dari daftar otomatis. Host bisa kick kapan saja di ruang tunggu.

**Benar.** Kursi 2 terputus, giliran kursi 2 fase `draw`: host melewati. Kursi 2 terputus, cookie hilang: host melepas kursi, sesi baru mengklaim, lalu melanjutkan di fase yang sama.

**Salah.** Host melewati giliran sendiri. Host melewati saat fase `arrange`. Host melepas kursi yang masih terhubung (`seat_connected`). Sesi yang sudah punya kursi mengklaim kursi lain (`already_seated`).

**Input tidak valid.** Non-host: `not_host`. Kode lain sesuai bagian 8.4.

**Test wajib.** Semua contoh di atas. Dengan jam palsu dimajukan 1 jam di tengah game, tidak ada event yang ditambahkan ke log.

### 6.13 Sesi, nama, ruang tunggu

**Aturan.** Satu cookie sesi sama dengan satu pemain. Beda sesi sama dengan beda pemain. Nama sesuai 5.6. Satu room berisi satu game pada satu waktu. Banyak room boleh berjalan bersamaan dan masing-masing independen. Maksimal 4 pemain per room. Pemain ke-5 ditolak. Saat game berjalan, sesi tanpa kursi tidak bisa join (hanya bisa mengklaim kursi yang dilepas). Host dipilih lewat kunci (F2) dan tidak harus punya kursi. Urutan kursi mengikuti urutan join di ruang tunggu. Game dimulai oleh host dengan tombol Mulai jika ruang tunggu berisi 3 atau 4 pemain dan semuanya Siap. Setelah game selesai atau dibatalkan, pemain yang masih terhubung kembali ke ruang tunggu dengan status belum Siap.

**Benar.** Nama `Ayu`, `Ayu 🙂`, `<b>x</b>` (ditampilkan sebagai teks literal), nama tepat 20 karakter, `  Budi  ` (menjadi `Budi`).

**Salah.** Nama kosong atau hanya spasi. Nama 21 karakter. Nama `budi` ketika `Budi` sudah ada. Nama berisi karakter kontrol.

**Input tidak valid.** `invalid_name`, `name_taken`, `room_full`, `game_in_progress`.

**Test wajib.** Contoh di atas. Dua join dari sesi yang sama menghasilkan satu pemain. Hapus otomatis setelah 30 detik terputus (jam palsu).

### 6.14 Mode permainan (Mudah dan Sulit)

**Aturan.** Pembuat room memilih mode saat membuat room, `Mudah` atau `Sulit`. Mode berlaku untuk seluruh permainan di room itu. Mudah memakai aturan 6.1 sampai 6.13. Sulit menambah aturan berikut:

1. Tiap match, satu angka dipilih acak dari 13 angka. Keempat kartu angka itu (♠ ♥ ♦ ♣) di deck diganti joker J1–J4, sehingga tidak ada kartu asli angka itu di match tersebut. Pemetaan joker ditampilkan kepada pemain. Joker tidak terdobel dengan kartu aslinya. Joker menggantikan kartu apa pun di combo. Poin combo dihitung dari kartu pengganti yang poinnya paling tinggi.
2. Ambil dari Buangan hanya kartu paling atas: maksimal 7 kartu (4 pemain) atau 9 kartu (3 pemain). Target yang lebih dalam ditolak `too_deep`.
3. Joker yang masih di Hand saat match berakhir kena -25 per joker. Berlaku di semua akhir match kecuali Explosion.
4. Membuang joker kena -25 dan permainan lanjut. Joker yang dibuang menjadi kartu yang diwakilinya pada match itu di Buangan. Membuang joker tidak pernah menang Ceki.
5. Joker sebagai Finisher bernilai 25.
6. Joker tidak bisa diambil dari Buangan. Setelah dibuang, joker menjadi kartu yang diwakilinya pada match itu untuk semua aturan.
7. Finisher udara: Ceki yang ditutup pada giliran ketika pemain mengambil kartu dari Deck (bukan dari Buangan). Hanya Finisher yang mendapat poin. Pemain lain bernilai 0, dan Trap tidak berlaku (bernilai 0 untuk semua).

**Benar.** Di mode Sulit, `J1 7♠ 9♠` membentuk Seri (J1 sebagai 8♠, dengan asumsi J1 mewakili 8♠ di match itu). Ambil dari Buangan dengan Target di urutan ke-7 dari atas (4 pemain) diterima. Tutup dengan Joker sebagai Finisher mendapat 25 poin.

**Salah.** Joker tanpa kartu pengganti yang sah (`J1 2♥ A♣`) tidak membentuk combo. Ambil dari Buangan di luar batas kartu teratas. Membuang joker sebagai penutup Ceki.

**Input tidak valid.** `too_deep` (Target lebih dalam dari batas). Kode error lain sama dengan Mudah. Mode yang tidak dikenal ditolak `bad_request`.

**Catatan.** Penalti Explosion menggantikan semua poin match, termasuk penalti joker. Penalti joker yang dibuang juga tidak dihitung pada Explosion.

**Test wajib.** `src/engine/hard-mode.test.ts` (joker sebagai pengganti, poin, penalti, batas Buangan, joker dibuang, finisher udara, joker sebagai Finisher). `src/shared/constants.test.ts` (aturan tiap mode). `src/server/app.test.ts` (mode disimpan, mode tak dikenal ditolak, deck room sulit memakai joker dan dimuat ulang).

## 7. Fitur dan acceptance criteria

### F1. Ruang tunggu dan identitas (Wajib)

1. Membuka `/` tanpa cookie membuat cookie `ceki_sid` dengan atribut di 5.6 dan menampilkan form nama.
2. Join dengan nama valid menambah pemain ke ruang tunggu. Nama tidak valid ditolak dengan `invalid_name` atau `name_taken`.
3. Pemain ke-5 ditolak `room_full`. Saat game berjalan, sesi tanpa kursi ditolak `game_in_progress`.
4. Sesi yang sama join dua kali tetap satu pemain.
5. Tombol Siap dan Batal siap bergantian. Semua pemain melihat nama, status Siap, dan status koneksi tiap pemain.
6. Sesi tanpa koneksi lebih dari `LOBBY_DISCONNECT_MS` dihapus dari ruang tunggu dan melihat form nama saat kembali.
7. Sesi yang tersambung kembali sebelum batas tetap di ruang tunggu.
8. Dua tab dengan cookie sama adalah satu pemain, dan kedua tab menerima view yang sama.
9. Jendela privat (cookie berbeda) adalah pemain berbeda.
10. Nama berisi `<b>x</b>` tampil sebagai teks literal di semua layar.

### F2. Host (Wajib)

1. Saat room dibuat, server mengembalikan kunci host 128 bit (32 hex) untuk room itu. Kunci hanya dikirim sekali ke pembuat room.
2. Membuka `/r/<kode>?host=<kunci benar>` menandai sesi sebagai host room itu. Kunci salah, atau kunci room lain, ditolak `bad_host_key` dan sesi tetap non-host.
3. Hanya satu host per room. Klaim baru menggantikan host lama.
3a. Host dapat menghapus room (`DELETE /api/rooms/:code`). Penghapusan tidak bisa dibatalkan, sehingga UI meminta konfirmasi dua langkah. Pemain lain yang masih terhubung diarahkan ke halaman depan dengan pesan "Room dihapus host".
4. Setelah klaim, query `host` dihapus dari address bar klien.
5. Kunci tidak pernah muncul di view, log game, atau respons API lain.
6. Aksi host yang dipanggil non-host ditolak `not_host`.
7. Host tidak wajib punya kursi.
8. Host dapat kick pemain di ruang tunggu. Pemain yang di-kick melihat form nama dengan pesan.
9. Tombol Mulai aktif hanya untuk host dan hanya jika ruang tunggu berisi 3 atau 4 pemain yang semuanya Siap. Selain itu `bad_player_count` atau `not_all_ready`.

### F3. Memulai game dan membagi kartu (Wajib)

1. Mulai membuat file game dan event `match_started` pertama. Kursi mengikuti urutan join.
2. 4 pemain: 7 kartu per pemain, Deck 24. 3 pemain: 9 kartu, Deck 25. Discard kosong.
3. 52 kartu unik tersebar tanpa duplikat.
4. Match 1 dimulai kursi 0. Match berikutnya dimulai pemain peringkat tertinggi (6.11).
5. Pengocokan memakai `crypto.randomInt`. Pemakaian `Math.random` di `src/engine` dan `src/server` dilarang aturan lint.
6. Fase ruang berubah ke `in_game`. Join baru ditolak.
7. Di mode test, urutan deck bisa disuntikkan lewat dependensi, bukan lewat env produksi (`TCEKI_SEED` hanya dibaca bila `NODE_ENV=test`).

### F4. Giliran dan Draw dari Deck (Wajib)

1. Hanya pemain yang gilirannya dapat melakukan aksi permainan. Aksi pemain lain ditolak `not_your_turn`.
2. Draw dari Deck memindahkan kartu teratas Deck ke Hand pemain dan mengubah fase ke `arrange`.
3. Draw saat Deck kosong ditolak `deck_empty`.
4. Setelah Discard, giliran pindah ke kursi berikutnya (kursi + 1 modulo jumlah pemain) dan `turn.number` naik 1.
5. Aksi di fase salah (Discard sebelum Draw, Draw dua kali) ditolak `wrong_phase`.

### F5. Draw dari Discard (Wajib)

1. Sebelum `turn.number` lebih besar dari jumlah pemain, ambil dari Discard ditolak `too_early`.
2. Target tidak ada di Discard: `unknown_target`. Tidak ada Jago: `no_jago`. Reel tanpa Seri aktif (selain Ace ke-4): `reel_needs_seri`.
3. Berhasil: target dan semua kartu di atasnya masuk Hand, Discard terpotong tepat di bawah target.
4. Server menolak atau menerima murni lewat aturan 6.4. Klien tidak menandai kartu Discard mana yang bisa diambil.
5. Hand awal turn disimpan untuk penghitungan pasangan Jago dan penguncian.

### F6. Menyusun Table (Wajib)

1. `table_set` dengan groups valid mengganti pending dan Hand sesuai 6.5. Berlaku di fase `draw` dan `arrange`.
2. `table_set` yang tidak valid ditolak dengan kode yang tepat dan tidak mengubah state.
3. `table_set` dengan `[]` mengembalikan semua kartu pending ke Hand.
4. Pending langsung tampil ke semua pemain.
5. Setelah Discard, pending final dan tidak bisa diubah. `table_set` yang memakai kartu final ditolak `card_not_available`.
6. Pada turn yang mengambil dari Discard, Discard yang melanggar penguncian ditolak `lock_violated`.

### F7. Discard dan Explosion (Wajib)

1. Discard memindahkan 1 kartu dari Hand (bukan dari pending atau Table) ke atas Discard. Kartu yang bukan di Hand: `card_not_in_hand`. Hand kosong: `no_card_to_discard`.
2. Setelah Discard berjalan berurutan: validasi penguncian, penguncian pending menjadi Table final, cek Explosion, cek Ceki win, hitung ulang status Ceki, giliran berikutnya, cek Deck habis.
3. Tidak ada peringatan Explosion di API atau UI sebelum Discard.
4. Explosion mengakhiri match dan skornya sesuai 6.9.

### F8. Status Ceki dan Trap (Wajib)

1. Status Ceki per kursi tampil publik. Hilang otomatis ketika tidak berlaku lagi.
2. Server tidak mengirim K(pemain) ke klien mana pun, termasuk pemain itu sendiri.
3. Trap tercatat sesuai 6.7. Layar hasil match menampilkan baris Trap bila ada.
4. Tidak ada tombol klaim Ceki di UI.

### F9. Akhir match dan skor (Wajib)

1. Match berakhir sesuai 6.8. Layar hasil menampilkan penyebab, Hand semua pemain (terbuka hanya di layar hasil), rincian skor per pemain (Combo, Finisher, Unmatched, Trap, Explosion, total match), dan total game.
2. Skor dihitung ulang dari log. Setelah server restart, skor sama.
3. Hand semua pemain tidak pernah dikirim ke klien sebelum match berakhir.

### F10. Peringkat, Overtaken, akhir game (Wajib)

1. Layar hasil menampilkan peringkat setelah match, dan pemain yang direset karena Overtaken diberi label.
2. Aturan 6.11 dipenuhi pada setiap match.
3. Game selesai ketika total tertinggi sama dengan atau lebih besar dari `TARGET_SCORE`. Layar akhir menampilkan pemenang dan peringkat akhir.
4. Host menekan Kembali ke ruang tunggu untuk mengarsipkan game dan mengosongkan ruang.

### F11. Kendali host saat AFK (Wajib)

1. Setiap kursi menampilkan status terhubung atau terputus ke semua pemain.
2. Lewati giliran, Lepas kursi, Klaim kursi, dan Batalkan game berperilaku sesuai 6.12 dan ditulis sebagai event.
3. Tidak ada aksi otomatis: dengan jam palsu dimajukan 1 jam di tengah giliran, tidak ada event baru.
4. Pemain yang tersambung kembali dengan cookie yang sama langsung kembali ke kursinya tanpa langkah tambahan (jika kursinya belum dilepas).

### F12. Persistensi dan pemulihan (Wajib)

1. Setelah setiap event yang diterima, file `current.json` sudah berisi event itu sebelum server membalas klien.
2. Penulisan file atomik (tulis ke file sementara di direktori yang sama, lalu rename).
3. Setelah server restart dengan `current.json` valid, game berlanjut: semua Hand, Discard, Table, giliran, dan skor sama persis. Semua pemain berstatus terputus sampai SSE mereka tersambung ulang.
4. Jika `current.json` ada tetapi rusak (JSON terpotong, event tidak dikenal, kartu ganda, aksi yang tidak valid terhadap state), server tidak menimpanya: file di-rename menjadi `current.corrupt-<epoch ms>.json`, peringatan dicetak ke konsol, dan server mulai dengan ruang tunggu kosong.
5. Game selesai atau dibatalkan: `current.json` di-rename ke `archive/<gameId>.json`.
6. Aksi diproses berurutan satu per satu (antrean tunggal) sehingga dua aksi bersamaan tidak membuat state tidak konsisten.
7. Memutar ulang log 10.000 event selesai di bawah 1 detik.

### F13. Informasi tersembunyi (Wajib)

1. Setiap sesi menerima view miliknya. Isi view: Hand sendiri, jumlah kartu Hand pemain lain, Table final dan pending semua pemain, Discard lengkap berurutan, jumlah Deck, giliran, fase, status Ceki per kursi, status koneksi, total game per kursi, nama, `playerId`, dan peran host sendiri.
2. View tidak pernah memuat: Hand pemain lain (kecuali di layar hasil match), urutan Deck, K(pemain), pasangan Jago, `sessionId` siapa pun, kunci host.
3. Test serialisasi: untuk 200 state acak dari simulasi, JSON view pemain A tidak memuat id kartu mana pun yang ada di Hand pemain B, kecuali kartu itu juga ada di tempat publik.
4. Urutan kartu di Hand yang dikirim server tidak mengungkapkan urutan pengambilan (urutan kanonik).

### F14. UI: ruang tunggu, host, hasil, akhir game (Wajib)

1. Ruang tunggu: form nama, daftar pemain dengan status Siap dan koneksi, tombol Siap, dan untuk host tombol Mulai dan tombol Kick per pemain.
2. Sesi yang membuka URL host melihat penanda host. Sesi lain tidak melihat kontrol host.
3. Layar hasil match dan layar akhir game sesuai F9 dan F10. Tombol Match berikutnya, Kembali ke ruang tunggu hanya muncul untuk host.
4. Kontrol host saat game: Lewati giliran (untuk giliran pemain lain yang fase `draw`), Lepas kursi (kursi terputus), Batalkan game.
5. Sesi tanpa kursi saat ada kursi yang dilepas melihat daftar kursi yang bisa diklaim.
6. Semua teks UI berbahasa Indonesia dan diambil dari satu modul `src/client/i18n/id.ts`. Pesan error dipetakan dari kode error.
7. Koneksi SSE putus ditampilkan sebagai banner "Terputus, menyambung ulang" dan tersambung otomatis tanpa tindakan pemain.

### F15. UI: meja permainan (Wajib)

1. Satu layar menampilkan: Hand sendiri, Table final dan pending semua pemain, Discard lengkap berurutan (kartu teratas jelas), jumlah Deck, kursi dengan nama, jumlah kartu, tanda giliran, badge Ceki, status koneksi, dan total game.
2. Pemain menyusun urutan Hand sendiri dengan drag and drop dan juga lewat keyboard. Secara default aplikasi tidak mengurutkan, mengelompokkan, atau memberi petunjuk apa pun pada Hand. Kartu baru ditambahkan di ujung kanan. Urutan tersimpan di penyimpanan browser per game sehingga tidak hilang saat refresh (**Sebaiknya**). Pemain dapat menyalakan **Urutkan otomatis** (default mati, disimpan per browser): Hand diurutkan per jenis (sekop, hati, wajik, keriting), lalu per nomor. Ini hanya tampilan dan tidak memengaruhi aturan atau skor. Saat aktif, seret-atur dan Alt+panah dinonaktifkan.
3. Aksi giliran: **Ambil dari Deck**, **Ambil dari Discard** (pilih kartu target di Discard), **Turunkan** (membentuk group dari kartu Hand terpilih lalu mengirim `table_set`), **Tarik kembali** (kembalikan group pending ke Hand), **Buang** (pilih 1 kartu).
4. Tidak ada elemen yang menandai kartu Discard yang bisa diambil, tidak ada indikator Jago, dan tidak ada peringatan Explosion.
5. Pesan error server tampil dalam bahasa Indonesia dekat aksi yang gagal, dan hilang saat aksi berikutnya.
6. Pada layar 1280 px lebar, semua elemen di butir 1 terlihat tanpa scroll horizontal. Scroll vertikal hanya boleh untuk Discard yang panjang.

### F17. Tampilan mobile (Sebaiknya)

1. Pada lebar 360 px sampai 430 px (ponsel), semua layar bisa dipakai tanpa scroll horizontal.
2. Semua tombol dan kontrol yang bisa ditekan berukuran minimal 44 x 44 px.
3. Hand sendiri tetap besar dan mudah ditekan. Jika tidak muat dalam satu baris, Hand bisa digeser horizontal, dan setiap kartu tetap terlihat rank dan suit-nya.
4. Meja (Table semua pemain, Discard, Deck) tersusun vertikal di ponsel. Urutan informasi sama dengan tampilan desktop.
5. Kontrol host (Lewati giliran, Lepas kursi, Batalkan game) tetap dipisahkan dari aksi pemain, dengan jarak yang cukup agar tidak tertekan tidak sengaja.
6. Semua fitur F1 sampai F16 tetap berfungsi di ponsel. Tidak ada fitur yang hanya tersedia di desktop.

**Test wajib.** Pemeriksaan lebar layar 360 px pada layar lobi, meja, dan hasil dilakukan secara manual oleh pemilik, dan dicatat di `PROGRESS.md`. Tidak ada test otomatis untuk tata letak.

### F18. Chat dan emoji reaksi (Sebaiknya)

1. Semua orang yang membuka room, pemain maupun penonton, bisa melihat dan mengirim pesan chat teks dan emoji reaksi.
2. Pesan chat terdiri dari 1 sampai 200 karakter setelah spasi di ujung dipangkas. Pesan kosong ditolak dengan pesan error bahasa Indonesia. Nama pengirim adalah nama pemain. Penonton ditampilkan sebagai "Penonton".
3. Riwayat chat berisi 50 pesan terakhir per room. Riwayat hanya disimpan di memori server, tidak ditulis ke file, dan hilang saat server berhenti. Klien yang baru tersambung menerima riwayat ini.
4. Emoji reaksi memakai pilihan tetap: 👍 😂 😮 😡 👏 🔥. Reaksi tampil sekitar 3 detik di layar semua orang di room, lalu hilang. Reaksi tidak disimpan.
5. Batas kirim: satu pesan atau satu reaksi per detik per sesi. Kiriman yang melewati batas ditolak dengan pesan error bahasa Indonesia.
6. Chat dan reaksi tidak memengaruhi state permainan, skor, atau log event. Tidak ada data yang dikirim ke luar server.

## 8. Arsitektur dan stack

### 8.1 Pilihan

| Pilihan | Alasan |
|---|---|
| Node.js LTS, minimal 22.12.0 (syarat Vitest), ditulis di engines pada package.json, TypeScript strict, npm | Satu bahasa untuk engine, server, dan klien. Mudah dijalankan satu perintah. |
| Fastify 5 untuk server | Populer, routing sederhana, `inject` memudahkan test tanpa membuka port. |
| SSE (server ke klien) dan POST JSON (klien ke server) | Lebih sederhana dari WebSocket, auto-reconnect bawaan `EventSource`, lewat tunnel cloudflared tanpa konfigurasi tambahan. |
| React 18 dan Vite untuk klien | Populer, build statis yang disajikan server. |
| CSS biasa dengan token variabel CSS | Tanpa framework CSS. Sesuai `STYLE.md`. |
| Vitest | Test runner standar untuk TypeScript dan Vite. |
| ESLint dengan typescript-eslint | Lint standar. |
| Paket font `@fontsource/*` | Font dibundel lokal, tanpa permintaan ke luar. |
| JSON di file untuk data | Terbaca manusia dan bisa di-git. Tidak butuh database. |

Dependensi runtime dijaga seminimal mungkin: `fastify`, `react`, `react-dom`, paket font. Dependensi baru wajib dicatat di `DECISIONS.md`.

### 8.2 Struktur repo

```
PRD.md  STYLE.md  AGENTS.md  WORKFLOW.md  DECISIONS.md  PROGRESS.md
package.json  tsconfig*.json  vite.config.ts  eslint config
src/
  shared/   constants.ts, types.ts (tipe kartu, event, view, kode error)
  engine/   cards.ts, combos.ts, jago.ts, ceki.ts, grouping.ts, scoring.ts,
            match.ts, game.ts (peringkat, Overtaken), reducer.ts, views.ts
  server/   main.ts, app.ts, lobby.ts, store.ts, sse.ts, host.ts
  client/   main.tsx, App.tsx, i18n/id.ts, styles/tokens.css, components/
fixtures/
scripts/    check-offline.ts, smoke.ts
data/       (di .gitignore)
```

Test berada di sebelah modul (`*.test.ts`). `src/engine` tidak boleh meng-import `fastify`, `react`, `node:fs`, atau `node:http` (aturan lint `no-restricted-imports`).

### 8.3 Script (jalankan dari root repo)

| Script | Fungsi |
|---|---|
| `npm run dev` | Satu perintah menjalankan server dan klien dengan hot reload di `http://127.0.0.1:8787`. Agent boleh memakai Vite dalam mode middleware atau dua proses, dan mencatat pilihannya di `DECISIONS.md`. |
| `npm run build` | Membangun klien ke `dist/client` dan server ke `dist/server`. |
| `npm start` | Menjalankan hasil build. Server bind ke IP IPv4 `CEKI_BIND_HOST` (default `127.0.0.1`) pada port `PORT` (default `DEFAULT_PORT`), menyajikan klien, mencetak URL host. Nilai wildcard `0.0.0.0` ditolak. |
| `npm test` | Semua test (unit, integrasi, simulasi, smoke). |
| `npm run typecheck` | `tsc --noEmit` untuk server dan klien. |
| `npm run lint` | ESLint. |

Untuk akses melalui NPM Docker, set `CEKI_BIND_HOST` ke IP gateway host pada Docker network bersama NPM (saat ini `172.21.0.1`) dan set upstream NPM ke alamat/port yang sama. Jangan bind ke `0.0.0.0`; development tetap loopback. Cloudflared dan NPM tetap dikelola di luar aplikasi.

### 8.4 API

Semua endpoint di bawah `/api`, JSON. Endpoint yang berkaitan dengan game atau lobby (tabel di bawah, kecuali `POST /api/rooms`, `GET /api/rooms/:code`, dan `DELETE /api/rooms/:code`) berada di bawah `/api/rooms/:code/`, misalnya `/api/rooms/:code/lobby/join`. Batas body `BODY_LIMIT_BYTES`. Respons sukses `200` dengan `{ ok: true }`. Respons error `4xx` dengan `{ error: { code } }`. Sesi dikenali dari cookie.

| Metode dan path | Siapa | Body | Efek |
|---|---|---|---|
| `POST /api/rooms` | semua | | Membuat room. Respons `{roomCode, hostKey}`. Kunci host hanya dikirim sekali. |
| `GET /api/rooms/:code` | semua | | Mengecek room ada. Respons tidak berisi kunci. Room tidak ada: `room_not_found`. |
| `DELETE /api/rooms/:code` | host | | Menghapus room. Non-host: `not_host`. |
| `GET /api/rooms/:code/events` | semua | | Aliran SSE per room. Mengirim view lengkap milik sesi saat tersambung dan setiap ada perubahan. Komentar heartbeat tiap `SSE_HEARTBEAT_MS`. Tanpa kompresi, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`. |
| `POST /api/host/claim` | semua | `{key}` | Menjadikan sesi host jika kunci benar. |
| `POST /api/lobby/join` | semua | `{name}` | Masuk ruang tunggu. |
| `POST /api/lobby/leave` | pemain lobby | | Keluar. |
| `POST /api/lobby/ready` | pemain lobby | `{ready}` | Ubah status Siap. |
| `POST /api/lobby/kick` | host | `{playerId}` | Mengeluarkan pemain dari ruang tunggu. |
| `POST /api/game/start` | host | | Memulai game. |
| `POST /api/game/action` | pemain | `{type, ...}` | Aksi giliran: `draw_deck`, `draw_discard` (`target`), `table_set` (`groups`), `discard` (`card`). |
| `POST /api/game/next-match` | host | | Memulai match berikutnya. |
| `POST /api/game/back-to-lobby` | host | | Mengarsipkan game selesai dan mengosongkan ruang. |
| `POST /api/host/skip` | host | | Lewati giliran. |
| `POST /api/host/release-seat` | host | `{seat}` | Lepas kursi terputus. |
| `POST /api/host/cancel` | host | | Batalkan game. |
| `POST /api/game/claim-seat` | sesi tanpa kursi | `{seat}` | Klaim kursi yang dilepas. |
| `POST /api/rooms/:code/chat` | semua | `{text}` | Kirim pesan chat (F18). |
| `POST /api/rooms/:code/reaction` | semua | `{emoji}` | Kirim emoji reaksi (F18). |

Nama path boleh disesuaikan agent selama dicatat di `DECISIONS.md`.

Kode error: `room_not_found`, `invalid_name`, `name_taken`, `room_full`, `game_in_progress`, `not_in_lobby`, `not_host`, `bad_host_key`, `bad_player_count`, `not_all_ready`, `no_game`, `not_your_turn`, `wrong_phase`, `deck_empty`, `too_early`, `no_jago`, `reel_needs_seri`, `unknown_target`, `invalid_card`, `invalid_combo`, `card_not_available`, `lock_violated`, `card_not_in_hand`, `no_card_to_discard`, `skip_wrong_phase`, `seat_connected`, `seat_not_released`, `already_seated`, `bad_request`, `chat_empty`, `chat_too_long`, `too_fast`, `invalid_emoji`, `hand_not_grouped`, `not_ceki`, `too_deep`.

### 8.5 Penyimpanan

- `<dataDir>/rooms/<roomCode>.json`: room berisi game berjalan (5.3). `<dataDir>/current.json`: format lama, dibaca sebagai room `LEGACY`. `<dataDir>/archive/<gameId>.json`: game selesai atau dibatalkan. `<dataDir>/current.corrupt-<epoch ms>.json`: file rusak yang dipindahkan (F12).
- `sessionId` yang tersimpan di file game dipakai untuk memulihkan kursi setelah restart.
- File log memuat urutan deck, sehingga host secara teknis dapat melihat semua kartu bila membuka file. Ini tidak diatasi di v1.
- Klien menyimpan urutan Hand di penyimpanan browser (F15). Tidak ada data permainan lain di sisi klien.

### 8.6 Strategi test

- **Unit:** semua modul `src/engine` (6.1 sampai 6.11), dengan contoh di bagian 6 sebagai kasus uji.
- **Simulasi:** pemain acak yang hanya memilih aksi legal (pembantu test, bukan fitur produk). Seed tetap, minimal 200 game per jalankan, untuk 3 dan 4 pemain. Memeriksa invarian: 52 kartu tepat satu tempat, setiap game berakhir, skor yang diturunkan dari log sama dengan skor yang dihitung bertahap, view tidak membocorkan.
- **Integrasi server:** `fastify.inject` untuk F1 sampai F3 dan F11 sampai F13, dengan jam palsu, direktori data sementara, dan suntikan urutan deck.
- **Smoke end-to-end:** `scripts/smoke.ts` menjalankan server pada port acak dan direktori sementara, membuka 3 klien HTTP dan SSE yang memainkan satu game sampai selesai dengan deck tersuntik, lalu memeriksa hasil.
- **Offline:** `scripts/check-offline.ts` memindai `dist/client` dan gagal bila ada URL `http://` atau `https://` ke host eksternal, dengan dua pengecualian yang ditulis eksplisit di skrip: URL namespace standar (misal `http://www.w3.org/...`) dan teks pesan error bawaan React yang berawalan `https://react.dev/errors/`. Pengecualian kedua hanya berlaku untuk teks di dalam bundle, bukan untuk request apa pun: `fetch`, XHR, `import`, `<script src>`, `<link href>`, dan `url(...)` ke host eksternal tetap membuat pemeriksaan gagal. Skrip memeriksa default loopback serta penggunaan `CEKI_BIND_HOST` tervalidasi di production; wildcard tidak diperbolehkan.
- Test tidak boleh menyentuh direktori data asli.

## 9. Non-fungsional

- **Skala:** satu game, 3 sampai 4 pemain, maksimal 8 koneksi SSE terbuka (termasuk tab ganda). Log sampai 10.000 event.
- **Performa:** dari POST aksi diterima sampai view baru terkirim ke semua pemain di bawah 200 ms pada laptop pemilik. Memutar ulang 10.000 event di bawah 1 detik. Pengelompokan Hand 9 kartu di bawah 50 ms.
- **Tanpa jaringan keluar saat runtime:** server tidak melakukan request ke luar. Klien hanya meminta ke asal yang sama. Font dan aset dibundel lokal. Header `Content-Security-Policy` membatasi sumber ke `'self'` (pengecualian yang dibutuhkan React atau Vite dicatat di `DECISIONS.md`).
- **Keamanan dasar:** cookie sesi sesuai 5.6. Body JSON divalidasi bentuknya dan dibatasi ukurannya. Nama pemain tidak pernah dirender sebagai HTML mentah. Server default bind ke `127.0.0.1`; bila memakai NPM Docker, server bind hanya ke IP gateway bridge host yang spesifik dan tidak ke wildcard. Akses publik masuk melalui NPM/tunnel. v1 tidak memiliki login; siapa pun yang mengetahui domain dapat mencoba bergabung, sehingga pemilik hanya membagikannya kepada pemain yang diinginkan dan tidak membagikan URL host berkunci.
- **Aksesibilitas dasar:** semua aksi bisa dilakukan dengan keyboard. Fokus keyboard selalu terlihat. Status penting (giliran, Ceki, terhubung atau terputus, ada kesalahan) tidak hanya dibedakan warna. Pengumuman giliran dan hasil lewat region `aria-live` (**Sebaiknya**).
- **Bahasa UI:** Indonesia. Kode, nama file, dan commit dalam bahasa Inggris.
- **Perangkat:** target utama laptop atau desktop dengan lebar 1280 px ke atas, peramban evergreen terbaru (Chrome, Firefox, Safari). Layar sempit didukung mulai lebar 360 px. Pada lebar di bawah 720 px, tata letak berpindah ke satu kolom (lihat F17).

## 10. Milestone

Satu sesi agent mengerjakan satu milestone.

**M0. Scaffold.**
Repo, `package.json`, TypeScript strict, Vite, Fastify, Vitest, ESLint, struktur folder 8.2, `src/shared/constants.ts` lengkap (5.2), `.gitignore` (`data/`, `dist/`, `node_modules/`), `DECISIONS.md`, `PROGRESS.md`. Aturan lint: larang `Math.random` di `src/engine` dan `src/server`; larang impor `fastify`, `react`, `node:fs`, `node:http` di `src/engine`.
**Selesai:** `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` semuanya lulus. Tanpa `CEKI_BIND_HOST`, `npm start` melayani halaman placeholder di `http://127.0.0.1:8787`; bind default loopback diperiksa oleh test.

**M1. Logika inti murni, bagian kartu dan combo.**
`cards.ts`, `combos.ts`, `jago.ts`, `ceki.ts`, `grouping.ts` sesuai 6.1 sampai 6.4, 6.7 (bagian Ceki), dan 6.10. Fixture A dan B (lampiran).
**Selesai:** semua contoh benar dan salah di 6.1, 6.2, 6.3, 6.4, 6.7 (Ceki), dan 6.10 ada sebagai test dan lulus. `src/engine` tidak mengimpor modul terlarang. Pengelompokan Hand 9 kartu di bawah 50 ms (test).

**M2. Mesin match dan game (murni).**
`match.ts`, `scoring.ts`, `game.ts`, `reducer.ts`, `views.ts`: aksi `draw_deck`, `draw_discard`, `table_set`, `discard`, event host, Explosion, Trap, Deck habis, Ceki win, skor 6.9, peringkat dan Overtaken 6.11, serta fungsi view yang menyaring informasi tersembunyi. Fixture C.
**Selesai:** semua contoh di 6.5, 6.6, 6.8, 6.9, 6.11 ada sebagai test dan lulus. Simulasi 200 game seed tetap untuk 3 dan 4 pemain lulus (52 kartu satu tempat, game berakhir, skor dari log sama dengan skor bertahap). Test serialisasi view 200 state acak lulus (F13 butir 3). Mengubah `rules` (misal `TARGET_SCORE = 10`) mengubah hasil sesuai harapan.

**M3. Penyimpanan, server, ruang tunggu, host, SSE.**
`store.ts` (penulisan atomik, pemulihan, file rusak, arsip), `lobby.ts`, `host.ts`, `sse.ts`, `app.ts`, `main.ts`, seluruh API 8.4. Fixture D.
**Selesai:** test integrasi untuk F1, F2, F3, F11, F12, F13 lulus: join dan penolakan, kunci host, mulai game, aksi lewat API, lewati giliran, lepas dan klaim kursi, batalkan, restart memulihkan game yang sama, file rusak dipindahkan, jam palsu 1 jam tidak menambah event, view tidak membocorkan. Satu test membuka koneksi SSE sungguhan dan menerima pembaruan.

**M4. UI dasar dan ruang tunggu.**
Token visual satu tempat, modul `i18n/id.ts`, hook SSE dengan sambung ulang, klaim host dari URL, F14 butir 1, 2, 6, 7. **Panggil skill desain di awal milestone ini** (lihat `WORKFLOW.md`).
**Selesai:** `npm run build` lulus. Tiga sampai empat pemain dari sesi/peramban terpisah dapat join dan menekan Siap; host dapat memulai game saat semua siap (diperiksa oleh `scripts/smoke.ts` bagian ruang tunggu). Pemilik memverifikasi tampilan secara manual. Fungsi pembantu UI yang bersifat logika (pemetaan kode error ke teks, penyimpanan urutan Hand) punya unit test.

**M5. UI meja permainan inti.**
F15: Hand dengan reorder (drag dan keyboard), Table dan pending semua pemain, Discard, Deck, giliran, aksi Ambil dari Deck, Ambil dari Discard, Turunkan, Tarik kembali, Buang. **Panggil skill desain di awal milestone ini.**
**Selesai:** tiga peramban dapat memainkan match dari pembagian sampai Discard berulang, termasuk ambil dari Discard dengan penguncian dan Explosion. Test unit untuk logika penyusunan group dan pemetaan error lulus. Semua butir F15 dapat dicek manual pemilik.

**M6. UI Ceki, hasil, host saat AFK, akhir game.**
Badge Ceki dan status koneksi, layar hasil match (F9, F10), layar akhir game, kontrol host (Lewati, Lepas kursi, Klaim kursi, Batalkan, Match berikutnya, Kembali ke ruang tunggu), banner koneksi putus.
**Selesai:** satu game penuh dapat dimainkan dari ruang tunggu sampai layar akhir dan kembali ke ruang tunggu, dengan satu AFK yang ditangani host. Semua butir F14 terpenuhi.

**M7. Konsistensi, polish, smoke end-to-end.**
`scripts/smoke.ts` lengkap, `scripts/check-offline.ts`, perbaikan konsistensi teks UI, `prefers-reduced-motion`, aksesibilitas dasar, pemeriksaan batas `STYLE.md`, pembersihan kode.
**Selesai:** `npm run typecheck`, `lint`, `test` (termasuk smoke 3 klien sampai game selesai dan offline check) lulus. Audit (Prompt 2 di `WORKFLOW.md`) tidak menyisakan temuan serius. Definisi selesai v1 (bagian 11) terpenuhi.

## 11. Definisi selesai v1

1. Semua milestone M0 sampai M7 berstatus selesai di `PROGRESS.md`.
2. `npm run typecheck`, `npm run lint`, dan `npm test` lulus pada sesi terakhir.
3. Tiga sampai empat orang dapat memainkan satu game penuh sampai ada pemenang lewat tunnel.
4. Semua butir F1 sampai F15 yang bertanda Wajib lolos.
5. Menghentikan server di tengah game lalu menjalankannya lagi melanjutkan game yang sama.
6. Tidak ada request jaringan keluar dari server atau klien (diperiksa `check-offline`).
7. Tidak ada fitur dari Non-goals atau "Nanti" yang terbangun.

## 12. Nanti

Tidak boleh dibangun di v1:

- Bot atau pemain komputer.
- Lebih dari satu room atau satu game sekaligus.
- Penonton.
- Chat dan suara.
- Timer giliran, giliran otomatis, atau aksi otomatis untuk AFK.
- Kick di tengah game, pemindahan host, undo.
- Hint Jago atau combo, peringatan Explosion, pengurutan atau pengelompokan Hand otomatis.
- Antarmuka riwayat game, replay, atau statistik.
- Konfigurasi aturan lewat UI.

## 13. Lampiran

### A. Prompt untuk AI lain

Tidak ada. Alur pemilik tidak memakai AI lain.

### B. Fixture yang sengaja berantakan

Semua di `fixtures/`, dibuat oleh agent, dipakai oleh test, dan dikomit.

**Fixture A, `fixtures/cards-messy.json` (dibuat di M1).** Daftar teks kartu dengan hasil yang diharapkan. Valid: `" 10H "`, `"10h"`, `"10♥"`, `"kd"`, `"Kd"`, `" a♠ "`, `"As"`, `"j♦"`. Tidak valid: `"1h"`, `"11s"`, `"10"`, `"h"`, `""`, `"   "`, `"AA"`, `"10x"`, `"Q"`, `"0s"`, `"T♠"`, `"Kdd"`, `"10 h"`. Juga daftar id dengan duplikat untuk menguji penolakan duplikat di `classifyCombo`.

**Fixture B, `fixtures/hands.json` (dibuat di M1).** Kumpulan kasus tepi dengan hasil yang diharapkan, masing-masing berisi Hand, Table final, target, dan hasil: 3♠5♠6♠ dengan target 4♠, 7♠, 2♠; J♥Q♥ dengan target K♥ dan 10♥; 9♠10♠ dengan target 8♠ dan J♠; 3 Ace dengan target Ace ke-4 tanpa Seri aktif; 2 Ace dengan target Ace ke-3 dengan dan tanpa Seri aktif; Reel 4 kartu non-Ace dengan target tanpa Seri aktif; Hand 9 kartu dengan pengelompokan tumpang tindih; Hand yang Ceki dengan K dikurangi kartu di Table pemain lain; Hand Reel tanpa Seri aktif yang tidak Ceki.

**Fixture C, `fixtures/matches/*.json` (dibuat di M2).** Satu file per skenario berisi urutan deck tersuntik, daftar aksi, dan hasil yang diharapkan: (1) Ceki win dengan Trap (contoh 6.7 dan 6.9); (2) Ceki win dengan kartu terakhir Deck sebagai kartu dicari; (3) Explosion setelah mengambil tumpukan Discard besar, dengan pemain lain berisi combo mahal yang tetap 0; (4) Deck habis tanpa target valid di Discard; (5) pengambilan Discard dengan penguncian: susunan benar, susunan melanggar `lock_violated`; (6) Overtaken: empat kasus 6.11 sebagai deret match dengan total yang diharapkan; (7) game yang selesai karena dua pemain melewati 100 di match yang sama.

**Fixture D, `fixtures/games/*.json` (dibuat di M3).** File game utuh untuk menguji pemulihan: (1) game 4 pemain berjalan dengan nama campuran (`  Budi  `, `Ayu 🙂`, `<b>x</b>`, tepat 20 karakter) dan 3 match, termasuk satu giliran dilewati host, satu kursi dilepas lalu diklaim, dan satu pending yang belum final saat file dimuat; (2) game selesai; (3) file rusak: JSON terpotong, event bertipe tidak dikenal, kartu ganda di dua Hand, `discarded` oleh kursi yang bukan gilirannya, `schemaVersion` tidak dikenal. Test memastikan file rusak dipindahkan (F12 butir 4) dan tidak pernah ditimpa.

### C. Kode error dan teks

Daftar kode error ada di 8.4. Teks Indonesia untuk setiap kode berada di `src/client/i18n/id.ts`.
