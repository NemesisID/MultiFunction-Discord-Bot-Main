import {playbackEnabled,youtubeEnabled} from './audio-config.mjs'
export const accent=0xc0ed42
export function response(title,description){
 return {embeds:[{color:accent,author:{name:'KOLEGA   /   '+title.toUpperCase()},description:description.slice(0,3900)}],allowedMentions:{parse:[]}}
}
export function reply(i,k,result){
 if(typeof result!=='string'||!i.appPermissions?.has('EmbedLinks'))return result
 const sections={voice:'Ruang suara',autorole:'Role komunitas',promo:'Promo game',dashboard:'Panel server',bantuan:'Panduan'}
 return response(sections[k]||'Musik',result)
}
export const help=()=>[
 '**Ruang suara**','Masuk ke lobi lalu buka chat di ruang barumu. Gunakan dua menu untuk mengatur ruang dan akses anggota. Panel hilang? Gunakan /voice panel.',
 '**Musik**',
 ...(playbackEnabled()&&youtubeEnabled()?[
   'Masuk voice. /play judul atau tautan YouTube Music memutar lagu lewat node Lavalink.',
   '/search mencari lagu dan artis di YouTube Music. Tombol Putar mengantrekan lagu ke voice.',
   'Gunakan /queue untuk antrean, /nowplaying untuk kontrol, /favorit dan /playlist untuk menyimpan lagu YouTube Music.'
 ]:['Pemutaran YouTube Music nonaktif.']),
 ...(youtubeEnabled()?['/search tetap dapat mencari tautan YouTube Music saat pemutaran nonaktif.']:[]),
 '**Promo game**','Gunakan /promo terbaru atau /promo cari dengan judul. Pilih Steam, Epic Games Store, GOG, Humble Store, Fanatical atau semua. Harga mengikuti mata uang toko. Pengelola bisa memasang /promo atur dengan tujuan webhook.',
 '**Pengelola server**','/voice setup · /autorole tambah · /autorole sinkron · /dashboard'
].join('\n')
