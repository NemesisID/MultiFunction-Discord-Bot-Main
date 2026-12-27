import {feedOffers} from './deals.mjs'
export function normalize({id,title,deal:d},region){
 if(!d || d.price?.currency!==(region==='ID'?'IDR':'USD') || !(d.cut>0) ||
   !Number.isFinite(d.price.amount) || !/^https:\/\//.test(d.url) ||
   (d.expiry && Date.parse(d.expiry)<=Date.now())) return null
 const amount=d.price.amount
 return {title,amount,shop:d.shop.name,cut:d.cut,url:d.url,expiry:d.expiry,
   key:[region,id,d.shop.name,amount,d.cut,d.expiry].join('|')}
}
export function fresh(items,{min=1,seen=[]}){
 const known=new Set(seen)
 return items.filter(i=>i && i.cut>=min && !known.has(i.key) && known.add(i.key))
}
export function successor(members,owner){
 const humans=members.filter(m=>!m.user.bot)
 return (humans.find(m=>m.id===owner)||humans[0])?.id
}
export function nextTrack(s,skip=false){
 if(!skip && s.current){
   if(s.loop==='satu')return s.current
   if(s.loop==='semua')s.queue.push(s.current)
 }
 return s.queue.shift()
}
export function vote(votes,members,id){
 const active=new Set(members.filter(m=>!m.user.bot).map(m=>m.id))
 for(const v of votes)if(!active.has(v))votes.delete(v)
 if(active.has(id))votes.add(id)
 return Math.floor(active.size/2)+1
}
const cache=new Map()
async function api(path,params,body){
 const key=process.env.ITAD_KEY
 if(!key)throw Error('Admin perlu mengisi ITAD_KEY di VPS.')
 const id=JSON.stringify([path,params,body])
 if(cache.get(id)?.until>Date.now())return cache.get(id).data
 const res=await fetch('https://api.isthereanydeal.com/'+path+'?'+new URLSearchParams({...params,key}),{
   method:body?'POST':'GET',headers:{'Content-Type':'application/json'},
   body:JSON.stringify(body),signal:AbortSignal.timeout(12000)})
 if(!res.ok)throw Error('IsThereAnyDeal HTTP '+res.status)
 const data=await res.json()
 if(cache.size>=200)cache.delete(cache.keys().next().value)
 cache.set(id,{until:Date.now()+(path.includes('shops')?3600000:300000),data})
 return data
}
export async function offers({region,store,title,min=1},get=api){
 if(get===api&&!process.env.ITAD_KEY)return feedOffers({region,store,title,min})
 const params={country:region}
 if(store && store!=='semua'){
   const shops=await get('service/shops/v1',{country:region})
   const match=shops.find(s=>s.title.toLowerCase().replace(/[^a-z]/g,'').startsWith(store))
   if(!match)throw Error('Toko tidak tersedia untuk region '+region)
   params.shops=String(match.id)
 }
 let rows
 if(title){
   const games=await get('games/search/v1',{title,results:8})
   if(!games.length)return []
   const prices=await get('games/prices/v3',{...params,deals:true,vouchers:false},games.map(g=>g.id))
   rows=games.flatMap(g=>(prices.find(p=>p.id===g.id)?.deals||[]).map(deal=>({...g,deal})))
 }else{
   const data=await get('deals/v2',{...params,limit:200,sort:'-time'})
   rows=data.list??data.deals??data
 }
 return fresh(rows.map(g=>normalize(g,region)),{min})
}
const option=(name,description,type=3,required=false,extra={})=>({name,description,type,required,...extra})
const pick=(name,values,required=false)=>option(name,'Pilih '+name,3,required,{choices:values.map(value=>({name:value,value}))})
const number=(name,max,min=0,required=true)=>option(name,name+' ('+min+'–'+max+')',4,required,{min_value:min,max_value:max})
const user=option('anggota','Pilih anggota',6,true)
const sub=(name,description,options=[])=>({type:1,name,description,options})
const cmd=(name,description,options=[])=>({name,description,options,contexts:[0]})
const filters=[pick('region',['ID','US']),pick('toko',['semua','steam','epic','gog','humble','fanatical']),number('diskon',100,1,false)]
const title=option('judul','Nama game',3,false,{min_length:1,max_length:80})
export const actions={
 nama:'Ganti nama',limit:'Batas anggota',lock:'Kunci',unlock:'Buka kunci',hide:'Sembunyikan',show:'Tampilkan',
 trust:'Izinkan',untrust:'Cabut izin',block:'Blokir',unblock:'Buka blokir',kick:'Keluarkan',transfer:'Alihkan',
 claim:'Ambil alih',info:'Info ruang',bitrate:'Bitrate',region:'Region suara',hapus:'Hapus ruang'}
const panelOptions=[option('channel','Channel panel role',7,true,{channel_types:[0]}),option('emoji','Emoji Unicode atau emoji server',3,true,{max_length:80})]
export const commands=[
 cmd('autorole','Kelola role dengan reaksi',[
   sub('tambah','Tambahkan pilihan ke panel',[...panelOptions,option('role','Role komunitas',8,true)]),
   sub('hapus','Hapus satu pilihan',panelOptions),sub('sinkron','Periksa panel dan sinkronkan reaksi biasa',[panelOptions[0]]),sub('daftar','Tampilkan aturan aktif')]),
 cmd('dashboard','Buka panel web admin Kolega'),
 cmd('bantuan','Panduan Kolega'),
 cmd('search','Cari lagu atau artis di YouTube Music',[option('judul','Kata kunci',3,true,{max_length:80})]),
 cmd('seek','Pindah ke posisi dalam detik (Lavalink)',[number('detik',86400)]),
 cmd('replay','Ulangi lagu saat ini'),
 cmd('previous','Putar lagu sebelumnya'),
 cmd('history','Riwayat sesi ini'),
 cmd('autoplay','Lanjutkan dengan lagu YouTube Music dari artis yang sama',[pick('mode',['aktif','mati'],true)]),
 cmd('sleep','Berhenti otomatis, 0 untuk membatalkan',[number('menit',180)]),
 cmd('dj','Atur role DJ, kosongkan untuk menonaktifkan',[option('role','Role DJ',8)]),
 cmd('stay','Mode 24/7',[pick('mode',['aktif','mati'],true)]),
 cmd('efek','Equalizer mulai lagu berikutnya',[pick('mode',['normal','bass','vokal','treble'],true)]),
 cmd('favorit','Simpan atau lepas favorit lagu YouTube Music aktif'),
 cmd('playlist','Playlist pribadi per server',[pick('aksi',['tambah','lihat','putar','hapus','daftar'],true),option('nama','Nama playlist, default favorit',3,false,{max_length:32}),number('nomor',50,1,false)]),
 cmd('play','Putar lagu dari YouTube Music',[option('judul','Judul, artis, atau tautan YouTube Music',3,true,{max_length:100})]),
 ...Object.entries({queue:'Lihat antrean',nowplaying:'Sedang diputar',pause:'Jeda',resume:'Lanjut',skip:'Lewati',stop:'Kosongkan dan keluar',shuffle:'Acak antrean'}).map(([n,d])=>cmd(n,d)),
 cmd('loop','Mode pengulangan',[pick('mode',['mati','satu','semua'],true)]),
 cmd('volume','Atur volume',[number('persen',100)]),
 cmd('remove','Hapus nomor antrean',[number('nomor',50,1)]),
 cmd('promo','Promo game regional',[
 sub('cari','Cari diskon game',[{...title,required:true},...filters]),
 sub('terbaru','Promo aktif terbaru',filters),
 sub('atur','Aktifkan notifikasi untuk server',[option('channel','Tujuan notifikasi',7,true,{channel_types:[0,5]}),...filters,title,number('menit',1440,15,false),pick('kirim',['bot','webhook'])]),
 sub('uji','Kirim uji ke channel promo'),sub('status','Lihat pengaturan'),sub('mati','Matikan notifikasi')]),
 cmd('voice','Kelola ruang sementara',[
 sub('setup','Pilih lobi pembuat ruang sementara',[option('lobi','Voice channel dalam kategori',7,true,{channel_types:[2]})]),
 sub('panel','Tampilkan kembali panel di chat ruang ini'),
 sub('nonaktif','Hentikan pembuatan ruang baru'),
 ...Object.entries(actions).map(([n,d])=>sub(n,d,({
 nama:[option('teks','Nama ruang',3,true,{min_length:1,max_length:80})],
 limit:[number('jumlah',99)],bitrate:[number('kbps',384,8)],
 region:[pick('lokasi',['auto','singapore','hongkong','japan','sydney','us-west','us-east','rotterdam'],true)]
 })[n]||(['trust','untrust','block','unblock','kick','transfer'].includes(n)?[user]:[])))])]
