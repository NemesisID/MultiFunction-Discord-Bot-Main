import {accent} from './theme.mjs'
import {randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'
const searches=new Map()
const button=(id,label,style=2,disabled=false)=>({type:2,custom_id:id,label,style,disabled})
const row=(...components)=>({type:1,components})
const clean=s=>String(s).replace(/[*_`~|<>@\[\]\\]/g,'').slice(0,100)
const clock=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
export function playerPanel(a,message,banner=true){
 const state={idle:'Menyiapkan',buffering:'Memuat',paused:'Dijeda',autopaused:'Dijeda',playing:'Diputar'}[a.state]||'Pemutar'
 const progress=a.duration?Math.min(16,Math.floor(a.elapsed/a.duration*16)):0
 return {
   content:message,
   files:banner?[{attachment:fileURLToPath(new URL('kolega.png',import.meta.url)),name:'kolega.png'}]:[],
   embeds:[{color:accent,author:{name:'KOLEGA   /   '+a.engine.toUpperCase()+'   /   '+a.source},
     title:clean(a.playing||'Antrean kosong'),
     description:'**'+state+'**  ·  <#'+a.channel+'>\n`'+'█'.repeat(progress)+'░'.repeat(16-progress)+'`  '+clock(a.elapsed)+(a.duration?' / '+clock(a.duration):'')+
       '\n'+a.volume+'%  ·  '+a.queue.length+' antrean  ·  loop '+a.loop+(a.requested?'\nPilihan '+clean(a.requested):''),
     image:banner?{url:'attachment://kolega.png'}:undefined,footer:{text:'Status saat dikirim   /   Kontrol berlaku untuk lagu aktif'}}],
   components:[row(button('m:previous','Sebelum'),button('m:pause','Jeda'),button('m:resume','Lanjut',1),button('m:skip','Lewati'),button('m:stop','Stop',4)),
     row(button('m:replay','Ulang'),button('m:favorit','Favorit'),button('m:queue','Antrean'),button('m:history','Riwayat'))]
 }
}
export function searchPanel(i,{hits:tracks,notice,url}){
 if(!tracks.length&&!url)return {content:notice,components:[]}
 const query=i.options.getString('judul')
 if(!tracks.length)return {content:notice,components:[row({type:2,style:5,label:'Cari di YouTube Music',url})]}
 for(const [k,v] of searches)if(v.until<Date.now())searches.delete(k)
 if(searches.size>=200)searches.delete(searches.keys().next().value)
 const key=randomUUID()
 const data={query,tracks,original:tracks,artists:false,page:0,user:i.user.id,guild:i.guildId,until:Date.now()+120000}
 searches.set(key,data)
 return results(key,data)
}
function artistChoices(d){
 return [...new Set(d.original.map(t=>t.artist).filter(Boolean))].map(name=>({name}))
}
function results(key,d){
 const hits=d.tracks.slice(d.page*5,d.page*5+5)
 const pages=Math.ceil(d.tracks.length/5)
 return {
   embeds:[{author:{name:'KOLEGA   /   YOUTUBE MUSIC'},title:(d.artists?'ARTIS':'LAGU')+'   /   '+clean(d.query),color:accent,
     description:hits.map(({name},n)=>'**0'+(n+1)+'**   '+clean(name)).join('\n\n'),
     footer:{text:'Halaman '+(d.page+1)+' / '+pages+'    ·    Putar memasukkan lagu ke antrean voice'}}],
   components:[row(...hits.map((t,n)=>d.artists?button('find:'+key+':'+n,'0'+(n+1),1):{type:2,style:5,label:'Buka 0'+(n+1),url:t.url})),
     row(...hits.map((t,n)=>button('p:'+key+':'+n,'Putar 0'+(n+1),1,!!d.artists))),
     row(button('find:'+key+':songs','Lagu'),button('find:'+key+':artist','Artis',2,!artistChoices(d).length),button('find:'+key+':prev','Sebelum',2,!d.page),button('find:'+key+':next','Berikutnya',2,d.page+1===pages))]
 }
}
export function choose(i){
 const [,key,action]=i.customId.split(':')
 const d=searches.get(key)
 if(!d||d.until<Date.now()||d.guild!==i.guildId||d.user!==i.user.id)return {error:'Gunakan /search untuk membuat pencarian baru.'}
 if(['songs','artist'].includes(action)){
   d.artists=action==='artist'
   d.page=0
   d.tracks=d.artists?artistChoices(d):d.original
   return {page:results(key,d)}
 }
 if(['prev','next'].includes(action)){
   d.page=Math.max(0,Math.min(Math.ceil(d.tracks.length/5)-1,d.page+(action==='next'?1:-1)))
   return {page:results(key,d)}
 }
 const choice=d.tracks[d.page*5+Number(action)]
 if(choice&&d.artists){
   d.artists=false
   d.page=0
   d.tracks=d.original.filter(t=>t.artist===choice.name)
   if(!d.tracks.length)return {error:'Artis tidak tersedia.'}
   return {page:results(key,d)}
 }
 return {error:'Gunakan tombol Buka untuk mendengarkan di YouTube Music.'}
}
// Tautan lagu yang sedang ditunjuk tombol Putar.
export function picked(i){
 const [,key,action]=i.customId.split(':')
 const d=searches.get(key)
 if(!d||d.until<Date.now()||d.guild!==i.guildId||d.user!==i.user.id||d.artists)return
 return d.tracks[d.page*5+Number(action)]?.url
}
