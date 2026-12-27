import {Client,Events,GatewayIntentBits as Intent,escapeMarkdown} from 'discord.js'
import {mkdirSync,existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {commands,offers,fresh} from './core.mjs'
import {startAudio,music,checkListeners,status,restore} from './music.mjs'
import {label,youtubeSearch} from './lavalink.mjs'
import {playerPanel,searchPanel,choose} from './panel.mjs'
import {library,refresh} from './catalog.mjs'
import {dashboard,link} from './web.mjs'
import {configure,react,roleView} from './roles.mjs'
import {voice,joined,reconcile,prompt} from './voice.mjs'
const client=new Client({intents:[Intent.Guilds,Intent.GuildVoiceStates,Intent.GuildMessages,Intent.GuildMessageReactions,Intent.GuildExpressions??Intent.GuildEmojisAndStickers],allowedMentions:{parse:[]}})
startAudio(client)
mkdirSync('data',{recursive:true})
const path='data/kolega.json'
const db=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{}
const state=id=>db[id]??={rooms:{}}
function save(){
 writeFileSync(path+'.tmp',JSON.stringify(db),{mode:0o600})
 renameSync(path+'.tmp',path)
}
function log(e){console.error(new Date().toISOString(),e.name,e.code||'',String(e.message).split('\n')[0].replace(/key=[^& ]+/g,'key=***'))}
const jobs=new Map()
function serial(id,fn){
 const task=(jobs.get(id)||Promise.resolve()).then(fn)
 const safe=task.catch(log).finally(()=>{if(jobs.get(id)===safe)jobs.delete(id)})
 jobs.set(id,safe)
 return task
}
function card(items,p){
 const format=new Intl.NumberFormat('id-ID',{style:'currency',currency:p.region==='ID'?'IDR':'USD',maximumFractionDigits:p.region==='ID'?0:2})
 return {embeds:[{color:0x13ae89,title:'Kolega  •  Promo '+(p.region==='ID'?'Indonesia 🇮🇩':'Amerika Serikat 🇺🇸'),
 fields:items.slice(0,6).map(d=>({name:escapeMarkdown(d.title).slice(0,230),value:'**'+(d.amount===0?'GRATIS':format.format(d.amount))+'**  ·  −'+d.cut+'%  ·  ['+d.shop+']('+d.url+')'+(Date.parse(d.expiry)?'  ·  berakhir <t:'+Math.floor(Date.parse(d.expiry)/1000)+':R>':'')})),
 footer:{text:'IsThereAnyDeal • Harga toko regional • Periksa kembali saat checkout'},timestamp:new Date().toISOString()}]}
}
function settings(p){
 return '<#'+p.channel+'> • '+p.region+' • '+p.store+' • ≥ '+p.min+'% • tiap '+p.minutes+' menit • '+(p.title||'semua judul')+(p.error?' • Pemeriksaan gagal, cek log VPS.':'')
}
async function promo(i,s,admin){
 const o=i.options,k=o.getSubcommand()
 if(k==='status')return s.promo?settings(s.promo):'Notifikasi nonaktif.'
 if(['atur','mati'].includes(k)&&!admin)return 'Butuh izin Kelola Server.'
 if(k==='mati'){delete s.promo;save();return 'Notifikasi dimatikan.'}
 const p={region:o.getString('region')||s.promo?.region||'ID',store:o.getString('toko')||'semua',title:o.getString('judul')?.trim(),min:o.getInteger('diskon')||1}
 const items=await offers(p)
 if(k==='atur'){
   const channel=o.getChannel('channel')
   if(!channel.permissionsFor(i.guild.members.me).has(['ViewChannel','SendMessages','EmbedLinks']))return 'Kolega perlu izin melihat, mengirim, dan menyematkan tautan di channel itu.'
   Object.assign(p,{channel:channel.id,minutes:o.getInteger('menit')||60,seen:[],next:0})
   s.promo=p;save()
   void notify(i.guild,p)
   return 'Notifikasi aktif • '+settings(p)
 }
 return items.length?card(items,p):'Tidak ada diskon yang cocok dengan mata uang region '+p.region+' dalam hasil pencarian. Coba judul atau toko lain.'
}
async function notify(g,p){
 if(!p||Date.now()<p.next)return
 p.next=Date.now()+p.minutes*60000
 try{
   const items=await offers(p)
   if(state(g.id).promo!==p)return
   const batch=fresh(items,p).slice(0,6)
   if(batch.length)await g.channels.cache.get(p.channel).send(card(batch,p))
   p.seen=[...new Set([...p.seen,...items.map(d=>d.key)])].slice(-1500)
   p.error=false
 }catch(e){log(e);p.error=true}
 save()
}
client.on('raw',({t,d})=>{
 if(!d?.guild_id)return
 const s=db[d.guild_id],g=client.guilds.cache.get(d.guild_id)
 if(!s?.rules?.length||!g)return
 if(t==='MESSAGE_REACTION_ADD'||t==='MESSAGE_REACTION_REMOVE'){
   if(s.rules.some(x=>x.message===d.message_id))serial(g.id,()=>react(g,s,d,t==='MESSAGE_REACTION_ADD',save))
 }else if(['MESSAGE_DELETE','MESSAGE_DELETE_BULK','CHANNEL_DELETE','GUILD_ROLE_DELETE'].includes(t)){
   serial(g.id,()=>{
     const keep=s.rules.filter(x=>x.message!==d.id&&!d.ids?.includes(x.message)&&x.channel!==d.id&&x.role!==d.role_id)
     if(keep.length!==s.rules.length){s.rules=keep;save()}
   })
 }
})
function panelResult(i,result){
 const a=status(i.guildId)
 if(!a||typeof result!=='string'||!(/^(Masuk antrean|▶)/.test(result)))return result
 if(!i.appPermissions?.has(['AttachFiles','EmbedLinks']))return result
 return playerPanel(a,result.startsWith('▶')?undefined:result)
}
client.on(Events.InteractionCreate,async i=>{
 if(!i.inCachedGuild())return
 try{
   if(i.isAutocomplete())return await i.respond(library(i.options.getFocused()).slice(0,25))
   if(i.isButton()&&i.customId.startsWith('find:')){
     const selected=choose(i)
     if(selected.error)return await i.reply({content:selected.error,flags:64})
     return await i.update(selected.page)
   }
   if(i.isButton()&&i.customId.startsWith('m:')){
     await i.deferReply({flags:64})
     const result=await serial(i.guildId,()=>music(i,state(i.guildId),save,i.customId.slice(2)))
     const a=status(i.guildId)
     if(i.message.embeds.length){
       if(a?.playing){
         const updated=playerPanel(a)
         await i.message.edit({content:null,embeds:updated.embeds,components:updated.components}).catch(()=>{})
       }else await i.message.edit({components:[]}).catch(()=>{})
     }
     return await i.editReply(result)
   }
   const component=i.customId?.startsWith('v:')
   if(!component&&!i.isChatInputCommand())return
   const k=component?'voice':i.commandName
   const action=component?i.customId.slice(2):i.options.getSubcommand(false)
   if(component&&await prompt(i,action))return
   if(k==='search'||k==='play'&&i.options.getString('judul')){
     await i.deferReply()
     const result=k==='search'?await youtubeSearch(i.options.getString('judul')):await music(i,state(i.guildId),save)
     return await i.editReply(typeof result==='string'?result:searchPanel(i,result))
   }
   if(k==='dashboard')return await i.reply({content:link(i),flags:64})
   await i.deferReply(k==='playlist'||k==='favorit'||k==='autorole'||k==='voice'||k==='bantuan'||['atur','mati','status'].includes(action)?{flags:64}:{})
   const s=state(i.guildId),admin=i.memberPermissions.has('ManageGuild')
   let result
   if(k==='autorole')result=await serial(i.guildId,()=>configure(i,action,s,save))
   else if(k==='bantuan')result='**Kolega**\nAdmin: /autorole tambah untuk memasangkan emoji dan role.\n🎧 /search dan /play judul membuka hasil YouTube Music. Untuk voice, gunakan /play file atau /play koleksi dari pustaka berizin. /nowplaying untuk tombol, /favorit dan /playlist untuk koleksi pribadi. Admin: /dj dan /stay. /efek berlaku mulai lagu berikutnya. Coba /history, /previous, /replay, /seek, /sleep dan /autoplay. Gunakan /queue, /skip, /pause, /resume, /loop, /remove, /shuffle, /volume dan /stop.\n🏷️ /promo terbaru atau /promo cari dengan region ID atau US. Admin dapat memakai /promo atur.\n🔊 Admin menjalankan /voice setup. Masuk lobi lalu gunakan panel atau /voice info.'
   else if(k==='promo')result=await promo(i,s,admin)
   else result=await serial(i.guildId,()=>k==='voice'?voice(i,action,s,save,admin):music(i,state(i.guildId),save))
   await i.editReply(['play','playlist','nowplaying'].includes(k)?panelResult(i,result):result)
 }catch(e){
   log(e)
   if(i.isAutocomplete())return
   const message=/^(Admin perlu|IsThereAnyDeal|Toko tidak)/.test(e.message)?e.message:'Permintaan gagal. Periksa izin bot, batas server, dan log VPS.'
   await (i.deferred?i.editReply(message):i.reply({content:message,flags:64})).catch(()=>{})
 }
})
client.on(Events.VoiceStateUpdate,(a,b)=>{
 if(a.channelId===b.channelId)return
 const g=a.guild,s=state(g.id)
 serial(g.id,async()=>{
   checkListeners(g)
   if(a.channelId)await reconcile(g,s,save,a.channelId)
   if(b.channelId&&b.channelId===s.lobby&&b.member)await joined(b.member,s,save)
 })
})
client.on(Events.ChannelDelete,c=>{
 const s=db[c.guildId]
 if(s?.rooms[c.id]){delete s.rooms[c.id];save()}
})
function tick(){
 for(const g of client.guilds.cache.values()){
   if(!g.available)continue
   const s=state(g.id)
   void notify(g,s.promo).catch(log)
   serial(g.id,async()=>{
     await restore(g,s,save)
     for(const id of Object.keys(s.rooms))await reconcile(g,s,save,id)})
 }
}
client.once(Events.ClientReady,async()=>{
 if(process.env.PUBLIC_URL&&process.env.BRIDGE_SECRET){
   const web=dashboard({client,async read(g,m,data){
     const audio=status(g.id),engine=label()
     if(data?.audioOnly)return {audio,engine,stay:!!state(g.id).stay,effect:state(g.id).effect||'normal'}
     if(typeof data?.findMusic==='string')return youtubeSearch(data.findMusic)
     const s=state(g.id),p=s.promo
     const channels=[...g.channels.cache.values()].filter(c=>[0,2,5].includes(c.type)&&c.permissionsFor(m).has('ViewChannel'))
     return {...roleView(g,m,s),guild:g.name,user:m.displayName,online:Math.floor(process.uptime()),lobby:s.lobby,configured:!!process.env.ITAD_KEY,
       promo:p&&{...p,seen:undefined},audio,engine,stay:!!s.stay,effect:s.effect||"normal",current:m.voice.channelId,
       channels:channels.map(c=>({id:c.id,name:c.name,type:c.type})),
       rooms:channels.filter(c=>s.rooms[c.id]).map(c=>({id:c.id,name:c.name,owner:s.rooms[c.id].owner,limit:c.userLimit,
       members:[...c.members.values()].map(u=>({id:u.id,name:u.displayName}))}))}
   },run(i,d){
     if(d.command==='autorole')return serial(i.guildId,()=>configure(i,d.action,state(i.guildId),save))
     if(d.command==='promo')return promo(i,state(i.guildId),true)
     return serial(i.guildId,()=>d.command==='voice'?voice(i,d.action,state(i.guildId),save,true):music(i,state(i.guildId),save))
   }})
   const {connectBot}=await import('./bridge.mjs')
   web.listen(0,'127.0.0.1',()=>connectBot(web))
 }
 if(process.env.MUSIC_CATALOG_URL){
   await refresh()
   setInterval(()=>void refresh(),300000)
 }
 console.log('Kolega online',client.user.tag)
 client.user.setActivity('/bantuan')
 tick();setInterval(tick,60000)
 try{
   await client.application.commands.set(commands,process.env.GUILD_ID||undefined)
   console.log('Slash command terdaftar',commands.length)
 }catch(e){log(e)}
})
client.on('error',log)
if(!process.env.DISCORD_TOKEN)throw Error('Isi DISCORD_TOKEN di .env')
client.login(process.env.DISCORD_TOKEN).catch(e=>{log(e);process.exit(1)})
