import {Shoukaku,Connectors} from 'shoukaku'
import {playbackEnabled,youtubeEnabled} from './audio-config.mjs'
import {isCommonsTrack} from './commons.mjs'
let manager
const closing=new Map()
const presets={
 normal:[],bass:[[0,.25],[1,.2],[2,.1]],vokal:[[7,.18],[8,.16],[9,.1]],treble:[[10,.1],[11,.16],[12,.18]]
}
const YT_ID=/^[A-Za-z0-9_-]{11}$/
// Sumber yang boleh diminta node. YouTube dan HTTP CC0, tidak ada URL bebas dari chat.
const SOURCES=new Set(['youtube','youtubemusic','http'])

export function nodeConfig(env){
 if(!env.LAVALINK_URL)return
 const setting=env.LAVALINK_SECURE??'true'
 if(!['true','false'].includes(setting))throw Error('LAVALINK_SECURE harus true atau false.')
 const secure=setting==='true'
 let url
 try{url=new URL(env.LAVALINK_URL)}catch{throw Error('LAVALINK_URL tidak valid.')}
 if(!env.LAVALINK_PASSWORD?.trim()||url.protocol!==(secure?'https:':'http:')||url.href!==url.origin+'/'){
   throw Error('Periksa password dan origin Lavalink tanpa path. Protokol harus sesuai dengan LAVALINK_SECURE.')
 }
 return {name:'audio',url:url.host,auth:env.LAVALINK_PASSWORD,secure}
}
export function configure(client,onLoss,env=process.env){
 const node=nodeConfig(env)
 if(!node)return
 if(!node.secure)console.warn('Lavalink HTTP/WS tanpa TLS. Sandi dan data sesi voice tidak terenkripsi.')
 manager=new Shoukaku(new Connectors.DiscordJS(client),[node],{
   reconnectTries:8,reconnectInterval:5,restTimeout:12,voiceConnectionTimeout:15,moveOnDisconnect:false
 })
 manager.on('error',()=>console.warn('Koneksi Lavalink bermasalah.'))
 manager.on('ready',()=>console.log('Lavalink terhubung'))
 manager.on('close',onLoss)
 manager.on('disconnect',onLoss)
 // Shoukaku drops an exhausted node. Retry slowly while configured.
 setInterval(()=>{if(!manager.nodes.has(node.name))manager.addNode(node)},60000).unref()
}
export const online=()=>!!manager?.getIdealNode()
export const label=()=>!manager?'FFmpeg':online()?'Lavalink':'Lavalink offline'

export const isYouTubeTrack=t=>t?.source==='YouTube Music'&&typeof t.ytId==='string'&&YT_ID.test(t.ytId)

// Bentuk track YouTube Music yang siap diantrekan. Hanya ID 11 karakter yang lolos.
export function youtubeTrack({ytId,title='',artist='',name}={}){
 if(!YT_ID.test(String(ytId||'')))return
 const label=String(name||[title,artist].filter(Boolean).join(' · ')||'YouTube Music · '+ytId).slice(0,100)
 return {name:label,title:String(title).slice(0,120),artist:String(artist).slice(0,80),
   source:'YouTube Music',ytId,query:'ytmsearch:'+label,
   url:'https://music.youtube.com/watch?v='+ytId}
}
// Terima tautan watch yang ditempel pengguna tanpa membuka jalur URL bebas.
export function watchUrl(input){
 const hit=String(input||'').trim()
   .match(/^https?:\/\/(?:www\.|music\.|m\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{11})/)
 return hit?hit[1]:undefined
}
export function allowed(t){
 // Unggahan Discord tetap di VPS. YouTube, CC0 dan katalog privat lewat node.
 return playbackEnabled()&&(isCommonsTrack(t)||youtubeEnabled()&&isYouTubeTrack(t)||!!t?.id&&process.env.LAVALINK_PRIVATE_CATALOG==='true')
}
export async function join(g,c){
 await closing.get(g.id)
 return manager.joinVoiceChannel({guildId:g.id,channelId:c.id,shardId:g.shardId,deaf:true})
}
export function leave(id){
 const task=manager.leaveVoiceChannel(id).catch(()=>{}).finally(()=>closing.delete(id))
 closing.set(id,task)
 return task
}
export async function playRemote(s,t,signal){
 if(!allowed(t))throw Error('Sumber privat')
 const p=s.remote
 const result=await p.node.rest.resolve(t.url)
 if(signal.aborted)return
 if(result?.loadType!=='track'||!result.data?.encoded){
   const error=Error('Audio tidak ditemukan')
   error.detail=String(result?.data?.message||result?.data?.exception?.message||result?.exception?.message||result?.loadType||'unknown').slice(0,160)
   throw error
 }
 const {encoded,info}=result.data
 if(!SOURCES.has(String(info?.sourceName||'').toLowerCase()))throw Error('Sumber audio tidak diizinkan')
 // Node boleh mengalihkan, tetapi sumbernya harus tetap rekaman yang sama.
 if(isCommonsTrack(t)&&info.uri!==t.url)throw Error('Sumber audio berubah')
 if(isYouTubeTrack(t)&&info.identifier&&info.identifier!==t.ytId)throw Error('Sumber audio berubah')
 if(info?.length>0)t.duration=Math.round(info.length/1000)
 if(typeof info?.title==='string'&&info.title.trim())t.name=[info.title,info.author].filter(Boolean).join(' · ').slice(0,100)
 t.seekable=!!info?.isSeekable
 const equalizer=(presets[s.db.effect]||[]).map(([band,gain])=>({band,gain}))
 const ref=String(++s.sequence)
 s.ref=ref
 await p.playTrack({track:{encoded,userData:{ref}},position:0,paused:false,volume:Math.round(s.volume*100),filters:{equalizer}})
}
export function bindRemote(s,next,lost){
 const p=s.remote
 const active=e=>!!s.ref&&e.track?.userData?.ref===s.ref
 const reason=e=>String(e?.exception?.message||e?.exception?.cause||e?.reason||'error').replace(/\s+/g,' ').slice(0,160)
 p.on('start',e=>{if(active(e)){s.started=true;s.remoteError=null}})
 p.on('exception',e=>{
   if(!active(e))return
   s.remoteError=reason(e)
   console.warn('Lavalink exception',s.guild,s.current?.name||'',s.remoteError)
 })
 p.on('end',e=>{
   if(!active(e)||['replaced','stopped','cleanup'].includes(e.reason))return
   s.ref=null
   if(e.reason!=='finished'){
     s.remoteError=s.remoteError||reason(e)
     console.warn('Lavalink end',s.guild,s.current?.name||'',s.remoteError)
   }
   next(e.reason!=='finished',s.remoteError)
 })
 p.on('stuck',e=>{
   if(!active(e))return
   s.ref=null
   s.remoteError='stuck'
   console.warn('Lavalink stuck',s.guild,s.current?.name||'')
   next(true,s.remoteError)
 })
 p.on('closed',lost)
}

// Expose only display metadata and official links.
async function publicMetadata(identifier){
 const endpoint=new URL('https://lavalink-v4.triniumhost.com/v4/loadtracks')
 endpoint.searchParams.set('identifier',identifier)
 const response=await fetch(endpoint,{headers:{Authorization:'free'},redirect:'error',signal:AbortSignal.timeout(10000)})
 if(!response.ok)throw Error('Pencarian ditolak')
 return response.json()
}
export async function youtubeSearch(input,{nodeOnly=false}={}){
 if(!youtubeEnabled())return {hits:[],notice:'Pencarian YouTube Music nonaktif.'}
 const query=String(input??'').trim().replace(/\s+/g,' ').slice(0,100).toWellFormed()
 const url='https://music.youtube.com/search?q='+encodeURIComponent(query)
 const empty=notice=>({hits:[],notice,url})
 if(!query)return empty('Masukkan judul atau nama artis.')
 try{
   const node=manager?.getIdealNode()
   if(!node&&(nodeOnly||manager||process.env.PUBLIC_MUSIC_SEARCH==='false'))return empty('Node pencarian Lavalink belum terhubung.')
   let response
   if(node){
     const primary=await node.rest.resolve('ytmsearch:'+query)
     if(primary?.loadType==='search'&&Array.isArray(primary.data)&&primary.data.length)response=primary
     else response=await node.rest.resolve('ytsearch:'+query).catch(()=>primary)
   }else response=await publicMetadata('ytmsearch:'+query)
   if(response?.loadType==='empty')return empty('Tidak ada hasil YouTube Music.')
   if(response?.loadType!=='search'||!Array.isArray(response.data))return empty('Node tidak dapat mencari di YouTube Music.')
   const hits=[]
   const seen=new Set()
   for(const {info} of response.data){
     const id=info?.identifier
     if(typeof id!=='string'||!YT_ID.test(id)||seen.has(id)||typeof info.title!=='string')continue
     seen.add(id)
     const artist=String(info.author||'').slice(0,80)
     const name=[info.title,artist].filter(Boolean).join(' · ').replace(/\s+/g,' ').slice(0,100)
     hits.push({name,title:info.title.slice(0,120),artist,url:'https://music.youtube.com/watch?v='+id,ytId:id,query:'ytmsearch:'+name})
     if(hits.length===25)break
   }
   return hits.length?{hits,url}:empty('Tidak ada hasil YouTube Music.')
 }catch{return empty('Pencarian YouTube Music gagal. Coba lagi nanti.')}
}
