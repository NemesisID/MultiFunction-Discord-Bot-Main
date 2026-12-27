# Kolega • Bot Discord untuk VPS

**[Panduan deployment di VPS](DEPLOY.md)** · [Pasang dashboard VPS lebih dahulu](https://github.com/NemesisID/MultiFunction-Discord-Bot-Dashboard/blob/main/DEPLOY.md)

Repository ini menjalankan musik YouTube Music, promo regional, ruang sementara dan reaction role. Dashboard terpisah di kolega-vps. Keduanya terhubung melalui WSS.

## Instalasi

1. Gunakan aplikasi khusus di https://discord.com/developers/applications dan Guild Install dengan scope bot serta applications.commands. Pendaftaran ulang menggantikan perintah aplikasi pada cakupan yang dipilih.
2. Berikan View Channels, Send Messages, Embed Links, Read Message History, Add Reactions, Manage Roles, Manage Channels, Connect, Speak dan Move Members. Tempatkan role Kolega di atas role komunitas yang boleh dipilih. Tidak perlu Administrator atau Message Content.
3. Gunakan Node.js 24.17+. Jalankan perintah dari root repo. Pasang dependensi via npm ci. Gunakan index.js sebagai main file atau npm start. Tes lokal dengan npm test.
4. Masukkan pengaturan privat sesuai .env.example di lingkungan proses bot atau file .env. DISCORD_TOKEN dari menu Bot, ITAD_KEY kosong untuk RSS resmi dan GUILD_ID dari Copy Server ID untuk uji satu server. Kosongkan GUILD_ID untuk global.
5. Untuk /dashboard, gunakan PUBLIC_URL HTTPS dan BRIDGE_SECRET 64 karakter hex yang sama dengan dashboard. Tanpa kedua nilai itu, slash command lain tetap berfungsi. Lihat log Kolega online, Slash command terdaftar dan Terhubung ke dashboard VPS.
6. Cadangkan data/kolega.json sebelum update. Simpan di penyimpanan persisten. Jangan commit folder data atau file .env. Jalankan satu instance bot saja.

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
- /play judul memutar lagu YouTube Music lewat node Lavalink. /search mencari lagu dan artis di YouTube Music.
- /promo cari judul:Hades region:ID atau US. /promo atur channel:#promo kirim:webhook memakai webhook Discord dengan izin Manage Webhooks. /promo uji mengirim pesan uji. Tanpa ITAD_KEY, sumbernya [RSS IsThereAnyDeal](https://isithereanydeal.com/feeds/) yang diperiksa berkala. Lihat [cara mengaktifkannya](DEPLOY.md#promo-tanpa-api-key).
- /dashboard untuk tautan pribadi sekali pakai. Panel Auto Role juga tersedia di sana.

## Musik YouTube Music

Pemutaran dan pencarian YouTube Music diatur terpisah di `.env` bot. Keduanya nonaktif jika belum diatur. Gunakan huruf kecil dan mulai ulang proses bot setelah mengubah pengaturan. Semua pemutaran memakai Lavalink dan sumber YouTube Music; tidak ada unggahan file, katalog server, atau rekaman CC0.

| Variabel | Saat `false` | Saat `true` |
|---|---|---|
| `MUSIC_PLAYBACK_ENABLED` | Pemutar, kontrol dan pemulihan 24/7 berhenti. Antrean tersimpan dipertahankan | Bot dapat bergabung ke voice dan memutar lagu YouTube Music |
| `YOUTUBE_MUSIC_ENABLED` | Pencarian YouTube Music mati, termasuk di dashboard | Pencarian YouTube Music dan pemutaran audionya lewat node Lavalink aktif |

Agar musik aktif, isi `LAVALINK_URL` dan `LAVALINK_PASSWORD`, lalu setel `MUSIC_PLAYBACK_ENABLED=true` dan `YOUTUBE_MUSIC_ENABLED=true`. Node harus memuat source plugin YouTube yang mendukung `ytmsearch` atau `ytsearch` serta pemutaran YouTube.

- `/play judul:Mozart piano` mencari di node lalu memutar hasil pertama di voice. Tautan `watch` YouTube atau YouTube Music yang ditempel juga diputar tanpa pencarian ulang. URL lain ditolak.
- `/search judul:piano` menampilkan hingga 25 hasil dalam halaman Lagu dan Artis. Tombol Putar mengantrekan lagu ke voice, tombol Buka menuju pemutar resmi YouTube Music. Bila node belum terhubung, Kolega hanya menampilkan tautan pencarian resmi.
- `/favorit` menambah atau melepas lagu aktif. `/playlist aksi:tambah nama:Kerja` menyimpan lagu aktif. Gunakan daftar, lihat, putar, atau hapus dengan nomor lagu. Nama bawaan favorit. Maksimal 20 playlist per anggota per server, 50 lagu per playlist. Playlist menyimpan ID YouTube Music.
- `/autoplay mode:aktif` melanjutkan dengan lagu dari artis yang sama di luar sepuluh lagu terakhir. Tiga kegagalan muat berturut-turut menunda percobaan lima menit.
- `/dj role:@DJ` membatasi kontrol ke DJ dan pengelola server. `/dj` tanpa role membuka kembali kontrol. Anggota lain bisa meminta lagu dan melakukan `/skip` dengan suara lebih dari setengah pendengar manusia.
- `/stay mode:aktif` saat bot terhubung menjaga koneksi 24/7. `/stop` menghapus antrean dan mematikan mode ini. Tanpa 24/7 bot keluar saat channel kosong atau setelah 60 detik tanpa lagu.
- `/seek detik:30` hanya berlaku untuk lagu yang bisa dicari posisinya di Lavalink. `/previous`, `/history`, `/replay`, `/sleep menit:30` (0 membatalkan).
- `/efek mode:bass`, vokal, treble atau normal diterapkan mulai lagu berikutnya oleh Lavalink.
- Saat restart, lagu YouTube Music aktif dimulai dari awal lalu antrean dilanjutkan jika ada pendengar atau mode 24/7 aktif. Pemeriksaan ulang tiap menit. Data non-YouTube lama tidak dipulihkan.

Berikan Embed Links untuk panel dan Attach Files untuk banner. `/nowplaying` menampilkan status pemutar voice. Tombol `/play` dan `/nowplaying` mengontrol lagu aktif di channel bot.

### Koneksi Lavalink

- Pilih protokol sesuai origin. LAVALINK_SECURE=true (default) memakai HTTPS/WSS. LAVALINK_SECURE=false memerlukan URL http://host:2333 dan memakai HTTP/WS. Koneksi tanpa TLS mengirim sandi dan data sesi voice tanpa enkripsi. Gunakan jaringan privat atau reverse proxy TLS untuk koneksi antarhost. Tidak ada penurunan otomatis dari HTTPS ke HTTP.
- Saat startup, variabel panel host didahulukan, lalu .env lokal dan terakhir lavalink.env dari repo produksi. Hindari nilai kosong di panel atau .env jika ingin menggunakan nilai produksi. Simpan DISCORD_TOKEN, BRIDGE_SECRET dan ITAD_KEY di panel host atau .env lokal saja. Jangan bagikan lavalink.env atau riwayat repo kepada pihak lain. Jika akses berubah, rotasi sandi Lavalink.
- Tanpa `LAVALINK_URL`, pemutaran tidak tersedia dan `/search` hanya menghasilkan tautan pencarian resmi YouTube Music. Tidak ada pencarian ke node publik lain.
- Untuk uji eksternal, [TriniumHost V4SSL](https://lavalink-status.triniumhost.com/) menyediakan akses komunitas gratis. Pada pemeriksaan 27 Desember 2026 endpoint info melaporkan versi 4.3.0 dan sumber HTTP. Status sesaat tidak menjamin uptime, latensi dari VPS, atau pemutaran lagu. Verifikasi syarat layanan sebelum produksi. Isi dua variabel berikut di VPS jika menerima penggunaan operator pihak ketiga.

    LAVALINK_URL=https://lavalink-v4.triniumhost.com
    LAVALINK_PASSWORD=free

- Gunakan Lavalink 4.2+ dengan dukungan voice. Operator memproses ID lagu, ID server, ID channel dan data autentikasi sesi voice Discord. Jangan berikan DISCORD_TOKEN, BRIDGE_SECRET atau kata sandi lain ke operator. Jika Anda memerlukan kontrol penuh, gunakan node privat sesuai panduan VPS. Gunakan salah satu node pada satu waktu.
- Saat node terputus, pemulihan memeriksa antrean tersimpan setiap menit. Sesi baru memulai lagu dari awal. Jika node gagal memuat tiga lagu berturut-turut, percobaan berikutnya ditunda lima menit.
