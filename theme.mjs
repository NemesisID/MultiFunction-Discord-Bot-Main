export const accent=0xc0ed42
export function response(title,description){
 return {embeds:[{color:accent,author:{name:'KOLEGA   /   '+title.toUpperCase()},description:description.slice(0,3900)}],allowedMentions:{parse:[]}}
}
export function reply(i,k,result){
 if(typeof result!=='string'||!i.appPermissions?.has('EmbedLinks'))return result
 const sections={voice:'Ruang suara',autorole:'Role komunitas',promo:'Promo game',dashboard:'Panel server',bantuan:'Panduan'}
 return response(sections[k]||'Musik',result)
}
export const help=[
 '**Ruang suara**','Masuk ke lobi lalu buka chat di ruang barumu. Gunakan dua menu untuk mengatur ruang dan akses anggota. Panel hilang? Gunakan /voice panel.',
 '**Musik**','Masuk voice lalu gunakan /play file atau /play judul dari pustaka berizin. /search membuka YouTube Music. Kelola antrean lewat /nowplaying, /queue, /favorit dan /playlist.',
 '**Promo game**','Gunakan /promo terbaru atau /promo cari. Pengelola bisa memasang /promo atur dengan tujuan webhook.',
 '**Pengelola server**','/voice setup · /autorole tambah · /autorole sinkron · /dashboard'
].join('\n')
