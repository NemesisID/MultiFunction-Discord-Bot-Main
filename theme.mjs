import {playbackEnabled,youtubeEnabled,publicSearchEnabled} from './audio-config.mjs'
export const accent=0xc0ed42
export function response(title,description){
 return {embeds:[{color:accent,author:{name:'KOLEGA   /   '+title.toUpperCase()},description:description.slice(0,3900)}],allowedMentions:{parse:[]}}
}
export function reply(i,k,result){
 if(typeof result!=='string'||!i.appPermissions?.has('EmbedLinks'))return result
 const sections={voice:'Ruang suara',autorole:'Role komunitas',promo:'Promo game',dashboard:'Panel server',bantuan:'Panduan'}
 return response(sections[k]||'Musik',result)
}
export const help=connected=>[
 '**Ruang suara**','Masuk ke lobi lalu buka chat di ruang barumu. Gunakan dua menu untuk mengatur ruang dan akses anggota. Panel hilang? Gunakan /voice panel.',
 '**Musik**',
 ...(playbackEnabled()?[
   'Masuk voice. /play judul mencari unggahanmu'+(connected?', pustaka server':'')+(publicSearchEnabled()?' dan rekaman CC0 di Wikimedia Commons':'')+'.',
   'Gunakan /play file untuk unggahan, /queue untuk antrean dan /nowplaying untuk kontrol.'+(connected?' /play koleksi mencari di pustaka server.':'')
 ]:['Pemutaran musik nonaktif.']),
 ...(youtubeEnabled()?['/search menampilkan hasil YouTube Music. Tombol Putar mengantrekan lagu ke voice lewat node Lavalink.']:[]),
 '**Promo game**','Gunakan /promo terbaru atau /promo cari. Pengelola bisa memasang /promo atur dengan tujuan webhook.',
 '**Pengelola server**','/voice setup · /autorole tambah · /autorole sinkron · /dashboard'
].join('\n')
