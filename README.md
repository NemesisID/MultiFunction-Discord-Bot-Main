# Kolega • Bot Discord untuk VPS

**[Panduan deployment di VPS](DEPLOY.md)** · [Pasang dashboard VPS lebih dahulu](https://github.com/NemesisID/MultiFunction-Discord-Bot-Dashboard/blob/main/DEPLOY.md)

Repository ini menjalankan musik, promo regional, ruang sementara dan reaction role. Dashboard terpisah di kolega-vps. Keduanya terhubung melalui WSS.

## Instalasi

1. Gunakan aplikasi khusus di https://discord.com/developers/applications dan Guild Install dengan scope bot serta applications.commands. Pendaftaran ulang menggantikan perintah aplikasi pada cakupan yang dipilih.
2. Berikan View Channels, Send Messages, Embed Links, Read Message History, Add Reactions, Manage Roles, Manage Channels, Connect, Speak dan Move Members. Tempatkan role Kolega di atas role komunitas yang boleh dipilih. Tidak perlu Administrator atau Message Content.
3. Gunakan Node.js 24.17+ dan FFmpeg di VPS. Jalankan perintah dari root repo. Pasang dependensi via npm ci --include=optional. Gunakan index.js sebagai main file atau npm start. Tes lokal dengan npm test.
4. Masukkan pengaturan privat sesuai .env.example di lingkungan proses bot atau file .env. DISCORD_TOKEN dari menu Bot, ITAD_KEY kosong untuk RSS resmi dan GUILD_ID dari Copy Server ID untuk uji satu server. Kosongkan GUILD_ID untuk global.
5. Untuk /dashboard, gunakan PUBLIC_URL HTTPS dan BRIDGE_SECRET 64 karakter hex yang sama dengan dashboard. Tanpa kedua nilai itu, slash command lain tetap berfungsi. Lihat log Kolega online, Slash command terdaftar dan Terhubung ke dashboard VPS.
6. Cadangkan data/kolega.json sebelum update. Simpan di penyimpanan persisten. Jangan commit folder data, musik atau file .env. Jalankan satu instance bot saja.

## Reaction role

Pengelola perlu Manage Server dan Manage Roles. Pilih role publik biasa yang tidak membuka akses privat. Buat channel teks #pilih-role. Pastikan pengguna dapat melihat pesan dan menggunakan reaksi. Jalankan perintah dengan memilih opsi di Discord.

    /autorole tambah channel:#pilih-role emoji:🎮 role:@Gamer
    /autorole tambah channel:#pilih-role emoji:🎵 role:@Musik
    /autorole daftar
    /autorole sinkron channel:#pilih-role
    /autorole hapus channel:#pilih-role emoji:🎮

Kolega menerbitkan satu panel per channel dengan maksimal 20 pilihan. Satu role hanya boleh muncul sekali di server. Emoji Unicode dan emoji dari server sendiri didukung. Format teks emoji kustom misalnya <:game:123456789012345678>. Gunakan ID asli.

Reaksi biasa menambahkan role. Jika hasilnya belum muncul, biarkan reaksi aktif lalu pilih role pada menu **Periksa dan sinkronkan role saya**. Kolega mengecek reaksi akun pemanggil dan membaca ulang profil dari Discord. Pengelola bisa melihat hasil terakhir lewat /autorole daftar atau panel Auto Role. Gunakan /autorole sinkron untuk memperbarui panel lama. Melepas reaksi mencabut role yang dicatat sebagai pemberian bot. Role yang sudah ada sebelum reaksi dipertahankan. Jika admin mencabut lalu memberikan kembali role yang sama, bot tidak bisa membedakan asal pemberian ulang. Gunakan role khusus untuk panel.

Menghapus aturan menghentikan otomatisasi dan mempertahankan role yang sudah diterima. Gunakan /autorole sinkron setelah gangguan atau penghapusan reaksi massal. Perintah ini membaca reaksi biasa, mengabaikan Super Reaction dan memulihkan emoji panel. Uji dengan akun anggota biasa.

## Fitur lain

- /voice setup lobi:Lobi dengan lobi voice permanen dalam kategori. Panel muncul di chat ruang yang dibuat. Gunakan /voice panel untuk memulihkannya.
- /play judul memutar unggahan, rekaman pustaka, hasil YouTube Music lewat node atau rekaman daring CC0 yang cocok jika pemutaran diaktifkan.
- /promo cari judul:Hades region:ID atau US. /promo atur channel:#promo kirim:webhook memakai webhook Discord dengan izin Manage Webhooks. /promo uji mengirim pesan uji. Tanpa ITAD_KEY, sumbernya [RSS IsThereAnyDeal](https://isthereanydeal.com/feeds/) yang diperiksa berkala. Lihat [cara mengaktifkannya](DEPLOY.md#promo-tanpa-api-key).
- /dashboard untuk tautan pribadi sekali pakai. Panel Auto Role juga tersedia di sana.

## Musik online

Pemutaran dan pencarian YouTube Music bisa diatur terpisah di `.env` bot. Keduanya nonaktif jika belum diatur. Gunakan huruf kecil dan mulai ulang proses bot setelah mengubah pengaturan.

| Variabel | Saat `false` | Saat `true` |
|---|---|---|
| `MUSIC_PLAYBACK_ENABLED` | Pemutar, kontrol dan pemulihan 24/7 berhenti. Antrean tersimpan dipertahankan | Bot dapat bergabung ke voice dan memutar audio yang tersedia |
| `YOUTUBE_MUSIC_ENABLED` | Pencarian YouTube Music mati, termasuk di dashboard | Aktifkan pencarian YouTube Music dan pemutaran audionya langsung melalui node Lavalink |
| `PUBLIC_MUSIC_SEARCH` | Cegah pencarian Openverse dan pencarian metadata di node publik bawaan | Izinkan pencarian publik pada fitur yang aktif |

Untuk memutar audio daring tanpa unggahan, gunakan `MUSIC_PLAYBACK_ENABLED=true`, `PUBLIC_MUSIC_SEARCH=true` dan `YOUTUBE_MUSIC_ENABLED=false`. Masuk voice lalu coba `/play judul:Mozart piano`. Kolega mengutamakan unggahan dan pustaka yang cocok. Jika belum ada kecocokan, kueri dikirim ke [Openverse](https://api.openverse.org/v1/) dan hasil pertama yang memenuhi syarat dimasukkan ke antrean. Bot memeriksa label CC0 1.0, sumber Wikimedia Commons, domain berkas, format dan durasi 30 detik hingga satu jam. Data lisensi mengikuti indeks penyedia. Tidak semua judul tersedia. Hasil pencarian disimpan di memori lima menit. Rekaman CC0 tidak memerlukan katalog pribadi. Favorit dan pemulihan antrean setelah restart menyimpan ID pustaka server dan ID YouTube Music.

Jika `YOUTUBE_MUSIC_ENABLED=true` dan node Lavalink tersambung, `/play judul:Mozart piano` memutar hasil YouTube Music pertama langsung di voice. Tautan `watch` YouTube atau YouTube Music yang ditempel juga diputar tanpa pencarian ulang. Saat node belum siap, Kolega memakai rekaman CC0 dan pustaka yang cocok.

Jika node tersambung, Shoukaku memakai sumber HTTP Lavalink untuk berkas CC0. Jika node offline saat sesi baru dimulai atau gagal memuat trek non-YouTube, bot memakai FFmpeg di VPS. Untuk tes, periksa nama mesin dan sumber di panel. Periksa bunyi di voice secara terpisah.

Untuk memakai unggahan, gunakan `/play` dengan **file** dan **judul** sekaligus, misalnya lampiran `QA-Kolega.wav` dengan judul `Tes Suara`. Setelah itu, `/play judul:Tes Suara` memanggil ulang unggahan tersebut tanpa pencarian eksternal. Jika judul tidak diisi, gunakan nama file tanpa ekstensi. Pemetaan bersifat sementara, per pengunggah dan server, hingga 30 menit atau saat tautan Discord kedaluwarsa. Bot menyimpan maksimal 256 pemetaan di memori, dan restart menghapusnya. File serta URL lampiran tidak dikirim ke Lavalink.

Gunakan `/play koleksi` untuk pencarian internal dengan autocomplete. Form **Pustaka server** di dashboard juga tetap mencari secara internal.

Jika YOUTUBE_MUSIC_ENABLED=true, /search judul:piano melakukan pencarian YouTube Music melalui Lavalink. Kolega menampilkan hingga 25 hasil dalam halaman Lagu dan Artis. Tombol Putar memasukkan lagu ke antrean voice, tombol Buka menuju pemutar resmi. /play judul memakai hasil pencarian pertama, dan tautan watch YouTube Music yang ditempel diputar tanpa pencarian ulang. Node harus memuat source plugin YouTube yang mendukung `ytmsearch` atau `ytsearch`. Bila node belum terhubung, Kolega kembali ke rekaman CC0 dan pustaka. Autoplay memakai artis lagu terakhir, dan tiga kegagalan muat berturut-turut menunda percobaan lima menit.

Tanpa LAVALINK_URL, hanya /search dan pencarian tautan dashboard yang dapat memakai API HTTPS publik TriniumHost. Teks pencarian itu dikirim kepada operator luar tanpa token Discord. PUBLIC_MUSIC_SEARCH=false mematikan opsi ini. Bila LAVALINK_URL disetel, pencarian hanya memakai node pilihan tersebut. Konfigurasi VPS audio HTTP bawaan tidak menyertakan sumber pencarian YouTube Music.

Gunakan /play file untuk unggahan dan /play koleksi untuk pustaka yang sudah dihubungkan. Berikan Embed Links untuk panel dan Attach Files untuk banner. /nowplaying menampilkan status pemutar voice. Entri lama dari indeks bawaan sudah tidak tersedia. Tidak perlu memperbarui daftar lagu untuk pencarian YouTube Music.

### Pilihan mesin audio

- Pilih protokol sesuai origin. LAVALINK_SECURE=true (default) memakai HTTPS/WSS. LAVALINK_SECURE=false memerlukan URL http://host:2333 dan memakai HTTP/WS. Koneksi tanpa TLS mengirim sandi dan data sesi voice tanpa enkripsi. Gunakan jaringan privat atau reverse proxy TLS untuk koneksi antarhost. Tidak ada penurunan otomatis dari HTTPS ke HTTP.
- Saat startup, variabel panel host didahulukan, lalu .env lokal dan terakhir lavalink.env dari repo produksi. Hindari nilai kosong di panel atau .env jika ingin menggunakan nilai produksi. Simpan DISCORD_TOKEN, BRIDGE_SECRET dan ITAD_KEY di panel host atau .env lokal saja. Jangan bagikan lavalink.env atau riwayat repo kepada pihak lain. Jika akses berubah, rotasi sandi Lavalink.
- Gunakan PUBLIC_MUSIC_SEARCH=false untuk menonaktifkan pencarian publik, termasuk Openverse. Node privat harus memuat source plugin YouTube agar pencarian dan pemutaran YouTube Music bekerja.
- Tanpa LAVALINK_URL, atau jika node belum siap ketika sesi dibuat, Kolega memakai FFmpeg di VPS. FFmpeg di VPS membaca unggahan Discord atau pustaka terhubung.
- Untuk uji eksternal, [TriniumHost V4SSL](https://lavalink-status.triniumhost.com/) menyediakan akses komunitas gratis. Pada pemeriksaan 27 Desember 2026 endpoint info melaporkan versi 4.3.0 dan sumber HTTP. Status sesaat tidak menjamin uptime, latensi dari VPS, atau pemutaran lagu. Verifikasi syarat layanan sebelum produksi. Isi dua variabel berikut di VPS jika menerima penggunaan operator pihak ketiga.

    LAVALINK_URL=https://lavalink-v4.triniumhost.com
    LAVALINK_PASSWORD=free

- Gunakan Lavalink 4.2+ dengan DAVE dan dukungan HTTP. Operator memproses URL lagu, ID server, ID channel dan data autentikasi sesi voice Discord. Jangan berikan DISCORD_TOKEN, BRIDGE_SECRET atau kata sandi lain ke operator. Jika Anda memerlukan kontrol penuh, gunakan node privat sesuai panduan VPS. Gunakan salah satu node pada satu waktu.
- Unggahan Discord selalu memakai FFmpeg. Katalog kustom juga tetap di VPS kecuali LAVALINK_PRIVATE_CATALOG=true, khusus untuk node privat tepercaya. Jika sesi publik sedang berjalan, gunakan /stop sebelum memutar unggahan. Tidak ada penerusan URL bebas dari chat.
- Saat node terputus, pemulihan memeriksa antrean tersimpan setiap menit. Sesi baru memilih mesin yang tersedia, dimulai dari awal lagu. Perintah /seek detik:30 hanya berlaku untuk trek yang bisa dicari posisinya di Lavalink. Durasi mungkin tidak diketahui sampai node membaca berkas. Jika node gagal memuat tiga lagu berturut-turut, percobaan berikutnya ditunda lima menit.
- /previous, /history, /replay, /sleep menit:30 (0 membatalkan), /autoplay mode:aktif. Autoplay memprioritaskan artis yang sama lalu memilih trek lain dari pustaka berizin di luar sepuluh lagu terakhir; untuk lagu YouTube Music, kandidat dicari dari artisnya melalui node. Riwayat, timer dan autoplay hanya berlaku untuk sesi berjalan. Efek bass, vokal dan treble memakai filter sesuai mesin.

### Katalog tambahan opsional

Isi MUSIC_CATALOG_URL di VPS dengan URL HTTPS katalog JSON yang Anda kelola, misalnya https://audio.example.org/katalog.json. Hanya gunakan audio yang Anda miliki atau berizin untuk diputar di server. Katalog ini dipakai bersama oleh semua server bot. Jangan masukkan token ke nama lagu.

```json
[
  {"id":"pagi-01","title":"Pagi","artist":"Eka","album":"Kota","duration":180,"url":"audio/pagi.ogg"}
]
```

Contoh ini hanya menunjukkan format. Sediakan berkas audio langsung pada origin HTTPS yang sama, tanpa redirect. Durasi dalam detik. ID unik dan stabil terdiri dari huruf ASCII, angka, tanda hubung atau garis bawah, maksimal 64 karakter. Katalog maksimal 5000 lagu dan 4 MB, diperbarui tiap 5 menit. Jika pembaruan gagal, bot mempertahankan salinan di memori. Pustaka bersifat opsional.

- /play koleksi:pagi atau pilih saran. Kata kunci bisa menggabungkan judul, artis dan album. Tanpa pilihan spesifik, hasil pertama diputar. Tombol /play dan /nowplaying mengontrol lagu aktif di channel bot.
- /favorit menambah atau melepas lagu aktif. /playlist aksi:tambah nama:Kerja menyimpan lagu aktif. Gunakan daftar, lihat, putar, atau hapus dengan nomor lagu. Nama bawaan favorit. Maksimal 20 playlist per anggota per server, 50 lagu per playlist.
- /dj role:@DJ membatasi kontrol ke DJ dan pengelola server. /dj tanpa role membuka kembali kontrol. Anggota lain bisa meminta lagu dan melakukan /skip dengan suara lebih dari setengah pendengar manusia.
- /stay mode:aktif saat bot terhubung menjaga koneksi 24/7. /stop menghapus antrean dan mematikan mode ini. Tanpa 24/7 bot keluar saat channel kosong atau setelah 60 detik tanpa lagu.
- Saat restart, lagu katalog aktif dimulai dari awal lalu antrean dilanjutkan jika ada pendengar atau mode 24/7 aktif. Pemeriksaan ulang tiap menit. Unggahan sementara tidak disimpan. Permintaan baru saat bot belum terhubung memulai antrean baru.
- /efek mode:bass, vokal, treble atau normal diterapkan mulai lagu berikutnya oleh mesin yang dipakai.
