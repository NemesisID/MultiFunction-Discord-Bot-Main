import {createAudioPlayer,createAudioResource,joinVoiceChannel,entersState,VoiceConnectionStatus as Status,AudioPlayerStatus as Audio,StreamType} from '@discordjs/voice'
import {spawn} from 'node:child_process'
import {existsSync} from 'node:fs'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import {nextTrack} from './core.mjs'
import * as lava from './lavalink.mjs'
import {playbackEnabled,youtubeEnabled,publicSearchEnabled} from './audio-config.mjs'
import {findCommons} from './commons.mjs'
import {lookup,resolve,vote,library,hasLibrary,matchRecording} from './catalog.mjs'
const effects={bass:'bass=g=6',vokal:'equalizer=f=2500:t=q:w=1:g=4',treble:'treble=g=4'}
const sessions=new Map()
let clientRef
export function startAudio(client){
 clientRef=client
 if(!playbackEnabled()&&!youtubeEnabled())return
 lava.configure(client,()=>{
   for(const s of sessions.values())if(s.remote)close(s)
 })
}
export function status(id){
 const s=sessions.get(id)
 if(!s)return
 const state=s.remote?(!s.current?'idle':s.paused?'paused':s.started?'playing':'buffering'):s.player.state.status
 return {engine:s.remote?'Lavalink':'FFmpeg',autoplay:s.autoplay,seekable:!!s.current?.seekable,requested:s.current?.requested,source:s.current?.source||(s.current?.id?'Katalog':'Unggahan'),elapsed:s.remote?(s.started?Math.floor((s.remote.position||0)/1000):0):Math.floor((s.player.state.resource?.playbackDuration||0)/1000),duration:s.current?.duration,channel:s.channel,playing:s.current?.name,queue:s.queue.map(t=>t.name),volume:Math.round(s.volume*100),loop:s.loop,state}
}
const audio=/\.(mp3|wav|ogg|flac|m4a|aac|opus)$/i
// Keep signed attachment URLs in memory only, scoped to the uploader and guild.
const uploads=new Map()
setInterval(()=>{
 const now=Date.now()
 for(const [key,item] of uploads)if(item.until<=now)uploads.delete(key)
},60000).unref()
const uploadKey=(i,title)=>JSON.stringify([i.guild.id,i.user.id,title.trim().toLowerCase().replace(/\s+/g,' ')])
function rememberUpload(i,title,track){
 const key=uploadKey(i,title)
 const expiry=Number.parseInt(new URL(track.url).searchParams.get('ex'),16)*1000
 const until=Math.min(Date.now()+1800000,expiry||Infinity)
 uploads.delete(key)
 if(uploads.size>=256)uploads.delete(uploads.keys().next().value)
 uploads.set(key,{track,until})
}
async function fromTitle(i,title){
 const key=uploadKey(i,title)
 const upload=uploads.get(key)
 if(upload?.until>Date.now())return upload.track
 uploads.delete(key)
 // Tautan YouTube Music langsung tidak perlu dicari ulang.
 const link=lava.watchUrl(title)
 if(link)return youtubeEnabled()?lava.youtubeTrack({ytId:link}):'Pencarian YouTube Music nonaktif.'
 const own=resolve(title)
 if(own)return own
 if(title.includes('://'))return 'Masukkan judul atau artis, tanpa URL.'
 const {hits,notice}=await lava.youtubeSearch(title,{nodeOnly:true})
 const first=hits[0]
 // Hasil YouTube Music diputar apa adanya selama node siap.
 if(first&&lava.online())return lava.youtubeTrack(first)
 const match=matchRecording(first)
 if(match)return match
 if(publicSearchEnabled()){
   try{
     const recording=await findCommons(title)
     if(recording)return recording
   }catch(e){
     console.warn('Pencarian CC0 gagal',e.name,e.message?.match(/HTTP \d+/)?.[0]||'')
     return 'Pencarian rekaman CC0 sedang tidak tersedia. Coba lagi nanti.'
   }
 }
 const message=first?'YouTube Music menemukan **'+first.name.replace(/[*_`~|<>@\[\]\\]/g,'')+'**. Node Lavalink belum siap sehingga audio belum bisa diantrekan.':
   publicSearchEnabled()?'Tidak ada rekaman CC0 yang cocok. Coba judul atau nama komponis lain.':
   youtubeEnabled()?notice:'Pencarian daring nonaktif dan judul tidak ditemukan di pustaka.'
 return message+'\nGunakan **/play** dengan opsi **file** dan **judul** untuk memutar unggahanmu. Judul bisa dipakai lagi hingga 30 menit.'
}
function close(s){
 if(sessions.get(s.guild)!==s)return
 sessions.delete(s.guild)
 clearTimeout(s.sleep);clearTimeout(s.timer);s.abort?.abort()
 if(s.remote)return lava.leave(s.guild)
 s.proc?.kill();s.player.stop(true)
 if(s.conn.state.status!==Status.Destroyed)s.conn.destroy()
}
export function checkListeners(g){
 const s=sessions.get(g.id)
 if(s&&!s.db.stay&&!g.channels.cache.get(s.channel)?.members.some(m=>!m.user.bot)){
   delete s.db.playback;s.save();close(s)
 }
}
// Autoplay: lagu YouTube dicari dari artisnya, pustaka tetap diprioritaskan untuk katalog.
async function pickNext(s){
 const last=s.history.at(-1)
 if(!s.autoplay||!last||s.failures>=3)return
 const recent=new Set(s.history.slice(-10).map(t=>t.id||t.ytId).filter(Boolean))
 if(lava.isYouTubeTrack(last)){
   const {hits}=await lava.youtubeSearch(last.artist||last.title,{nodeOnly:true}).catch(()=>({hits:[]}))
   const pool=hits.filter(h=>!recent.has(h.ytId))
   if(!pool.length)return
   const hit=pool[Math.floor(Math.random()*Math.min(pool.length,10))]
   return {...lava.youtubeTrack(hit),text:last.text,requested:'Autoplay'}
 }
 const choices=library().map(t=>lookup(t.value.slice(1))).filter(t=>(!s.remote||lava.allowed(t))&&!recent.has(t.id))
 const same=choices.filter(t=>t.artist===last.artist)
 const pool=same.length?same:choices
 if(!pool.length)return
 return {...pool[Math.floor(Math.random()*pool.length)],text:last.text,requested:'Autoplay'}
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
 s.abort?.abort();s.proc?.kill()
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
   if(s.remote){
     await lava.playRemote(s,track,abort.signal)
     return
   }
   const timer=setTimeout(()=>abort.abort(Error('timeout')),20000)
   let response
   try{response=await fetch(track.url,{signal:abort.signal,redirect:'error'})}finally{clearTimeout(timer)}
   if(!response.ok){await response.body?.cancel();throw Error('Audio tidak tersedia')}
   const input=Readable.fromWeb(response.body)
   if(abort.signal.aborted){input.destroy();return}
   const local='node_modules/ffmpeg-static/ffmpeg'+(process.platform==='win32'?'.exe':'')
   const binary=process.env.FFMPEG_PATH||(existsSync(local)?'./'+local:'ffmpeg')
   const p=s.proc=spawn(binary,['-nostdin','-v','error','-protocol_whitelist','pipe','-i','pipe:0','-vn',...(effects[s.db.effect]?['-af',effects[s.db.effect]]:[]),'-ac','2','-ar','48000','-f','s16le','pipe:1'],{stdio:['pipe','pipe','ignore']})
   p.on('error',err=>{
     if(!abort.signal.aborted)track.text?.send('FFmpeg tidak bisa dijalankan ('+(err.code||'error')+'). Periksa instalasi di VPS.').catch(()=>{})
     p.stdout.destroy()
   })
   pipeline(input,p.stdin,{signal:abort.signal}).catch(()=>p.kill())
   const resource=createAudioResource(p.stdout,{inputType:StreamType.Raw,inlineVolume:true})
   resource.volume.setVolume(s.volume)
   s.player.play(resource)
   await entersState(s.player,Audio.Playing,15000)
   if(!abort.signal.aborted)s.failures=0
 }catch(e){
   if(s.abort!==abort||sessions.get(s.guild)!==s)return
   if(s.remote){remoteFailure(s,e?.detail||e?.message||e?.name);return}
   s.loop='mati'
   track.text?.send(track.source?'Rekaman CC0 tidak dapat dibaca. Coba judul lain.':'Audio tidak dapat diputar. Periksa file atau unggah ulang.').catch(()=>{})
   if(!s.player.stop(true)){s.failures++;void advance(s,true)}
 }
}
function persist(s){
 const all=[s.current,...s.queue].filter(Boolean)
 const ids=all.filter(t=>t?.id).map(t=>t.id)
 const yt=all.filter(t=>t?.ytId).map(t=>t.ytId)
 s.db.playback=ids.length||yt.length||s.db.stay?{ids,yt,channel:s.channel,loop:s.loop,volume:s.volume}:undefined
 s.save()
}
function remoteFailure(s,detail=''){
 if(sessions.get(s.guild)!==s)return
 const text=String(detail||'').replace(/\s+/g,' ').slice(0,120)
 console.warn('Lavalink gagal',s.guild,s.current?.name||'',text)
 const queue=[s.current,...s.queue].filter(Boolean)
 if(queue.length&&queue.every(t=>!lava.isYouTubeTrack(t))){
   const guild=clientRef?.guilds.cache.get(s.guild)
   const channel=guild?.channels.cache.get(s.channel)
   if(guild&&channel?.type===2){
     const prior={loop:s.loop,volume:s.volume}
     const leaving=close(s)
     void Promise.resolve(leaving).catch(()=>{}).then(()=>{
       if(!sessions.has(guild.id))return connect(guild,channel,s.db,s.save,queue,prior,true)
     }).catch(()=>{})
     return
   }
 }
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
async function connect(g,c,db,save,queue,prior={},force=false){
 const base={channel:c.id,guild:g.id,queue,loop:prior.loop??'mati',volume:prior.volume??0.6,db,save,votes:new Set(),history:[],sequence:0,failures:0,autoplay:false}
 if(!force&&lava.online()&&queue.every(lava.allowed)){
   let remote
   try{remote=await lava.join(g,c)}catch(err){console.warn('Voice Lavalink gagal',g.id,c.id,err.code||err.name);return}
   const s={...base,remote}
   sessions.set(g.id,s)
   lava.bindRemote(s,(failed,reason)=>{
     if(failed)return remoteFailure(s,reason)
     s.failures=0
     void advance(s)
   },()=>close(s))
   void advance(s)
   return s
 }
 let conn
 try{conn=joinVoiceChannel({guildId:g.id,channelId:c.id,adapterCreator:g.voiceAdapterCreator,selfDeaf:true})}
 catch(err){console.warn('Voice join',err.code||err.name);return}
 const player=createAudioPlayer()
 const s={...base,conn,player}
 sessions.set(g.id,s)
 conn.on('error',err=>{console.warn('Voice FFmpeg gagal',g.id,c.id,err.code||err.name);close(s)})
 conn.on(Status.Disconnected,()=>close(s))
 player.on(Audio.Idle,old=>{
   if(s.manual)return
   if(old.status===Audio.Buffering||s.skip){
     s.failures++
     s.loop='mati'
     s.current?.text?.send('Gagal membaca audio. Periksa format file dan instalasi FFmpeg di VPS.').catch(()=>{})
   }
   void advance(s,s.skip||old.status===Audio.Buffering)
 })
 player.on('error',()=>{s.loop='mati';s.skip=true})
 conn.subscribe(player)
 try{await entersState(conn,Status.Ready,20000)}catch{
   console.warn('Voice FFmpeg belum siap',g.id,c.id,conn.state.status)
   close(s);return
 }
 if(sessions.get(g.id)!==s)return
 void advance(s)
 return s
}
export async function restore(g,db,save){
 if(!playbackEnabled())return
 const p=db.playback
 if(!p||sessions.has(g.id)||db.retryAt>Date.now())return
 const c=g.channels.cache.get(p.channel)
 if(c?.type!==2||!db.stay&&!c.members.some(m=>!m.user.bot))return
 const yt=p.yt||[]
 if(yt.length&&(!lava.online()||!youtubeEnabled()))return
 const tracks=[...p.ids.map(lookup),...yt.map(id=>lava.youtubeTrack({ytId:id}))].filter(Boolean).map(t=>({...t}))
 if((p.ids.length||yt.length)&&!tracks.length)return
 await connect(g,c,db,save,tracks,p)
}
function personal(i,db,save,s,k){
 const o=i.options,action=k==='favorit'?'toggle':o.getString('aksi')
 const name=(k==='favorit'?'favorit':o.getString('nama')?.trim()||'favorit').toLowerCase()
 const lists=db.lists?.[i.user.id]||[]
 if(action==='daftar')return lists.map(l=>l.name+' ('+(l.ids.length+(l.yt?.length||0))+')').join('\n')||'Belum ada playlist.'
 let list=lists.find(l=>l.name===name)
 if(action==='tambah'||action==='toggle'){
   const id=s?.current?.id,yt=s?.current?.ytId
   if(!id&&!yt)return 'Putar lagu terlebih dahulu.'
   if(!list){
     if(lists.length>=20)return 'Maksimal 20 playlist.'
     list={name,ids:[],yt:[]}
     lists.push(list)
     db.lists??={}
     db.lists[i.user.id]=lists
   }
   list.yt??=[]
   const bucket=id?list.ids:list.yt,key=id||yt
   if(bucket.includes(key)){
     if(action!=='toggle')return 'Lagu sudah tersimpan.'
     bucket.splice(bucket.indexOf(key),1)
     if(!list.ids.length&&!list.yt.length)lists.splice(lists.indexOf(list),1)
     save();return 'Dihapus dari favorit.'
   }
   if(list.ids.length+list.yt.length>=50)return 'Playlist penuh.'
   bucket.push(key);save();return 'Disimpan di '+name
 }
 if(!list)return 'Playlist tidak ditemukan.'
 const view=[...list.ids.map(id=>lookup(id)?.name||'Tidak tersedia'),...(list.yt||[]).map(id=>'YouTube Music · '+id)]
 if(action==='lihat')return view.map((n,x)=>(x+1)+'. '+n.slice(0,34)).join('\n')||'Playlist kosong.'
 if(action==='hapus'){
   const n=o.getInteger('nomor')
   if(!n||n<1||n>view.length)return 'Masukkan nomor lagu yang valid.'
   if(n<=list.ids.length)list.ids.splice(n-1,1)
   else list.yt.splice(n-list.ids.length-1,1)
   if(!list.ids.length&&!list.yt.length)lists.splice(lists.indexOf(list),1)
   save();return 'Lagu dihapus.'
 }
 const tracks=[...list.ids.map(lookup).filter(Boolean),...(list.yt||[]).map(id=>lava.youtubeTrack({ytId:id})).filter(Boolean)]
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
   if(!on&&!s&&db.playback&&!db.playback.ids.length&&!db.playback.yt?.length)delete db.playback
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
   let batch,uploadTitle
   if(k==='playlist'){
     batch=personal(i,db,save,s,k)
     if(typeof batch==='string')return batch
   }else{
     const file=o.getAttachment('file'),title=o.getString('judul'),collection=o.getString('koleksi')
     if(collection&&(file||title))return 'Gunakan koleksi secara terpisah dari judul dan file.'
     let track
     if(file){
       if(!audio.test(file.name)||file.size>50*1024*1024||new URL(file.url).origin!=='https://cdn.discordapp.com')return 'Pilih file audio Discord hingga 50 MB.'
       uploadTitle=title?.trim()||file.name.replace(audio,'').slice(0,100)
       track={name:title?.trim()||file.name,url:file.url}
     }else if(collection){
       track=resolve(collection)
       if(!track)return hasLibrary()?'Tidak ada audio yang cocok di koleksi.':'Koleksi server belum terhubung.'
     }else if(title?.trim()){
       track=await fromTitle(i,title)
       if(typeof track==='string')return track
       if(i.member.voice.channel?.id!==c.id)return 'Ruang suara berubah ketika mencari. Ulangi /play dari ruang yang kamu tuju.'
       s=sessions.get(g.id)
       if(s&&s.channel!==c.id)return 'Kolega sudah aktif di ruang lain.'
     }else return 'Masukkan judul, lampirkan file audio atau pilih koleksi.'
     batch=[track]
   }
   if(g.members?.me&&!c.permissionsFor(g.members.me)?.has(['ViewChannel','Connect','Speak']))return 'Kolega perlu View Channel, Connect dan Speak di ruang ini.'
   if((s?.queue.length||0)+batch.length>50)return 'Antrean penuh.'
   if(batch.some(lava.isYouTubeTrack)&&!youtubeEnabled())return 'Pencarian YouTube Music nonaktif.'
   if(batch.some(lava.isYouTubeTrack)&&!lava.online())return 'Lagu YouTube Music memerlukan node Lavalink yang terhubung.'
   if(s?.remote&&!batch.every(lava.allowed))return 'Sesi ini memakai mesin berbeda. Hentikan dengan /stop lalu ulangi /play.'
   if(s&&!s.remote&&batch.some(lava.isYouTubeTrack))return 'Sesi ini memakai FFmpeg. Hentikan dengan /stop lalu ulangi /play untuk YouTube Music.'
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
   if(uploadTitle)rememberUpload(i,uploadTitle,batch[0])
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
   if(o.getString('mode')==='aktif'&&!library().length&&!youtubeEnabled())return 'Autoplay memerlukan pustaka atau YouTube Music.'
   s.autoplay=o.getString('mode')==='aktif';return 'Autoplay • '+o.getString('mode')}
 if(k==='sleep'){
   clearTimeout(s.sleep)
   const minutes=o.getInteger('menit')
   if(minutes)s.sleep=setTimeout(()=>finish(s),60000*minutes)
   return minutes?'Berhenti dalam '+minutes+' menit.':'Timer dibatalkan.'
 }
 if(k==='seek'){
   if(!s.remote||!s.current.seekable)return 'Audio ini tidak mendukung seek.'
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
   if(s.remote){
     s.ref=null
     s.abort?.abort()
     await s.remote.stopTrack().catch(()=>{})
   }else{
     s.abort?.abort()
     s.manual=true
     s.player.stop(true)
     s.manual=false
   }
   if(k==='previous')s.queue.unshift(s.current)
   void advance(s,true,k==='previous'?s.history.pop():k==='replay'?s.current:null)
   return 'Berhasil • '+k
 }
 if(s.remote&&['pause','resume','volume'].includes(k)){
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
 if(k==='pause'&&!s.player.pause())return 'Audio belum bisa dijeda.'
 if(k==='resume'&&!s.player.unpause())return 'Audio tidak sedang dijeda.'
 if(k==='volume'){s.volume=o.getInteger('persen')/100;s.player.state.resource?.volume?.setVolume(s.volume)}
 if(k==='loop')s.loop=o.getString('mode')
 if(k==='remove'&&!s.queue.splice(o.getInteger('nomor')-1,1).length)return 'Nomor tidak ditemukan.'
 if(k==='shuffle')for(let n=s.queue.length-1;n>0;n--){
   const j=Math.floor(Math.random()*(n+1))
   ;[s.queue[n],s.queue[j]]=[s.queue[j],s.queue[n]]
 }
 persist(s)
 return 'Berhasil • '+k
}
