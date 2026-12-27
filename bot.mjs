import {help,reply,response} from './theme.mjs'
import {audioFeatures,youtubeEnabled} from './audio-config.mjs'
import {delivery,sendDeals} from './deals.mjs'
import {promoPanel,turnPromo,publishPromo,webOffers} from './promo.mjs'
import {Client,Events,GatewayIntentBits as Intent} from 'discord.js'
import {mkdirSync,existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {commands} from './core.mjs'
import {findPromos} from './store-search.mjs'
import {startAudio,music,checkListeners,status,restore} from './music.mjs'
import {label,youtubeSearch} from './lavalink.mjs'
import {playerPanel,searchPanel,choose,picked} from './panel.mjs'
import {dashboard,link} from './web.mjs'
import {configure,react,roleView,checkOwnRole} from './roles.mjs'
import {voice,joined,reconcile,prompt,panelMenu,roomChanged} from './voice.mjs'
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
function log(e){console.error(new Date().toISOString(),e.name,e.code||'',String(e.message).split('\n')[0].replace(/key=[^& ]+|webhooks\/\d+\/[^ ]+/gi,'[privat]'))}
const jobs=new Map()
function serial(id,fn){
 const task=(jobs.get(id)||Promise.resolve()).then(fn)
 const safe=task.catch(log).finally(()=>{if(jobs.get(id)===safe)jobs.delete(id)})
 jobs.set(id,safe)
 return task
}
function settings(p){
 return '<#'+p.channel+'> • '+(p.delivery||'bot')+' • '+p.region+' • '+p.store+' • ≥ '+p.min+'% • tiap '+p.minutes+' menit • '+(p.title||'semua judul')+(p.error?' • Pemeriksaan gagal, cek log bot di VPS.':p.notice?' • '+p.notice:'')
}
async function promo(i,s,admin,web=false){
 const o=i.options,k=o.getSubcommand()
 if(k==='status')return s.promo?settings(s.promo):'Notifikasi nonaktif.'
 if(['atur','mati','uji'].includes(k)&&!admin)return 'Butuh izin Kelola Server.'
 if(k==='mati'){delete s.promo;save();return 'Notifikasi dimatikan.'}
 if(k==='uji'){
   if(!s.promo)return 'Aktifkan notifikasi dahulu lewat /promo atur.'
   const c=i.guild.channels.cache.get(s.promo.channel)
   const perms=c?.permissionsFor(i.member)
   if(!perms?.has(['ViewChannel','SendMessages'])||s.promo.delivery==='webhook'&&!perms.has('ManageWebhooks'))return 'Periksa akses ke channel promo dan izin Manage Webhooks.'
   await sendDeals(i.guild,s.promo,response('Promo game','Uji pengiriman berhasil. Notifikasi promo akan muncul di sini.'))
   return 'Pesan uji dikirim ke <#'+c.id+'>.'
 }
 const p={region:o.getString('region')||s.promo?.region||'ID',store:o.getString('toko')||'semua',title:o.getString('judul')?.trim(),min:o.getInteger('diskon')||1}
 if(k==='atur'){
   const channel=o.getChannel('channel')
   p.delivery=o.getString('kirim')||'bot'
   const sender=channel.permissionsFor(i.member)
   const bot=channel.permissionsFor(i.guild.members.me)
   if(!sender?.has(['ViewChannel','SendMessages']))return 'Pilih channel yang dapat Anda gunakan.'
   if(p.delivery==='webhook'&&(!sender.has('ManageWebhooks')||!bot?.has('ManageWebhooks')))return 'Webhook memerlukan izin Manage Webhooks untuk Anda dan Kolega di channel tujuan.'
   if(!bot?.has(['ViewChannel','SendMessages','EmbedLinks']))return 'Kolega perlu izin melihat, mengirim, dan menyematkan tautan di channel itu.'
   const result=await findPromos(p)
   if(result.unavailable)return result.notice+' Pengaturan notifikasi belum diubah.'
   await delivery(channel,i.guild.members.me,p.delivery)
   Object.assign(p,{channel:channel.id,minutes:o.getInteger('menit')||60,seen:[],next:0})
   s.promo=p;save()
   await notify(i.guild,p,result)
   return 'Notifikasi aktif • '+settings(p)
 }
 const {items,notice,unavailable}=await findPromos(p)
 if(unavailable)return notice+' Coba lagi nanti atau pilih toko lain.'
 if(!items.length){
   const scope=p.title?'Cek ejaan judul atau turunkan diskon minimum.':'Masukkan judul untuk mencari langsung di katalog toko.'
   return (notice?notice+' ':'')+'Belum ditemukan diskon ≥ '+p.min+'% di region '+p.region+' untuk filter ini. '+scope
 }
 return web?webOffers(items,p.region,notice):promoPanel(items,p.region,i.guildId,i.user.id,notice)
}
async function notify(g,p,initial){
 if(!p||Date.now()<p.next)return
 p.next=Date.now()+p.minutes*60000
 try{
   const {items,notice}=initial||await findPromos(p)
   if(state(g.id).promo!==p)return
   await publishPromo(g,p,items,notice)
   p.notice=notice
   p.error=false
 }catch(e){console.warn('Notifikasi promo gagal',e.code||e.name);p.error=true}
 save()
}
// A voice connection can spend 20 seconds awaiting UDP. Keep role work independent.
const roleJob=(id,fn)=>serial('roles:'+id,fn)
client.on(Events.Raw,({t,d})=>{
 if(!d?.guild_id)return
 const s=db[d.guild_id],g=client.guilds.cache.get(d.guild_id)
 if(!s||!g)return
 if(t==='MESSAGE_REACTION_ADD'||t==='MESSAGE_REACTION_REMOVE'){
   if(d.user_id===client.user.id||d.member?.user?.bot)return
   // A reaction can arrive while the first panel is still being published.
   if(s.rules?.some(x=>x.message===d.message_id)||jobs.has('roles:'+g.id)){
     roleJob(g.id,()=>react(g,s,d,t==='MESSAGE_REACTION_ADD',save))
   }
 }else if(s.rules?.length&&['MESSAGE_DELETE','MESSAGE_DELETE_BULK','CHANNEL_DELETE','GUILD_ROLE_DELETE'].includes(t)){
   roleJob(g.id,()=>{
     const keep=s.rules.filter(x=>x.message!==d.id&&!d.ids?.includes(x.message)&&x.channel!==d.id&&x.role!==d.role_id)
     if(keep.length!==s.rules.length){s.rules=keep;save()}
   })
 }
})
function panelResult(i,result){
 const a=status(i.guildId)
 if(!a||typeof result!=='string'||!(/^(Masuk antrean|▶)/.test(result)))return result
 if(!i.appPermissions?.has('EmbedLinks'))return result
 return playerPanel(a,result.startsWith('▶')?undefined:result,i.appPermissions.has('AttachFiles'))
}
client.on(Events.InteractionCreate,async i=>{
 if(!i.inCachedGuild())return
 try{
   if(i.isStringSelectMenu()&&i.customId==='role:check'){
     await i.deferReply({flags:64})
     const result=await roleJob(i.guildId,()=>checkOwnRole(i,state(i.guildId),save))
     return await i.editReply(reply(i,'autorole',result))
   }
   if(i.isButton()&&i.customId.startsWith('promo:')){
     const {update,body}=turnPromo(i,db[i.guildId]?.promo?.latest)
     return await (update?i.update(body):i.reply({...body,flags:64}))
   }
   if(i.isButton()&&i.customId.startsWith('find:')){
     if(!youtubeEnabled())return await i.reply({content:'Pencarian YouTube Music nonaktif.',flags:64})
     const selected=choose(i)
     if(selected.error)return await i.reply({content:selected.error,flags:64})
     return await i.update(selected.page)
   }
   if(i.isButton()&&i.customId.startsWith('p:')){
     const url=picked(i)
     if(!url)return await i.reply({content:'Gunakan /search untuk membuat pencarian baru.',flags:64})
     await i.deferReply({flags:64})
     const shim={guild:i.guild,guildId:i.guildId,user:i.user,member:i.member,channel:i.channel,
       options:{getString:n=>n==='judul'?url:null,getAttachment:()=>null,getInteger:()=>null,getRole:()=>null}}
     const result=await serial(i.guildId,()=>music(shim,state(i.guildId),save,'play'))
     return await i.editReply(reply(i,'music',result))
   }
   if(i.isButton()&&i.customId.startsWith('m:')){
     await i.deferReply({flags:64})
     const result=await serial(i.guildId,()=>music(i,state(i.guildId),save,i.customId.slice(2)))
     const a=status(i.guildId)
     if(i.message.embeds.length){
       if(a?.playing){
         const updated=playerPanel(a,undefined,i.message.attachments.size>0)
         await i.message.edit({content:null,embeds:updated.embeds,components:updated.components}).catch(()=>{})
       }else await i.message.edit({components:[]}).catch(()=>{})
     }
     return await i.editReply(reply(i,'music',result))
   }
   const component=i.customId?.startsWith('v:')
   if(!component&&!i.isChatInputCommand())return
   const k=component?'voice':i.commandName
   const action=component?(panelMenu(i)?i.values[0]:i.customId.slice(2)):i.options.getSubcommand(false)
   if(component&&i.channelId!==i.member.voice.channelId)return await i.reply({...response('Ruang suara','Buka panel dari chat ruang yang sedang kamu tempati.'),flags:64})
   if(component&&await prompt(i,action))return
   if(k==='search'){
     await i.deferReply()
     return await i.editReply(searchPanel(i,await youtubeSearch(i.options.getString('judul'))))
   }
   if(k==='dashboard')return await i.reply({...response('Panel server',link(i)),flags:64})
   await i.deferReply(k==='playlist'||k==='favorit'||k==='autorole'||k==='voice'||k==='bantuan'||['atur','mati','status','uji'].includes(action)?{flags:64}:{})
   const s=state(i.guildId),admin=i.memberPermissions.has('ManageGuild')
   let result
   if(k==='autorole')result=await roleJob(i.guildId,()=>configure(i,action,s,save))
   else if(k==='bantuan')result=help()
   else if(k==='promo')result=await promo(i,s,admin)
   else result=await serial(i.guildId,()=>k==='voice'?voice(i,action,s,save,admin):music(i,state(i.guildId),save))
   await i.editReply(reply(i,k,['play','playlist','nowplaying'].includes(k)?panelResult(i,result):result))
 }catch(e){
   log(e)
   if(i.isAutocomplete())return
   const details={
     10008:'Pesan panel tidak ditemukan. Gunakan /autorole sinkron untuk memeriksa panel role.',
     10014:'Emoji tidak tersedia. Gunakan emoji Unicode atau emoji dari server ini.',
     30007:'Batas webhook tercapai. Pilih kirim bot di /promo atur.',
     50001:'Kolega tidak bisa mengakses channel tujuan. Periksa View Channel dan izin kategori.',
     50013:i.commandName==='autorole'?'Periksa Manage Roles, posisi role Kolega dan izin reaksi di channel panel.':'Izin Kolega di channel tujuan belum cukup. Periksa izin kategori dan channel.'
   }
   const message=/^(Admin perlu|IsThereAnyDeal|Steam dan IsThereAnyDeal|Toko tidak)/.test(e.message)?e.message:details[e.code]||'Permintaan gagal. Periksa izin bot, batas server, dan log bot di VPS.'
   const error=reply(i,i.commandName||(i.customId?.startsWith('v:')?'voice':i.customId?.startsWith('promo:')?'promo':'music'),message)
   const body=typeof error==='string'?{content:error}:error
   await (i.deferred?i.editReply(body):i.reply({...body,flags:64})).catch(()=>{})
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
client.on(Events.ChannelUpdate,(before,after)=>{
 const {guildId,id}=after
 const s=db[guildId]
 if(s?.rooms[id])serial(guildId,()=>roomChanged(s,after.guild,after,save,before))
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
     if(data?.audioOnly)return {features:audioFeatures(),audio,engine,stay:!!state(g.id).stay,effect:state(g.id).effect||'normal'}
     if(typeof data?.findMusic==='string')return youtubeSearch(data.findMusic)
     const s=state(g.id),p=s.promo
     const channels=[...g.channels.cache.values()].filter(c=>[0,2,5].includes(c.type)&&c.permissionsFor(m).has('ViewChannel'))
     return {...roleView(g,m,s),features:audioFeatures(),guild:g.name,user:m.displayName,online:Math.floor(process.uptime()),lobby:s.lobby,configured:!!process.env.ITAD_KEY,
       promo:p&&{...p,seen:undefined,latest:undefined},audio,engine,stay:!!s.stay,effect:s.effect||"normal",current:m.voice.channelId,
       channels:channels.map(c=>({id:c.id,name:c.name,type:c.type})),
       rooms:channels.filter(c=>s.rooms[c.id]).map(c=>({id:c.id,name:c.name,owner:s.rooms[c.id].owner,limit:c.userLimit,
       members:[...c.members.values()].map(u=>({id:u.id,name:u.displayName}))}))}
   },run(i,d){
     if(d.command==='autorole')return roleJob(i.guildId,()=>configure(i,d.action,state(i.guildId),save))
     if(d.command==='promo')return promo(i,state(i.guildId),true,true)
     return serial(i.guildId,()=>d.command==='voice'?voice(i,d.action,state(i.guildId),save,true):music(i,state(i.guildId),save))
   }})
   const {connectBot}=await import('./bridge.mjs')
   web.listen(0,'127.0.0.1',()=>connectBot(web))
 }
 console.log('Kolega online',client.user.tag)
 console.log('Fitur musik',audioFeatures())
 client.user.setActivity('/bantuan | kolega.nemesisid.work')
 tick();setInterval(tick,60000)
 try{
   await client.application.commands.set(commands,process.env.GUILD_ID||undefined)
   console.log('Slash command terdaftar',commands.length)
 }catch(e){log(e)}
})
client.on('error',log)
if(!process.env.DISCORD_TOKEN)throw Error('Isi DISCORD_TOKEN di .env')
client.login(process.env.DISCORD_TOKEN).catch(e=>{log(e);process.exit(1)})
