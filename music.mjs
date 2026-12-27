import {nextTrack,vote} from './core.mjs'
import * as lava from './lavalink.mjs'
import {playbackEnabled,youtubeEnabled} from './audio-config.mjs'
const sessions=new Map()
export function startAudio(client){
 if(!playbackEnabled()&&!youtubeEnabled())return
 lava.configure(client,()=>{
   for(const s of sessions.values())close(s)
 })
}
export function status(id){
 const s=sessions.get(id)
 if(!s)return
 const state=!s.current?'idle':s.paused?'paused':s.started?'playing':'buffering'
 return {engine:'Lavalink',autoplay:s.autoplay,seekable:!!s.current?.seekable,requested:s.current?.requested,source:s.current?.source||'YouTube Music',elapsed:s.started?Math.floor((s.remote.position||0)/1000):0,duration:s.current?.duration,channel:s.channel,playing:s.current?.name,queue:s.queue.map(t=>t.name),volume:Math.round(s.volume*100),loop:s.loop,state}
}
async function fromTitle(title){
 if(!youtubeEnabled())return 'Pencarian YouTube Music nonaktif.'
 const link=lava.watchUrl(title)
 if(link)return lava.youtubeTrack({ytId:link})
 if(title.includes('://'))return 'Masukkan judul atau artis, tanpa URL.'
 const {hits,notice}=await lava.youtubeSearch(title)
 const first=hits[0]
 if(first&&lava.online())return lava.youtubeTrack(first)
 if(first)return 'YouTube Music menemukan **'+first.name.replace(/[*_`~|<>@\[\]\\]/g,'')+'**. Node Lavalink belum siap sehingga audio belum bisa diantrekan.'
 return notice
}
function close(s){
 if(sessions.get(s.guild)!==s)return
 sessions.delete(s.guild)
 clearTimeout(s.sleep);clearTimeout(s.timer);s.abort?.abort()
 return lava.leave(s.guild)
}
export function checkListeners(g){
 const s=sessions.get(g.id)
 if(s&&!s.db.stay&&!g.channels.cache.get(s.channel)?.members.some(m=>!m.user.bot))hold(s)
}
// Bot dikeluarkan / channel dibubarkan: stop audio tapi simpan checkpoint antrean per server.
function hold(s){
 persist(s)
 if(s.db.playback){s.db.playback.held=true;s.save()}
 close(s)
}
async function pickNext(s){
 const last=s.history.at(-1)
 if(!s.autoplay||!last||s.failures>=3)return
 const recent=new Set(s.history.slice(-10).map(t=>t.ytId).filter(Boolean))
 const {hits}=await lava.youtubeSearch(last.artist||last.title).catch(()=>({hits:[]}))
 const pool=hits.filter(h=>!recent.has(h.ytId))
 if(!pool.length)return
 const hit=pool[Math.floor(Math.random()*Math.min(pool.length,10))]
 return {...lava.youtubeTrack(hit),text:last.text,requested:'Autoplay'}
}
function finish(s){
 s.db.stay=false;delete s.db.playback;s.save();close(s)
}
function resetRemote(s){
 s.ref=null
 s.started=false
 s.paused=false
}
async function advance(s,skip=false,forced){
 if(sessions.get(s.guild)!==s)return
 clearTimeout(s.timer)
 s.abort?.abort()
 if(s.current&&!forced){
   s.history.push(s.current)
   if(s.history.length>20)s.history.shift()
 }
 resetRemote(s)
 s.current=forced||nextTrack(s,skip)||await pickNext(s)
 s.skip=false;s.votes.clear();persist(s)
 if(!s.current){
   if(!s.db.stay)s.timer=setTimeout(()=>{if(!s.db.stay)close(s)},60000)
   return
 }
 const track=s.current
 const abort=s.abort=new AbortController()
 try{
   await lava.playRemote(s,track,abort.signal)
 }catch(e){
   if(s.abort!==abort||sessions.get(s.guild)!==s)return
   remoteFailure(s,e?.detail||e?.message||e?.name)
 }
}
function persist(s){
 const yt=[s.current,...s.queue].filter(Boolean).map(t=>t?.ytId).filter(Boolean)
 s.db.playback=yt.length||s.db.stay?{yt,channel:s.channel,loop:s.loop,volume:s.volume}:undefined
 s.save()
}
function remoteFailure(s,detail=''){
 if(sessions.get(s.guild)!==s)return
 const text=String(detail||'').replace(/\s+/g,' ').slice(0,120)
 console.warn('Lavalink gagal',s.guild,s.current?.name||'',text)
 s.loop='mati'
 const reason=text?' ('+text.replace(/[*_`~|<>@\[\]\\]/g,'')+')':''
 s.current?.text?.send('Node gagal memutar audio'+reason+'. '+(s.failures>=2?'Antrean disimpan. Pemutaran dicoba ulang nanti.':'Melewati lagu.')).catch(()=>{})
 if(++s.failures>=3){
   s.db.retryAt=Date.now()+300000
   persist(s)
   close(s);return
 }
 void advance(s,true)
}
async function connect(g,c,db,save,queue,prior={}){
 const base={channel:c.id,guild:g.id,queue,loop:prior.loop??'mati',volume:prior.volume??0.6,db,save,votes:new Set(),history:[],sequence:0,failures:0,autoplay:false}
 if(!lava.online()||!queue.every(lava.allowed))return
 let remote
 try{remote=await lava.join(g,c)}catch(err){console.warn('Voice Lavalink gagal',g.id,c.id,err.code||err.name);return}
 const s={...base,remote}
 sessions.set(g.id,s)
 lava.bindRemote(s,(failed,reason)=>{
   if(failed)return remoteFailure(s,reason)
   s.failures=0
   void advance(s)
 },()=>{sessions.get(s.guild)===s?hold(s):close(s)})
 void advance(s)
 return s
}
export async function restore(g,db,save){
 if(!playbackEnabled()||!youtubeEnabled()||!lava.online())return
 const p=db.playback
 if(!p||p.held||sessions.has(g.id)||db.retryAt>Date.now())return
 const yt=p.yt||[]
 const tracks=yt.map(id=>lava.youtubeTrack({ytId:id})).filter(Boolean).map(t=>({...t}))
 if((p.ids?.length||yt.length)&&!tracks.length)return
 const c=g.channels.cache.get(p.channel)
 if(c?.type!==2||!db.stay&&!c.members.some(m=>!m.user.bot))return
 await connect(g,c,db,save,tracks,p)
}
function personal(i,db,save,s,k){
 const o=i.options,action=k==='favorit'?'toggle':o.getString('aksi')
 const name=(k==='favorit'?'favorit':o.getString('nama')?.trim()||'favorit').toLowerCase()
 const lists=db.lists?.[i.user.id]||[]
 if(action==='daftar')return lists.map(l=>l.name+' ('+(l.yt?.length||0)+')').join('\n')||'Belum ada playlist.'
 let list=lists.find(l=>l.name===name)
 if(action==='tambah'||action==='toggle'){
   const yt=s?.current?.ytId
   if(!yt)return 'Putar lagu terlebih dahulu.'
   if(!list){
     if(lists.length>=20)return 'Maksimal 20 playlist.'
     list={name,yt:[]}
     lists.push(list)
     db.lists??={}
     db.lists[i.user.id]=lists
   }
   list.yt??=[]
   if(list.yt.includes(yt)){
     if(action!=='toggle')return 'Lagu sudah tersimpan.'
     list.yt.splice(list.yt.indexOf(yt),1)
     if(!list.yt.length)lists.splice(lists.indexOf(list),1)
     save();return 'Dihapus dari favorit.'
   }
   if(list.yt.length>=50)return 'Playlist penuh.'
   list.yt.push(yt);save();return 'Disimpan di '+name
 }
 if(!list)return 'Playlist tidak ditemukan.'
 const view=(list.yt||[]).map(id=>'YouTube Music · '+id)
 if(action==='lihat')return view.map((n,x)=>(x+1)+'. '+n.slice(0,34)).join('\n')||'Playlist kosong.'
 if(action==='hapus'){
   const n=o.getInteger('nomor')
   if(!n||n<1||n>view.length)return 'Masukkan nomor lagu yang valid.'
   list.yt.splice(n-1,1)
   if(!list.yt.length)lists.splice(lists.indexOf(list),1)
   save();return 'Lagu dihapus.'
 }
 const tracks=(list.yt||[]).map(id=>lava.youtubeTrack({ytId:id})).filter(Boolean)
 return tracks.length?tracks:'Tidak ada lagu tersedia.'
}
export async function music(i,db,save,k=i.commandName){
 if(!playbackEnabled())return 'Pemutaran musik nonaktif di konfigurasi bot.'
 const g=i.guild,c=i.member.voice.channel,o=i.options
 let s=sessions.get(g.id)
 const admin=i.member.permissions.has('ManageGuild')
 const dj=admin||!!db.dj&&i.member.roles.cache.has(db.dj)
 if(k==='dj'){
   if(!admin)return 'Butuh izin Kelola Server.'
   const role=o.getRole('role')
   if(role?.id===g.id||role?.managed)return 'Pilih role komunitas.'
   db.dj=role?.id;save();return role?'DJ • '+role.name:'Pembatasan DJ mati.'
 }
 if(k==='playlist'&&['lihat','hapus','daftar'].includes(o.getString('aksi')))return personal(i,db,save,s,k)
 if(!c||c.type!==2)return 'Masuk ke voice channel biasa dahulu.'
 if(s&&c.id!==s.channel)return 'Kolega sedang aktif di <#'+s.channel+'>. Masuk ke ruang itu untuk mengontrol pemutar.'
 if(k==='stay'){
   if(!admin)return 'Butuh izin Kelola Server.'
   const on=o.getString('mode')==='aktif'
   if(on&&!s)return 'Mulai /play terlebih dahulu.'
   if(!on&&!s&&db.playback&&!(db.playback.yt?.length))delete db.playback
   db.stay=on
   if(s){
     if(on)clearTimeout(s.timer)
     persist(s)
     if(!on&&!s.current)close(s)
   }
   else save()
   return '24/7 • '+o.getString('mode')
 }
 if(k==='favorit'||k==='playlist'&&o.getString('aksi')==='tambah')return personal(i,db,save,s,k)
 if(k==='play'||k==='playlist'){
   let batch
   if(k==='playlist'){
     batch=personal(i,db,save,s,k)
     if(typeof batch==='string')return batch
   }else{
     const title=o.getString('judul')
     if(!title?.trim())return 'Masukkan judul, artis, atau tautan YouTube Music.'
     if(!youtubeEnabled())return 'Pencarian YouTube Music nonaktif.'
     const track=await fromTitle(title)
     if(typeof track==='string')return track
     if(i.member.voice.channel?.id!==c.id)return 'Ruang suara berubah ketika mencari. Ulangi /play dari ruang yang kamu tuju.'
     s=sessions.get(g.id)
     if(s&&s.channel!==c.id)return 'Kolega sudah aktif di ruang lain.'
     batch=[track]
     }
     if(!s&&db.playback?.held){
     const held=(db.playback.yt||[]).map(id=>lava.youtubeTrack({ytId:id})).filter(Boolean).map(t=>({...t}))
     if(held.length)batch=[...held,...batch]
     }
     if(g.members?.me&&!c.permissionsFor(g.members.me)?.has(['ViewChannel','Connect','Speak']))return 'Kolega perlu View Channel, Connect dan Speak di ruang ini.'
   if((s?.queue.length||0)+batch.length>50)return 'Antrean penuh.'
   if(!youtubeEnabled()||batch.some(t=>!lava.isYouTubeTrack(t)))return 'Pencarian YouTube Music nonaktif.'
   if(!lava.online())return 'Lagu YouTube Music memerlukan node Lavalink yang terhubung.'
   const queue=batch.map(t=>({...t,text:i.channel,requested:i.member.displayName||i.user.username}))
   const label=batch.length===1?batch[0].name:batch.length+' lagu'
   if(!s){
     delete db.retryAt
     if(!await connect(g,c,db,save,queue))return 'Gagal tersambung. Cek izin Connect, Speak dan UDP.'
   }else{
     s.queue.push(...queue)
     if(!s.current)void advance(s)
     else persist(s)
   }
   return 'Masuk antrean • '+label
 }
 if(db.dj&&!dj&&!['skip','nowplaying','queue','history'].includes(k))return 'Kontrol ini khusus DJ.'
 if(k==='efek'){db.effect=o.getString('mode');save();return 'Efek mulai lagu berikutnya • '+db.effect}
 if(k==='stop'){
   if(!s&&db.playback?.channel!==c.id)return 'Tidak ada sesi di channel ini.'
   if(s)finish(s)
   else{db.stay=false;delete db.playback;save()}
   return 'Pemutar berhenti.'
 }
 if(k==='history'&&s)return s.history.slice(-12).reverse().map(t=>t.name).join('\n')||'Riwayat kosong.'
 if(!s?.current)return 'Tidak ada audio yang diputar.'
 if(k==='autoplay'){
   if(o.getString('mode')==='aktif'&&!youtubeEnabled())return 'Autoplay memerlukan YouTube Music.'
   s.autoplay=o.getString('mode')==='aktif';return 'Autoplay • '+o.getString('mode')
 }
 if(k==='sleep'){
   clearTimeout(s.sleep)
   const minutes=o.getInteger('menit')
   if(minutes)s.sleep=setTimeout(()=>finish(s),60000*minutes)
   return minutes?'Berhenti dalam '+minutes+' menit.':'Timer dibatalkan.'
 }
 if(k==='seek'){
   if(!s.current.seekable)return 'Audio ini tidak mendukung seek.'
   const sec=o.getInteger('detik')
   if(s.current.duration&&sec>=s.current.duration)return 'Posisi melebihi durasi.'
   await s.remote.update({position:sec*1000,paused:s.paused})
   return 'Posisi • '+sec+' detik'
 }
 if(k==='skip'&&!dj){
   const needed=vote(s.votes,[...c.members.values()],i.user.id)
   if(s.votes.size<needed)return 'Vote skip • '+s.votes.size+'/'+needed
 }
 if(k==='nowplaying'||k==='queue'){
   const lines=['▶ '+s.current.name+' • '+Math.round(s.volume*100)+'% • loop '+s.loop]
   if(k==='queue')lines.push(...s.queue.map((t,n)=>(n+1)+'. '+t.name))
   return lines.join('\n').slice(0,1950)
 }
 if(['skip','previous','replay'].includes(k)){
   if(k==='previous'&&(!s.history.length||s.queue.length>=50))return 'Riwayat kosong atau antrean penuh.'
   s.ref=null
   s.abort?.abort()
   await s.remote.stopTrack().catch(()=>{})
   if(k==='previous')s.queue.unshift(s.current)
   void advance(s,true,k==='previous'?s.history.pop():k==='replay'?s.current:null)
   return 'Berhasil • '+k
 }
 if(['pause','resume','volume'].includes(k)){
   if(!s.started)return 'Tunggu audio mulai.'
   if(k==='volume'){
     const volume=o.getInteger('persen')
     await s.remote.update({volume,paused:s.paused})
     s.volume=volume/100;persist(s)
   }else{
     await s.remote.setPaused(k==='pause')
     s.paused=k==='pause'
   }
   return 'Berhasil • '+k
 }
 if(k==='loop')s.loop=o.getString('mode')
 if(k==='remove'&&!s.queue.splice(o.getInteger('nomor')-1,1).length)return 'Nomor tidak ditemukan.'
 if(k==='shuffle')for(let n=s.queue.length-1;n>0;n--){
   const j=Math.floor(Math.random()*(n+1))
   ;[s.queue[n],s.queue[j]]=[s.queue[j],s.queue[n]]
 }
 persist(s)
 return 'Berhasil • '+k
}
