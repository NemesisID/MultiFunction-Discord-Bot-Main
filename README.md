# Kolega • Bot Discord untuk Altare

Repository ini menjalankan musik, promo regional, ruang sementara dan reaction role. Dashboard terpisah di kolega-vps. Keduanya terhubung melalui WSS.

## Instalasi

1. Gunakan aplikasi khusus di https://discord.com/developers/applications dan Guild Install dengan scope bot serta applications.commands. Pendaftaran ulang menggantikan perintah aplikasi pada cakupan yang dipilih.
2. Berikan View Channels, Send Messages, Embed Links, Read Message History, Add Reactions, Manage Roles, Manage Channels, Connect, Speak dan Move Members. Tempatkan role Kolega di atas role komunitas yang boleh dipilih. Tidak perlu Administrator atau Message Content.
3. Gunakan template Node.js 24.17+ di Altare. Hubungkan repo ini atau unggah isinya dengan index.js dan package.json di root. Pasang dependensi via npm install --include=optional. Gunakan index.js sebagai main file atau npm start. Tes lokal dengan npm test.
4. Masukkan pengaturan privat sesuai .env.example di panel atau file .env. DISCORD_TOKEN dari menu Bot, ITAD_KEY dari https://isthereanydeal.com/apps/ dan GUILD_ID dari Copy Server ID untuk uji satu server. Kosongkan GUILD_ID untuk global.
5. Untuk /dashboard, gunakan PUBLIC_URL HTTPS dan BRIDGE_SECRET 64 karakter hex yang sama dengan VPS. Tanpa kedua nilai itu, slash command lain tetap berfungsi. Lihat log Kolega online, Slash command terdaftar dan Terhubung ke dashboard VPS.
6. Cadangkan data/kolega.json dan music/ sebelum update. Simpan di penyimpanan persisten. Jangan commit folder data, musik atau file .env. Jalankan satu instance bot saja.

## Reaction role

Pengelola perlu Manage Server dan Manage Roles. Pilih role publik biasa yang tidak membuka akses privat. Buat channel teks #pilih-role. Pastikan pengguna dapat melihat pesan dan menggunakan reaksi. Jalankan perintah dengan memilih opsi di Discord.

    /autorole tambah channel:#pilih-role emoji:🎮 role:@Gamer
    /autorole tambah channel:#pilih-role emoji:🎵 role:@Musik
    /autorole daftar
    /autorole hapus channel:#pilih-role emoji:🎮

Kolega menerbitkan satu panel per channel dengan maksimal 20 pilihan. Satu role hanya boleh muncul sekali di server. Emoji Unicode dan emoji dari server sendiri didukung. Format teks emoji kustom misalnya <:game:123456789012345678>. Gunakan ID asli.

Reaksi biasa menambahkan role. Melepas reaksi mencabut role yang dicatat sebagai pemberian bot. Role yang sudah ada sebelum reaksi dipertahankan. Jika admin mencabut lalu memberikan kembali role yang sama, bot tidak bisa membedakan asal pemberian ulang. Gunakan role khusus untuk panel.

Menghapus aturan menghentikan otomatisasi dan mempertahankan role yang sudah diterima. Reaksi saat bot offline, super reaction dan penghapusan reaksi massal tidak disinkronkan. Setelah gangguan koneksi, minta pengguna melepas dan memasang ulang reaksinya. Tes dengan akun anggota biasa.

## Fitur lain

- /voice setup lobi:Lobi panel:#kontrol dengan lobi voice permanen dalam kategori.
- /play file untuk audio unggahan atau /play judul untuk koleksi music/ yang berhak diputar. Butuh FFmpeg serta UDP keluar.
- /promo cari judul:Hades region:ID atau US. /promo atur untuk satu aturan notifikasi per server.
- /dashboard untuk tautan pribadi sekali pakai. Panel Auto Role juga tersedia di sana.

## Pindah ke GitHub

Ekstrak arsip dan buka terminal pada direktori yang berisi package.json. Buat repo GitHub kosong bernama kolega-altare tanpa README bawaan. Ganti USERNAME dengan akun Anda.

    git init -b main
    git add .
    git status --short
    git commit -m "Kolega bot Altare"
    git remote add origin https://github.com/USERNAME/kolega-altare.git
    git push -u origin main

Periksa daftar file sebelum commit. Jika memakai direktori kerja Git yang sudah memiliki commit, cukup tambahkan remote dan push.
