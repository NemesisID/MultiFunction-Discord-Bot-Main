import {createAudioPlayer,createAudioResource,joinVoiceChannel,entersState,VoiceConnectionStatus as Status,AudioPlayerStatus as Audio,StreamType} from '@discordjs/voice'
import {spawn} from 'node:child_process'
import {createReadStream,readdirSync,existsSync} from 'node:fs'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import {nextTrack} from './core.mjs'
const sessions=new Map()
export function status(id){
 const s=sessions.get(id)
 return s&&{channel:s.channel,playing:s.current?.name,queue:s.queue.map(t=>t.name),volume:Math.round(s.volume*100),loop:s.loop,state:s.player.state.status}
}
const audio=/\.(mp3|wav|ogg|flac|m4a|aac|opus)$/i
export function library(query=''){
 if(!existsSync('music'))return []
 return readdirSync('music',{withFileTypes:true}).filter(f=>f.isFile()&&audio.test(f.name)&&f.name.length<=100&&f.name.toLowerCase().includes(query.toLowerCase())).map(f=>f.name)
}
function close(s){
 if(sessions.get(s.guild)!==s)return
 sessions.delete(s.guild)
 clearTimeout(s.timer);s.abort?.abort();s.proc?.kill();s.player.stop(true)
 if(s.conn.state.status!==Status.Destroyed)s.conn.destroy()
}
export function checkListeners(g){
 const s=sessions.get(g.id)
 if(s&&!g.channels.cache.get(s.channel)?.members.some(m=>!m.user.bot))close(s)
}
async function advance(s,skip=false){
 if(sessions.get(s.guild)!==s)return
 clearTimeout(s.timer)
 s.abort?.abort();s.proc?.kill()
 s.current=nextTrack(s,skip);s.skip=false
 if(!s.current){s.timer=setTimeout(()=>close(s),60000);return}
 const track=s.current
 const abort=s.abort=new AbortController()
 try{
   let input
   if(track.url){
     const response=await fetch(track.url,{signal:abort.signal,redirect:'error'})
     if(!response.ok)throw Error('Upload kedaluwarsa')
     input=Readable.fromWeb(response.body)
   }else input=createReadStream('music/'+track.name)
   if(abort.signal.aborted){input.destroy();return}
   const binary=existsSync('node_modules/ffmpeg-static/ffmpeg')?'./node_modules/ffmpeg-static/ffmpeg':'ffmpeg'
   const p=s.proc=spawn(binary,['-nostdin','-v','error','-protocol_whitelist','pipe','-i','pipe:0','-vn','-ac','2','-ar','48000','-f','s16le','pipe:1'],{stdio:['pipe','pipe','ignore']})
   p.on('error',()=>p.stdout.destroy())
   pipeline(input,p.stdin,{signal:abort.signal}).catch(()=>p.kill())
   const resource=createAudioResource(p.stdout,{inputType:StreamType.Raw,inlineVolume:true})
   resource.volume.setVolume(s.volume)
   s.player.play(resource)
   await entersState(s.player,Audio.Playing,15000)
 }catch{
   if(abort.signal.aborted)return
   s.loop='mati'
   track.text.send('Audio tidak dapat diputar. Periksa file atau unggah ulang.').catch(()=>{})
   if(!s.player.stop(true))void advance(s,true)
 }
}
export async function music(i){
 const g=i.guild,c=i.member.voice.channel,o=i.options,k=i.commandName
 let s=sessions.get(g.id)
 if(!c||c.type!==2||s&&c.id!==s.channel)return 'Masuk ke voice channel yang sama dengan Kolega.'
 if(k==='play'){
   const file=o.getAttachment('file'),name=o.getString('judul')
   if(!!file===!!name)return 'Pilih satu file unggahan atau judul koleksi VPS.'
   if(file&&(!audio.test(file.name)||file.size>50*1024*1024||new URL(file.url).origin!=='https://cdn.discordapp.com'))return 'Pilih file audio Discord hingga 50 MB.'
   if(name&&!library().includes(name))return 'Pilih nama lengkap lewat saran judul.'
   if(s?.queue.length>=50)return 'Antrean penuh.'
   if(!s){
     const conn=joinVoiceChannel({guildId:g.id,channelId:c.id,adapterCreator:g.voiceAdapterCreator,selfDeaf:true})
     const player=createAudioPlayer()
     s={conn,player,channel:c.id,guild:g.id,queue:[],loop:'mati',volume:0.6}
     sessions.set(g.id,s)
     conn.on('error',()=>close(s))
     conn.on(Status.Disconnected,()=>close(s))
     player.on(Audio.Idle,old=>void advance(s,s.skip||old.status===Audio.Buffering))
     player.on('error',()=>{s.loop='mati';s.skip=true})
     conn.subscribe(player)
     try{await entersState(conn,Status.Ready,20000)}catch{close(s);return 'Gagal tersambung. Cek izin Connect, Speak dan UDP VPS.'}
   }
   s.queue.push({name:file?.name||name,url:file?.url,text:i.channel})
   if(!s.current)void advance(s)
   return 'Masuk antrean • '+(file?.name||name)
 }
 if(!s?.current)return 'Tidak ada audio yang diputar.'
 if(k==='nowplaying'||k==='queue'){
   const lines=['▶ '+s.current.name+' • '+Math.round(s.volume*100)+'% • loop '+s.loop]
   if(k==='queue')lines.push(...s.queue.map((t,n)=>(n+1)+'. '+t.name))
   return lines.join('\n').slice(0,1950)
 }
 if(k==='stop')close(s)
 if(k==='skip'){s.skip=true;if(!s.player.stop(true))void advance(s,true)}
 if(k==='pause'&&!s.player.pause())return 'Audio belum bisa dijeda.'
 if(k==='resume'&&!s.player.unpause())return 'Audio tidak sedang dijeda.'
 if(k==='volume'){s.volume=o.getInteger('persen')/100;s.player.state.resource?.volume?.setVolume(s.volume)}
 if(k==='loop')s.loop=o.getString('mode')
 if(k==='remove'&&!s.queue.splice(o.getInteger('nomor')-1,1).length)return 'Nomor tidak ditemukan.'
 if(k==='shuffle')for(let n=s.queue.length-1;n>0;n--){
   const j=Math.floor(Math.random()*(n+1))
   ;[s.queue[n],s.queue[j]]=[s.queue[j],s.queue[n]]
 }
 return 'Berhasil • '+k
}
