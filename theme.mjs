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
 '**Musik**','Masuk voice. /play judul mencari metadata YouTube Music melalui Lavalink. Audio berasal dari unggahanmu atau pustaka yang terhubung.',
 'Gunakan /play file dengan judul untuk memutar dan memanggil ulang unggahan hingga 30 menit.'+(connected?' /play koleksi memutar dari pustaka server. Simpan lewat /favorit dan /playlist.':''),
 '/nowplaying dan /queue menampilkan sesi voice. /search hanya menampilkan tautan YouTube Music.',
 '**Promo game**','Gunakan /promo terbaru atau /promo cari. Pengelola bisa memasang /promo atur dengan tujuan webhook.',
 '**Pengelola server**','/voice setup · /autorole tambah · /autorole sinkron · /dashboard'
].join('\n')
