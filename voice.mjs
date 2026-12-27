import {accent} from './theme.mjs'
import {actions,successor} from './core.mjs'
import {createRoomChannel,observe,pair,permission,profile,rememberMember,syncSettings} from './voice-profile.mjs'
const row=(components)=>({type:1,components})
const button=(key,label,style=2)=>({type:2,custom_id:'v:'+key,label,style})
const userActions=['trust','untrust','block','unblock','kick','transfer']
const prompts=['nama','limit','bitrate']
const access={ViewChannel:true,Connect:true}
const text=content=>({type:10,content})
const divider=()=>({type:14,spacing:1,divider:true})
export function roomPanel(c){
 const avatar=c.guild?.client?.user?.displayAvatarURL?.({size:128})
 const intro=text('## Ruang suaramu\nAtur ruang <#'+c.id+'> langsung dari sini. Pemilik bisa mengubah akses dan memindahkan kepemilikan.')
 const menu=(name,label,keys)=>row([{type:3,custom_id:'v:'+name,placeholder:label,options:keys.map(value=>({value,label:actions[value]}))}])
 return {flags:32768,allowedMentions:{parse:[]},components:[{type:17,accent_color:accent,components:[
   text('-# KOLEGA    /    VOICE'),
   avatar?{type:9,components:[intro],accessory:{type:11,media:{url:avatar}}}:intro,
   divider(),text('**Pengaturan ruang**'),
   menu('settings','Nama, kapasitas, kualitas suara…',['nama','limit','bitrate','region','transfer']),
   text('**Akses anggota**'),
   menu('access','Kunci, sembunyikan, dan atur anggota…',['lock','unlock','hide','show','trust','untrust','block','unblock','kick']),
   divider(),row([button('info','Info ruang',1),button('claim','Ambil alih'),button('hapus','Hapus ruang',4)]),
   text('-# Nama, pengaturan suara dan akses tersimpan untuk pemilik di server ini. Saat pemilik keluar, Kolega memilih pengganti. Ruang dihapus saat kosong.')
 ]}]}
}
async function postPanel(c,room,save){
 const msg=await c.send(roomPanel(c))
 room.panel=msg.id
 save()
}
export const panelMenu=i=>['v:settings','v:access'].includes(i.customId)
export async function prompt(i,key){
 if(!i.isButton()&&!panelMenu(i))return false
 if(prompts.includes(key)){
   const label={nama:'Nama ruang',limit:'Jumlah anggota (0–99)',bitrate:'Kbps (8–384)'}[key]
   await i.showModal({title:actions[key],custom_id:'v:'+key,components:[row([{type:4,custom_id:'value',style:1,label,required:true,max_length:key==='nama'?80:3}])]})
 }else if(userActions.includes(key)){
   await i.reply({flags:64,components:[row([{type:5,custom_id:'v:'+key,placeholder:actions[key]}])]})
 }else if(key==='region'){
   await i.reply({flags:64,components:[row([{type:3,custom_id:'v:region',options:['auto','singapore','hongkong','japan','sydney','us-west','us-east','rotterdam'].map(value=>({label:value,value}))}])]})
 }else if(key==='hapus'){
   await i.reply({flags:64,content:'Hapus ruang saat ini dan putuskan semua anggota?',components:[row([button('konfirmasi:'+i.member.voice.channelId,'Ya, hapus',4)])]})
 }else return false
 return true
}
export function rememberRoomName(s,id,name,save,explicit=false){
 const room=s.rooms[id]
 if(!room||!name?.trim()||(!explicit&&room.lastName===name))return
 room.lastName=name
 s.roomNames??={}
 s.roomNames[room.owner]=name
 save()
}
export function roomChanged(s,g,c,save,before){
 const room=s.rooms[c.id]
 if(!room)return
 if(before?c.name!==before.name:room.lastName!==undefined)rememberRoomName(s,c.id,c.name,save)
 if(before&&!room.observed)syncSettings(s,room,observe(before,g),save)
 syncSettings(s,room,observe(c,g),save)
}
export async function reconcile(g,s,save,id){
 const room=s.rooms[id]
 if(!room)return
 const c=g.channels.cache.get(id)
 // Recover edits made while offline, before handing the room to another member.
 if(c)roomChanged(s,g,c,save)
 const owner=c&&successor([...c.members.values()],room.owner)
 if(!owner){
   if(c)await c.delete('Ruang sementara kosong')
   delete s.rooms[id];save()
 }else if(owner!==room.owner){
   await transfer(c,room,owner,save)
 }
}
async function transfer(c,r,id,save){
 await c.permissionOverwrites.edit(id,access,{type:1})
 const old=r.owner
 r.trusted=r.trusted.filter(x=>x!==id)
 r.blocked=r.blocked.filter(x=>x!==id)
 r.owner=id;save()
 if(!r.trusted.includes(old))await c.permissionOverwrites.delete(old)
}
export async function joined(member,s,save){
 const g=member.guild,lobby=member.voice.channel
 if(!lobby || lobby.id!==s.lobby || member.user.bot)return
 const existing=Object.keys(s.rooms).find(id=>s.rooms[id].owner===member.id && g.channels.cache.has(id))
 if(existing)return member.voice.setChannel(existing)
 const name=s.roomNames?.[member.id]||(member.displayName+' Channel').slice(0,90)
 const {channel:c,room}=await createRoomChannel(g,lobby,member.id,name,s.roomProfiles?.[member.id])
 s.rooms[c.id]={...room,lastName:c.name??name,observed:observe(c,g)};save()
 try{
   if(member.voice.channelId!==lobby.id)return await reconcile(g,s,save,c.id)
   await member.voice.setChannel(c)
 }catch(e){await reconcile(g,s,save,c.id);throw e}
 try{await postPanel(c,s.rooms[c.id],save)}
 catch(e){
   console.warn('Panel voice gagal',c.id,e.code||e.name)
   await member.send('Panel ruang gagal dikirim. Periksa izin kirim pesan di voice, lalu gunakan /voice panel.').catch(()=>{})
 }
}
export async function voice(i,key,s,save,admin){
 const g=i.guild,o=i.options
 if(['setup','nonaktif'].includes(key)){
   if(!admin)return 'Butuh izin Kelola Server.'
   if(key==='nonaktif'){delete s.lobby;save();return 'Pembuatan ruang dihentikan.'}
   const l=o.getChannel('lobi')
   if(!l.parentId || s.rooms[l.id])return 'Pilih lobi permanen dalam kategori.'
   const missing=l.permissionsFor(g.members.me)?.missing(['ViewChannel','Connect','ManageChannels','MoveMembers','ManageRoles','SendMessages','ReadMessageHistory','EmbedLinks'])
   if(!missing||missing.length)return 'Cek izin Kolega di lobi dan kategorinya. '+(missing||[]).join(', ')
   s.lobby=l.id;save();return 'Lobi aktif di <#'+l.id+'>. Panel akan dikirim ke chat setiap ruang baru.'
 }
 const c=i.member.voice.channel,r=s.rooms[c?.id]
 if(!r)return 'Masuk ke ruang sementara Kolega dahulu.'
 if(key==='info')return 'Pemilik <@'+r.owner+'> • '+c.members.size+' anggota • batas '+(c.userLimit||'bebas')+' • '+c.bitrate/1000+' kbps • '+(c.rtcRegion||'auto')+' • '+('priorConnect' in r?'terkunci':'tidak dikunci')+' • '+('priorView' in r?'tersembunyi':'tidak disembunyikan')+' • '+r.trusted.length+' diizinkan • '+r.blocked.length+' diblokir'
 if(key==='claim'){
   if(c.members.has(r.owner))return 'Pemilik masih di ruang.'
   await transfer(c,r,i.user.id,save);return 'Sekarang kamu pemilik ruang.'
 }
 if(r.owner!==i.user.id&&!admin)return 'Hanya pemilik ruang atau pengelola server.'
 const value=i.isModalSubmit()?i.fields.getTextInputValue('value').trim():panelMenu(i)?undefined:i.values?.[0]
 if(key==='panel'){
   if(r.panel){
     try{
       const old=await c.messages.fetch(r.panel)
       await old.edit(roomPanel(c))
       return 'Panel diperbarui di <#'+c.id+'>.'
     }catch(e){if(e.code!==10008)throw e}
   }
   await postPanel(c,r,save)
   return 'Panel dikirim ke <#'+c.id+'>.'
 }
 if(key==='nama'){
   const name=value??o?.getString('teks')?.trim()
   if(!name)return 'Nama tidak boleh kosong.'
   const updated=await c.setName(name)
   rememberRoomName(s,c.id,updated?.name??name,save,true)
   return 'Nama ruang disimpan untuk pemilik. Nama ini akan dipakai lagi saat membuat ruang di server ini.'
 }else if(key==='limit'||key==='bitrate'){
   const n=Number(value??o?.getInteger(key==='limit'?'jumlah':'kbps'))
   if(!Number.isInteger(n)||n<(key==='limit'?0:8)||n>(key==='limit'?99:384))return 'Angka di luar batas.'
   if(key==='limit')await c.setUserLimit(n)
   else await c.setBitrate(n*1000)
   profile(s,r)[key==='limit'?'userLimit':'bitrate']=key==='limit'?n:n*1000
   save()
 }else if(key==='region'){
   const region=value??o.getString('lokasi')
   await c.setRTCRegion(region==='auto'?null:region)
   profile(s,r).rtcRegion=region==='auto'?null:region
   save()
 }else if(['hide','show','lock','unlock'].includes(key)){
   const hide=['hide','show'].includes(key)
   const field=hide?'ViewChannel':'Connect'
   const prior=hide?'priorView':'priorConnect'
   const change=['hide','lock'].includes(key)
   const everyone=c.permissionOverwrites.cache.get(g.id)
   const initial=permission(everyone,field)
   if(!change && !(prior in r))return 'Pengaturan sudah kembali ke awal.'
   await c.permissionOverwrites.edit(g.roles.everyone,{[field]:change?false:r[prior]})
   if(change&&!(prior in r))r[prior]=initial
   if(!change)delete r[prior]
   profile(s,r)[hide?'hidden':'locked']=change
   save()
 }else if(userActions.includes(key)){
   const id=value??o.getUser('anggota').id
   const m=await g.members.fetch(id)
   if(m.user.bot || id===r.owner)return 'Pilih anggota lain selain bot dan pemilik.'
   if(['transfer','kick'].includes(key)&&!c.members.has(id))return 'Anggota harus ada di ruang.'
   if(key==='transfer')await transfer(c,r,id,save)
   else if(key==='kick')await m.voice.disconnect()
   else{
     if(key==='unblock'&&!r.blocked.includes(id)||key==='untrust'&&!r.trusted.includes(id))return 'Tidak ada izin tersebut.'
     const current=c.permissionOverwrites.cache.get(id)
     if(key==='trust'||key==='block'){
       const initial=current&&!r.trusted.includes(id)&&!r.blocked.includes(id)?pair(current):null
       await c.permissionOverwrites.edit(m,key==='trust'?access:{Connect:false,ViewChannel:false})
       if(initial)(r.baseMembers??={})[id]??=initial
     }else{
       const original=r.baseMembers?.[id]
       const other=current&&[...current.allow,...current.deny].some(p=>p!=='Connect'&&p!=='ViewChannel')
       if(original||other)await c.permissionOverwrites.edit(m,original??{Connect:null,ViewChannel:null})
       else await c.permissionOverwrites.delete(id)
     }
     rememberMember(s,r,id,key==='trust'?'trusted':key==='block'?'blocked':null)
     save()
     if(key==='block'&&c.members.has(id))await m.voice.disconnect()
   }
 }else if(key==='hapus'||key==='konfirmasi:'+c.id){
   await c.delete('Dihapus pemilik');delete s.rooms[c.id];save();return 'Ruang dihapus.'
 }else return 'Panel sudah kedaluwarsa.'
 return 'Berhasil • '+actions[key]
}
