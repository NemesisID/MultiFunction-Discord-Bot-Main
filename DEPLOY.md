# Deploy Kolega Bot di VPS

**Urutan instalasi** — Siapkan [dashboard VPS](https://github.com/NemesisID/MultiFunction-Discord-Bot-Dashboard/blob/main/DEPLOY.md), jalankan bot di VPS yang sama, lalu uji `/dashboard` dari Discord. Jika Lavalink sudah berjalan, gunakan node tersebut.

| Komponen | Lokasi |
|---|---|
| Bot | `NemesisID/MultiFunction-Discord-Bot-Main`, branch `main` |
| Proses | Node.js 24.17+ · `npm start` · satu instance |
| Data server, favorit dan antrean | `data/kolega.json` di direktori kerja bot |
| Panel web | `https://kolega.example.com`, ganti dengan domain dashboard Anda |

## 1. Siapkan aplikasi Discord

1. Buka [Discord Developer Portal](https://discord.com/developers/applications). Pilih aplikasi Kolega yang sudah ada. Buat aplikasi baru hanya untuk pemasangan pertama.
2. Di **Bot**, siapkan token aplikasi. Jika token lama masih digunakan, jangan meresetnya kecuali memang ingin menggantinya. Simpan token di `.env` bot.
3. Di **Installation**, aktifkan **Guild Install**. Gunakan scope `bot` dan `applications.commands`. Buka tautan instalasi lalu pilih server Anda.
4. Berikan izin sesuai fitur berikut. Jangan memberi Administrator hanya untuk mengatasi error.
5. Untuk uji satu server, aktifkan **Developer Mode** di Discord, klik kanan ikon server, lalu **Copy Server ID**. Nilai ini menjadi `GUILD_ID`.

| Fitur | Izin bot |
|---|---|
| Perintah dan panel | View Channels, Send Messages, Embed Links, Attach Files, Read Message History |
| Voice dan audio | Connect, Speak |
| Ruang sementara | Manage Channels, Manage Roles, Move Members. Pastikan izin kirim dan baca pesan juga berlaku di lobi serta kategori voice |
| Reaction role | Add Reactions, Manage Roles. Posisikan role bot di atas role yang dapat dipilih |
| Webhook promo | Manage Webhooks untuk Kolega dan pengelola di channel tujuan. Mode bot biasa bisa dipakai tanpa izin ini |

Kolega memakai slash command. Message Content Intent tidak diperlukan. Gunakan aplikasi khusus Kolega karena startup mendaftarkan ulang daftar perintah pada cakupan yang dipilih. Lihat [panduan aplikasi Discord](https://docs.discord.com/developers/quick-start/getting-started).

## 2. Jalankan bot dan dashboard di satu VPS

Jika bot sudah berjalan, pertahankan direktori kerja, pengelola proses, volume data dan konfigurasi yang digunakan. Lanjutkan ke langkah 6 untuk memperbarui instalasi lama. Contoh berikut untuk instalasi pertama di Linux dengan Node.js 24.17+. Dashboard berjalan dari repo terpisah, dengan domain HTTPS yang dapat dijangkau dari VPS.

Gunakan akun Linux non-root yang memiliki akses baca ke repo privat. Jalankan dari direktori home.

```bash
cd "$HOME"
git clone git@github.com:NemesisID/MultiFunction-Discord-Bot-Main.git kolega-bot
cd kolega-bot
node -v
npm ci
npm test
cp -n .env.example .env
chmod 600 .env
nano .env
```

## 3. Isi variabel bot

Pisahkan file `.env` bot, dashboard dan Lavalink. Hanya `PUBLIC_URL` dan `BRIDGE_SECRET` yang perlu dicocokkan antara bot dan dashboard.

```dotenv
DISCORD_TOKEN=GANTI_TOKEN_BOT
MUSIC_PLAYBACK_ENABLED=false
YOUTUBE_MUSIC_ENABLED=false
GUILD_ID=GANTI_ID_SERVER
PUBLIC_URL=https://kolega.example.com
BRIDGE_SECRET=GANTI_DENGAN_64_KARAKTER_HEX_DARI_VPS
```

- `DISCORD_TOKEN` wajib. Gunakan token bot, bukan client secret.
- `GUILD_ID` dapat dikosongkan untuk perintah global. Gunakan satu server dahulu agar mudah memeriksa hasil.
- `PUBLIC_URL` dan `BRIDGE_SECRET` harus sama dengan `.env` dashboard. Gunakan origin HTTPS tanpa path, tanpa `/bridge`. Jika dashboard belum dipasang, hilangkan keduanya untuk menjalankan fitur Discord saja.
- Kosongkan `ITAD_KEY` untuk memakai [RSS resmi IsThereAnyDeal](https://isthereanydeal.com/feeds/). Jika sudah punya kunci API aktif, Anda dapat mengisinya. Hapus teks contoh atau kunci kedaluwarsa agar bot kembali ke RSS.
- `MUSIC_PLAYBACK_ENABLED=false` mematikan pemutar voice, termasuk pemulihan sesi 24/7. `YOUTUBE_MUSIC_ENABLED=false` mematikan pencarian dan pemutaran YouTube Music. Jika salah satu sakelar hilang atau nilainya bukan `true`, fitur itu tetap mati. Mulai ulang bot untuk membaca perubahan. Lihat log `Fitur musik` untuk memastikan nilai aktif.
- Semua pemutaran memakai YouTube Music lewat node Lavalink. Tidak ada unggahan file, katalog server, atau rekaman CC0.
- Token, kunci promo, dan rahasia bridge tidak perlu ditambahkan ke Git. Jangan kirim tangkapan layar yang memuat nilainya.

### Konfigurasi Lavalink yang sudah ada

Urutan prioritas ialah **variabel proses → .env → lavalink.env**. Jika bot berjalan langsung di VPS dan node tersedia di loopback host, gunakan pengaturan ini di `.env` bot. Kosongkan `LAVALINK_URL` untuk menonaktifkan node. Ganti sandi yang pernah tersimpan di Git pada node dan konfigurasi bot.

```dotenv
LAVALINK_URL=http://127.0.0.1:2333
LAVALINK_SECURE=false
LAVALINK_PASSWORD=GANTI_DENGAN_SANDI_NODE_YANG_BARU
```

- Dalam container, alamat loopback menunjuk ke container itu sendiri. Gunakan nama layanan di jaringan Docker privat yang sama atau [proxy TLS](https://github.com/NemesisID/MultiFunction-Discord-Bot-Dashboard/blob/main/DEPLOY.md#lavalink) jika diperlukan. Hindari port audio publik.
- `LAVALINK_URL` hanya origin, tanpa `/v4`, `/websocket` atau kredensial. Gunakan `https://` dengan `true`. Pasangan `http://` dan `false` khusus jalur privat tepercaya.
- Pencarian dan pemutaran YouTube Music memerlukan `YOUTUBE_MUSIC_ENABLED=true`. Node harus memuat source plugin YouTube yang mendukung pencarian `ytmsearch`/`ytsearch` dan pemutaran YouTube.
- Tanpa `LAVALINK_URL`, pemutaran tidak tersedia dan `/search` hanya menampilkan tautan pencarian resmi YouTube Music.
- Jangan menyalin sandi node ke `BRIDGE_SECRET`. Mengganti sandi di host tidak otomatis menghapus salinan lama di riwayat Git.

## 4. Jalankan dan uji

Jalankan `npm start` dari direktori bot untuk pemeriksaan awal. Setelah uji, hentikan proses foreground dengan Ctrl+C. Gunakan pengelola proses VPS yang sudah tersedia untuk menjalankan satu instance dengan perintah yang sama dan direktori kerja yang tetap. Simpan `data/kolega.json` di penyimpanan persisten.

| Yang diperiksa | Hasil yang diharapkan |
|---|---|
| Log bot | `Kolega online` dan `Slash command terdaftar` |
| Log audio | `Lavalink terhubung` jika node dan salah satu fitur musik aktif |
| Log dashboard | `Terhubung ke dashboard VPS` di log bot dan `Bot Kolega tersambung` di log dashboard |
| `/bantuan` | Bot membalas di server yang dipilih |
| `/dashboard` | Pengguna dengan Manage Server dapat membuka tautan sekali pakai dalam 90 detik. Sesi berlaku 30 menit |
| `/search judul:piano` | Aktifkan `YOUTUBE_MUSIC_ENABLED=true` untuk hasil YouTube Music jika node mendukung `ytmsearch`/`ytsearch`. Tombol Putar memasukkan lagu ke antrean voice, tombol Buka membuka pemutar resmi |
| `/play judul:piano` | Aktifkan `MUSIC_PLAYBACK_ENABLED=true` dan `YOUTUBE_MUSIC_ENABLED=true`. Masuk voice, lalu periksa panel menampilkan mesin **Lavalink** dengan sumber **YouTube Music**. Periksa `/pause`, `/resume`, `/queue` dan `/stop` |

### Musik YouTube Music di channel pengguna

Aktifkan kedua sakelar musik dan pastikan node Lavalink dengan source plugin YouTube sudah tersambung. Mulai ulang bot, masuk ke voice biasa, lalu coba `/play judul:Mozart piano`. Bot bergabung ke voice pengirim dan memutar hasil pertama. Jika node belum siap atau pencarian kosong, bot mengembalikan pesan tanpa membuka sesi baru.

```dotenv
MUSIC_PLAYBACK_ENABLED=true
YOUTUBE_MUSIC_ENABLED=true
```

Tautan `watch` YouTube atau YouTube Music yang ditempel ke `/play` diputar tanpa pencarian ulang; URL lain ditolak. `/search` menampilkan hasil dan tombol Putar mengantrekan lagu ke sesi yang aktif. Panel menampilkan nama mesin **Lavalink** dan sumber **YouTube Music**. Tombol jeda, lanjut, lewati, ulang dan antrean bekerja selama sesi voice aktif.

Lagu yang disimpan lewat `/favorit` atau `/playlist` menyimpan ID YouTube Music. Lihat [batas playlist dan alur pemulihan](README.md#musik-youtube-music).

### Ruang sementara

Jalankan `/voice setup lobi:Lobi` sekali dengan lobi permanen dalam kategori. Masuk ke lobi dan buka ikon chat pada **ruang yang baru dibuat**. Uji menu pengaturan dan akses. Panel lama di channel teks terpisah bisa dihapus setelah pengujian. Pemilik atau pengelola yang masuk ke ruang bisa memperbarui panel dengan `/voice panel`.

Kolega menyimpan profil ruang per pemilik dan per server di `data/kolega.json`. Pertahankan berkas ini saat memperbarui bot. Nama, batas anggota, bitrate, region, kunci, visibilitas, daftar trust dan block diterapkan lagi saat pemilik membuat ruang lewat lobi. Jika batas bitrate server turun, ruang memakai batas yang tersedia. Profil tetap menyimpan bitrate pilihan. Pengaturan lama dari ruang yang sudah terhapus sebelum pembaruan perlu diatur sekali lagi.

Uji lewat panel, dashboard atau perintah `/voice`. Atur batas dan akses lalu kosongkan ruang. Buat ruang baru melalui lobi dan periksa `/voice info`. Gunakan limit `0`, region `auto`, `unlock`, `show`, `untrust` dan `unblock` untuk membatalkan pilihan. Untuk mengubah trust atau block langsung di Discord, atur **View Channel** dan **Connect** bersama pada izin anggota. Izin role tetap mengikuti lobi. Periksa izin dengan akun anggota biasa.

Ketika pemilik berganti, ruang aktif tetap memakai pengaturan yang sedang berjalan. Kolega hanya menyimpan perubahan berikutnya untuk pemilik baru. Tindakan sekali pakai seperti mengeluarkan anggota, transfer, dan menghapus ruang tidak diulang.

### Role lewat reaksi

1. Siapkan role biasa tanpa izin moderasi, di bawah role Kolega dan pengelola. Pengelola memerlukan Manage Server dan Manage Roles.
2. Jalankan `/autorole tambah channel:#pilih-role emoji:🎮 role:@Gamer`. Jika panel sudah ada, cek `/autorole daftar` lalu `/autorole sinkron channel:#pilih-role`.
3. Gunakan akun anggota yang belum memiliki role tersebut. Tambahkan reaksi biasa dan periksa profil. Biarkan reaksi terpasang saat mengecek `/autorole daftar`. Jika event terlewat, pilih role di menu **Periksa dan sinkronkan role saya**, lalu periksa profil lagi. Lepaskan reaksi dan pastikan role hilang. Sinkronkan ulang sesudah gangguan. Hanya pemberian yang tercatat oleh bot yang dapat dicabut otomatis. Super Reaction tidak dihitung.

### Promo tanpa API key

1. Uji `/promo terbaru region:ID`. RSS mencakup promo terbaru untuk ID/IDR dan US/USD, dengan cache 10 menit. Untuk mencari di luar RSS, gunakan `/promo cari judul:Dave The Diver region:ID toko:steam`. Pilihan `semua` juga memeriksa Steam.
2. Jalankan `/promo atur channel:#promo region:ID diskon:50 menit:60 kirim:webhook`. Bot membuat atau memakai kembali webhook **Kolega Promo** di channel tersebut. Tidak perlu menyalin URL webhook. Gunakan `kirim:bot` untuk pengiriman biasa.
3. Cek `/promo status` dan gunakan `/promo uji` untuk mengirim satu pesan uji. Bot memeriksa feed setiap 15–1440 menit sesuai pengaturan. Seluruh promo baru dalam satu pemeriksaan bisa dibuka per enam hasil. Bot mencatatnya setelah pengiriman berhasil.
4. Satu server memiliki satu aturan. `/promo mati` menghentikan pengiriman. Webhook tetap ada dan dapat dihapus melalui pengaturan Integrations Discord.

### Mencari di katalog toko

Gunakan `/promo cari judul:Resident Evil region:ID toko:semua` atau pilih `steam`, `epic`, `gog`, `humble`, atau `fanatical`. Kolega menanyakan judul ke katalog toko dan menampilkan penawaran yang sedang diskon. Filter judul juga berlaku untuk notifikasi dan dashboard. Tanpa judul, sumber tetap IsThereAnyDeal. Untuk semua toko dan Steam, hasil IsThereAnyDeal melengkapi pencarian langsung. Jika ada ITAD_KEY, API tersebut juga dapat melengkapi pencarian toko lain.

Kolega memakai Steam Store, katalog GOG, [layanan resmi Fanatical](https://www.fanatical.com/for-ai), Epic Games Store dan Humble Store. Harga Indonesia bisa ditagih dalam USD, misalnya di GOG dan Fanatical. Kolega tidak mengonversi USD ke rupiah. Daftar terbatas pada kandidat yang dikembalikan tiap toko. Konfirmasikan harga dan aktivasi saat checkout.

### Cadangan gratis untuk Epic dan Humble

Permintaan katalog dari VPS bisa ditolak dengan HTTP 403. Kolega menyebut toko yang belum berhasil diperiksa. Untuk menambahkan sumber cadangan, ikuti langkah berikut.

1. Buat akun gratis di [API.SH](https://app.api.sh/), verifikasi email dan buat satu kunci khusus Kolega. Gunakan akun gratis tanpa saldo berbayar atau isi ulang otomatis. [Epic](https://api.sh/epic-games-api) dan [Humble](https://api.sh/humble-bundle-api) berbagi kuota 1.000 kredit gratis per bulan saat integrasi ini diuji. Periksa kembali tarif dan kuota sebelum aktivasi.
2. Masukkan `PROMO_APISH_KEY` ke `.env` proses bot di VPS dan mulai ulang bot. Simpan kuncinya hanya di VPS. Biarkan kosong untuk menonaktifkan cadangan.
3. Uji `/promo cari judul:witcher region:ID toko:epic` lalu `toko:humble`. Jika cadangan mengembalikan promo, nama sumber memuat API.SH. Tanpa akses ke kedua sumber, periksa peringatan pada hasil atau `/promo status`.

Cache pencarian berlaku lima menit. Saat cadangan aktif, cache Epic dan Humble berlaku dua jam, termasuk untuk pemantauan otomatis. Satu proses bot membatasi pemakaian cadangan gabungan hingga 900 percobaan selama 31 hari berjalan. Pertahankan berkas `data/promo-credits.json` saat memperbarui bot. Penggunaan akun yang sama oleh aplikasi atau instalasi lain tidak masuk hitungan lokal.

### Menelusuri halaman promo

Gunakan `/promo terbaru` atau `/promo cari`. Jika hasilnya lebih dari enam, tombol **Awal**, **Sebelumnya**, **Berikutnya**, dan **Akhir** muncul di bawah daftar. Pemanggil perintah mengubah halaman pesan asli. Anggota lain dan pembaca notifikasi membuka salinan pribadi. Untuk webhook biasa, Kolega mengirim tombol lewat pesan pendamping di channel yang sama. Pastikan Kolega bisa mengirim pesan di sana.

Pencarian disimpan hingga 30 menit. Notifikasi beberapa halaman terakhir pada setiap server tersimpan di data bot dan tetap bisa dibuka setelah restart. Panel terdahulu tersedia hingga 24 jam selama masih masuk cache 128 panel. Jika tombol kedaluwarsa, jalankan pencarian lagi. Untuk memeriksa promo yang sudah ditandai sebelum pembaruan, gunakan `/promo terbaru` dengan filter yang sama.

## 5. Perbaikan cepat

| Gejala | Tindakan |
|---|---|
| `Cannot find module` | Periksa root, versi Node dan instalasi dependensi. Jangan menjalankan `bot.mjs` langsung |
| Slash command tidak muncul | Cocokkan GUILD_ID, aplikasi pemilik token dan scope instalasi. Periksa log pendaftaran |
| Kesalahan origin Lavalink | Periksa URL tanpa path, pasangan protokol dan nilai yang menimpa `lavalink.env` |
| `401` dari Lavalink | Cocokkan sandi node dengan variabel privat bot. Ini berbeda dari rahasia dashboard |
| `/dashboard` gagal | Cocokkan origin dan 64 karakter hex. Periksa proxy WSS `/bridge` di VPS. Minta tautan baru setelah restart |
| Bot tidak masuk voice | Cek kedua sakelar musik, koneksi node Lavalink, lalu cek View Channel, Connect, Speak, kapasitas ruang dan akses UDP |
| Tidak ada suara | Periksa Connect, Speak, izin channel, UDP keluar, versi Lavalink 4.2+, source plugin YouTube dan log `Lavalink exception`/`Lavalink end`/`Lavalink gagal` |

## 6. Pembaruan dan pemulihan

Sebelum memperbarui instalasi lama, tetapkan kedua sakelar musik di `.env` bot. Jika keduanya tidak ada, pemutaran dan pencarian YouTube Music nonaktif setelah pembaruan. ID non-YouTube lama di `data/kolega.json` tidak dipulihkan lagi.

Catat commit dengan `git rev-parse HEAD`, pastikan `git status --short` bersih dan siapkan jendela pemeliharaan. Hentikan hanya bot melalui pengelola proses yang digunakan. Cadangkan `.env` dan `data/kolega.json` di luar repo. Dari direktori bot, jalankan perintah satu per satu dan berhenti bila ada error.

```bash
git pull --ff-only origin main
npm ci
npm test
```

Mulai kembali bot dengan pengelola proses yang sama. Cek log, lakukan pengujian langkah 4 dan gunakan tiket `/dashboard` baru. Jalankan `/autorole sinkron` sekali per channel panel lama untuk memasang menu verifikasi. Sinkronisasi juga menerapkan reaksi yang aktif.

Jika gagal, hentikan proses bot, pulihkan rilis sebelumnya beserta dependensinya dan mulai ulang. Periksa kompatibilitas data sebelum memakai cadangan. Dashboard dan node audio dapat tetap berjalan.
