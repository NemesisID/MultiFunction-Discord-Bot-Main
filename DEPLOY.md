# Deploy Kolega Bot di Altare

**Urutan instalasi** — Siapkan [dashboard VPS](https://github.com/NemesisID/MultiFunction-Discord-Bot-Dashboard/blob/main/DEPLOY.md), jalankan bot ini, lalu uji `/dashboard` dari Discord. Jika Lavalink sudah berjalan, gunakan node tersebut. Tidak perlu menjalankan Java di Altare.

| Komponen | Lokasi |
|---|---|
| Bot | `NemesisID/MultiFunction-Discord-Bot-Main`, branch `main` |
| Proses | Node.js 24.17+ · `npm start` · satu instance |
| Data server, favorit dan antrean | `data/kolega.json` di direktori kerja bot |
| Panel web | `https://kolega.example.com`, ganti dengan domain dashboard Anda |

## 1. Siapkan aplikasi Discord

1. Buka [Discord Developer Portal](https://discord.com/developers/applications). Pilih aplikasi Kolega yang sudah ada. Buat aplikasi baru hanya untuk pemasangan pertama.
2. Di **Bot**, siapkan token aplikasi. Jika token lama masih digunakan, jangan meresetnya kecuali memang ingin menggantinya. Simpan token di pengaturan privat Altare.
3. Di **Installation**, aktifkan **Guild Install**. Gunakan scope `bot` dan `applications.commands`. Buka tautan instalasi lalu pilih server Anda.
4. Berikan izin sesuai fitur berikut. Jangan memberi Administrator hanya untuk mengatasi error.
5. Untuk uji satu server, aktifkan **Developer Mode** di Discord, klik kanan ikon server, lalu **Copy Server ID**. Nilai ini menjadi `GUILD_ID`.

| Fitur | Izin bot |
|---|---|
| Perintah dan panel | View Channels, Send Messages, Embed Links, Attach Files, Read Message History |
| Voice dan audio | Connect, Speak |
| Ruang sementara | Manage Channels, Move Members |
| Reaction role | Add Reactions, Manage Roles. Posisikan role bot di atas role yang dapat dipilih |

Kolega memakai slash command. Message Content Intent tidak diperlukan. Gunakan aplikasi khusus Kolega karena startup mendaftarkan ulang daftar perintah pada cakupan yang dipilih. Lihat [panduan aplikasi Discord](https://docs.discord.com/developers/quick-start/getting-started).

## 2. Pilih satu cara menjalankan bot

### A. Altare Apps melalui GitHub

1. Buka [Altare Console](https://console.altare.gg/) → **Apps → New app → GitHub repository → Connect GitHub**. Berikan akses ke repo privat **MultiFunction-Discord-Bot-Main** saja.
2. Pilih branch `main` dan root repo. Pastikan `index.js`, `package.json`, `package-lock.json`, `kolega.png` serta `lavalink.env` ada di root.
3. Periksa **Build and run**. Gunakan tabel di bawah dan isi variabel di langkah 3 sebelum mulai. Jika aplikasi sudah ada, buka **Deployments → Settings**.
4. Pilih **Ask me first** atau **Do nothing** untuk mengendalikan waktu rilis. Mode otomatis dapat merilis setiap push ke `main`. Jangan aktifkan preview dengan token produksi.
5. Pastikan direktori `data/` bertahan saat redeploy. Jika jenis hosting Anda tidak menyediakan penyimpanan persisten, gunakan server dengan penyimpanan tetap atau cadangkan dan pulihkan data setiap rilis.

| Pengaturan | Nilai |
|---|---|
| Runtime | Node.js 24 dengan patch minimal 24.17.0. Cek lewat `node -v` |
| Install command | `npm ci --include=optional` |
| Build command | Kosong. Jika diperlukan, gunakan `npm test` |
| Start command | `npm start` |
| Health check path | Kosong. Bot tidak menyediakan endpoint HTTP publik |
| Replica | 1 |

Rujukan [Altare App Hosting](https://docs.altare.gg/apps). Menyimpan variabel aplikasi dapat memulai deployment ulang.

### B. Altare Bot Hosting melalui File Manager

1. Pilih template Node.js yang memenuhi versi di atas. Hentikan instance lama sebelum mengganti berkas.
2. Unduh ZIP terbaru dari **Code → Download ZIP** di repo privat. Ekstrak dan unggah **isi** folder hasil ekstraksi ke root server. Jangan unggah `node_modules`, `.git`, atau menimpa `data/` lama. Lindungi ZIP karena konfigurasi produksi ikut di dalamnya.
3. Di **Startup**, set main file ke `index.js`. Template dapat memasang dependensi saat start. Jika ada akses terminal dan instalasi manual diperlukan, jalankan `npm ci --include=optional` di root.
4. Isi variabel lewat panel atau buat `.env` di direktori yang sama dengan `index.js`. Jangan gunakan token produksi untuk dua server sekaligus.

Rujukan [Altare Bot Hosting untuk discord.js](https://altare.gg/en/help/discord-bots/deploy-discord-js-bot).

## 3. Isi variabel di Altare

Contoh minimal di bawah memakai dashboard dan satu server uji. Ganti semua nilai contoh sebelum memulai. Jika memakai formulir panel, masukkan setiap nama dan nilai secara terpisah.

```dotenv
DISCORD_TOKEN=GANTI_TOKEN_BOT
GUILD_ID=GANTI_ID_SERVER
PUBLIC_URL=https://kolega.example.com
BRIDGE_SECRET=GANTI_DENGAN_64_KARAKTER_HEX_DARI_VPS
```

- `DISCORD_TOKEN` wajib. Gunakan token bot, bukan client secret.
- `GUILD_ID` dapat dikosongkan untuk perintah global. Gunakan satu server dahulu agar mudah memeriksa hasil.
- `PUBLIC_URL` dan `BRIDGE_SECRET` harus sama dengan `.env` dashboard. Gunakan origin HTTPS tanpa path, tanpa `/bridge`. Jika dashboard belum dipasang, hilangkan keduanya untuk menjalankan fitur Discord saja.
- `ITAD_KEY` opsional untuk promo. Buat di [IsThereAnyDeal](https://isthereanydeal.com/apps/). `MUSIC_CATALOG_URL` opsional untuk pustaka audio berizin.
- Token, kunci promo, dan rahasia bridge tidak perlu ditambahkan ke Git. Jangan kirim tangkapan layar yang memuat nilainya.

### Konfigurasi Lavalink yang sudah ada

Urutan nilai dari prioritas tertinggi ialah **variabel host → .env → lavalink.env**. Jika memakai pengaturan bawaan repo, biarkan variabel Lavalink **tidak terdaftar** di panel dan `.env`. Menyalin seluruh `.env.example` dapat menimpa pengaturan produksi dengan string kosong atau mode TLS yang salah.

Konfigurasi repo saat ini memakai HTTP/WS ke port 2333. Koneksi itu tidak terenkripsi. Untuk koneksi lintas internet, gunakan [proxy TLS di VPS](https://github.com/NemesisID/MultiFunction-Discord-Bot-Dashboard/blob/main/DEPLOY.md#lavalink) dan ganti sandi yang pernah disimpan dalam riwayat Git. Setelah proxy siap, atur seluruh nilai berikut di panel Altare.

```dotenv
LAVALINK_URL=https://audio.example.com
LAVALINK_SECURE=true
LAVALINK_PASSWORD=GANTI_DENGAN_SANDI_NODE_YANG_BARU
PUBLIC_MUSIC_SEARCH=false
LAVALINK_PRIVATE_CATALOG=false
```

- `LAVALINK_URL` hanya origin, tanpa `/v4`, `/websocket` atau kredensial. Gunakan `https://` dengan `true`. Pasangan `http://` dan `false` khusus jalur privat tepercaya.
- `PUBLIC_MUSIC_SEARCH=false` mencegah pengiriman kueri ke layanan publik jika node tidak disetel. Node yang sudah dikonfigurasi tetapi offline tidak beralih ke layanan publik.
- `LAVALINK_PRIVATE_CATALOG=true` hanya jika ingin mengirim URL pustaka ke node yang Anda kelola. Unggahan Discord tetap diproses di Altare. Sediakan FFmpeg dan akses UDP keluar untuk voice.
- Jangan menyalin sandi node ke `BRIDGE_SECRET`. Mengganti sandi di host tidak otomatis menghapus salinan lama di riwayat Git.

## 4. Jalankan dan uji

Klik **Deploy** atau **Start** sesuai jenis hosting. Jika menggunakan terminal manual, jalankan perintah berikut dari root. Jangan menjalankan `npm start` kedua saat panel sudah menjalankan bot.

```bash
node -v
npm ci --include=optional
npm test
npm start
```

| Yang diperiksa | Hasil yang diharapkan |
|---|---|
| Log Altare | `Kolega online` dan `Slash command terdaftar` |
| Log audio | `Lavalink terhubung` jika node aktif |
| Log dashboard | `Terhubung ke dashboard VPS` di Altare dan `Bot Altare tersambung` di VPS |
| `/bantuan` | Bot membalas di server yang dipilih |
| `/dashboard` | Pengguna dengan Manage Server dapat membuka tautan sekali pakai dalam 90 detik. Sesi berlaku 30 menit |
| `/search judul:piano` | Hasil metadata jika node mendukung pencarian YouTube Music. Tombol membuka pemutar resmi |
| `/play file` | Masuk voice dan pilih berkas uji milik sendiri. Periksa `/pause`, `/resume`, `/queue` dan `/stop` |

`/play judul` juga hanya menghasilkan tautan. Untuk menguji audio lewat Lavalink, hubungkan pustaka berizin, izinkan node privat, lalu gunakan `/play koleksi`. Pastikan mesin yang muncul di panel adalah Lavalink. Uji unggahan saja belum membuktikan jalur Lavalink berfungsi.

## 5. Perbaikan cepat

| Gejala | Tindakan |
|---|---|
| `Cannot find module` | Periksa root, versi Node dan instalasi dependensi. Jangan menjalankan `bot.mjs` langsung |
| Slash command tidak muncul | Cocokkan GUILD_ID, aplikasi pemilik token dan scope instalasi. Periksa log pendaftaran |
| `Lavalink memerlukan…` atau kesalahan origin | Periksa URL tanpa path, pasangan protokol dan nilai yang menimpa `lavalink.env` |
| `401` dari Lavalink | Cocokkan sandi node dengan variabel Altare. Ini berbeda dari rahasia dashboard |
| `/dashboard` gagal | Cocokkan origin dan 64 karakter hex. Periksa proxy WSS `/bridge` di VPS. Minta tautan baru setelah restart |
| Tidak ada suara | Periksa Connect, Speak, izin channel, FFmpeg, UDP keluar, versi Lavalink 4.2+ dan log node |

## 6. Pembaruan dan pemulihan

1. Catat commit aktif, cadangkan `data/kolega.json` jika sudah ada dan simpan salinan variabel host secara privat. Berhentikan penulisan saat mengambil salinan.
2. Rilis commit baru dari `main` atau unggah ulang file aplikasi. Pastikan hanya satu bot online dan ulangi pengujian langkah 4.
3. Bila gagal, gunakan **Deployments → History → Roll back** di Apps atau pulihkan berkas aplikasi versi sebelumnya di Bot Hosting. Periksa kembali variabel host dan data secara terpisah. Jangan menimpa data terbaru jika formatnya masih kompatibel.
4. Setelah restart, buka ulang `/dashboard`. Tiket dan sesi sebelumnya berada di memori bot.
