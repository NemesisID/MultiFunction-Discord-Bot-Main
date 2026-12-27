import {actions,successor} from './core.mjs'
const row=(components)=>({type:1,components})
const button=(key,label,style=2)=>({type:2,custom_id:'v:'+key,label,style})
const userActions=['trust','untrust','block','unblock','kick','transfer']
const prompts=['nama','limit','bitrate']
const access={ViewChannel:true,Connect:true}
const panel={
 embeds:[{color:0x13ae89,title:'Kolega  •  Ruang suara',description:'Masuk ke lobi untuk membuat ruang. Tombol mengatur ruang yang sedang kamu tempati.\n\n**Akses**\nKunci untuk membatasi anggota baru. Izinkan teman agar tetap bisa masuk saat ruang tersembunyi.\n\n**Pemilik**\nPilih Alihkan sebelum keluar atau biarkan Kolega memilih pengganti. Ruang kosong otomatis dihapus.'}],
 components:[['nama','limit','bitrate','region','info'],['lock','unlock','hide','show'],userActions.slice(0,5),['transfer','claim','hapus']].map(group=>row(group.map(k=>button(k,actions[k],k==='hapus'?4:k==='info'?1:2))))}
export async function prompt(i,key){
 if(!i.isButton())return false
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
export async function reconcile(g,s,save,id){
 const room=s.rooms[id]
 if(!room)return
 const c=g.channels.cache.get(id)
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
 r.owner=id;save()
 if(!r.trusted.includes(old))await c.permissionOverwrites.delete(old)
}
export async function joined(member,s,save){
 const g=member.guild,lobby=member.voice.channel
 if(!lobby || lobby.id!==s.lobby || member.user.bot)return
 const existing=Object.keys(s.rooms).find(id=>s.rooms[id].owner===member.id && g.channels.cache.has(id))
 if(existing)return member.voice.setChannel(existing)
 const c=await g.channels.create({name:('🎧 '+member.displayName).slice(0,90),type:2,parent:lobby.parentId,
   permissionOverwrites:[...lobby.permissionOverwrites.cache.values()].filter(p=>![member.id,g.client.user.id].includes(p.id)).concat([
   {id:member.id,type:1,allow:['ViewChannel','Connect']},
   {id:g.client.user.id,type:1,allow:['ViewChannel','Connect','Speak','ManageChannels','MoveMembers','ManageRoles']}])})
 s.rooms[c.id]={owner:member.id,trusted:[],blocked:[]};save()
 try{
   if(member.voice.channelId===lobby.id)await member.voice.setChannel(c)
   else await reconcile(g,s,save,c.id)
 }catch(e){await reconcile(g,s,save,c.id);throw e}
}
export async function voice(i,key,s,save,admin){
 const g=i.guild,o=i.options
 if(['setup','nonaktif'].includes(key)){
   if(!admin)return 'Butuh izin Kelola Server.'
   if(key==='nonaktif'){delete s.lobby;save();return 'Pembuatan ruang dihentikan.'}
   const l=o.getChannel('lobi')
   if(!l.parentId || s.rooms[l.id])return 'Pilih lobi permanen dalam kategori.'
   await o.getChannel('panel').send({...panel,content:'Lobi Kolega · <#'+l.id+'>'})
   s.lobby=l.id;save();return 'Panel aktif. Masuk ke <#'+l.id+'>.'
 }
 const c=i.member.voice.channel,r=s.rooms[c?.id]
 if(!r)return 'Masuk ke ruang sementara Kolega dahulu.'
 if(key==='info')return 'Pemilik <@'+r.owner+'> • '+c.members.size+' anggota • batas '+(c.userLimit||'bebas')+' • '+c.bitrate/1000+' kbps • '+(c.rtcRegion||'auto')+' • '+r.trusted.length+' diizinkan • '+r.blocked.length+' diblokir'
 if(key==='claim'){
   if(c.members.has(r.owner))return 'Pemilik masih di ruang.'
   await transfer(c,r,i.user.id,save);return 'Sekarang kamu pemilik ruang.'
 }
 if(r.owner!==i.user.id&&!admin)return 'Hanya pemilik ruang atau pengelola server.'
 const value=i.isModalSubmit()?i.fields.getTextInputValue('value').trim():i.values?.[0]
 if(key==='nama'){
   const name=value??o?.getString('teks')?.trim()
   if(!name)return 'Nama tidak boleh kosong.'
   await c.setName(name)
 }else if(key==='limit'||key==='bitrate'){
   const n=Number(value??o?.getInteger(key==='limit'?'jumlah':'kbps'))
   if(!Number.isInteger(n)||n<(key==='limit'?0:8)||n>(key==='limit'?99:384))return 'Angka di luar batas.'
   if(key==='limit')await c.setUserLimit(n)
   else await c.setBitrate(n*1000)
 }else if(key==='region'){
   const region=value??o.getString('lokasi')
   await c.setRTCRegion(region==='auto'?null:region)
 }else if(['hide','show','lock','unlock'].includes(key)){
   const hide=['hide','show'].includes(key)
   const field=hide?'ViewChannel':'Connect'
   const prior=hide?'priorView':'priorConnect'
   const change=['hide','lock'].includes(key)
   const everyone=c.permissionOverwrites.cache.get(g.id)
   if(change && !(prior in r))r[prior]=everyone?.allow.has(field)?true:everyone?.deny.has(field)?false:null
   if(!change && !(prior in r))return 'Pengaturan sudah kembali ke awal.'
   await c.permissionOverwrites.edit(g.roles.everyone,{[field]:change?false:r[prior]})
   if(!change)delete r[prior]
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
     if(key==='trust'||key==='block')await c.permissionOverwrites.edit(m,key==='trust'?access:{Connect:false,ViewChannel:false})
     else await c.permissionOverwrites.delete(id)
     for(const list of ['trusted','blocked'])r[list]=r[list].filter(x=>x!==id)
     if(key==='trust')r.trusted.push(id)
     if(key==='block')r.blocked.push(id)
     save()
     if(key==='block'&&c.members.has(id))await m.voice.disconnect()
   }
 }else if(key==='hapus'||key==='konfirmasi:'+c.id){
   await c.delete('Dihapus pemilik');delete s.rooms[c.id];save();return 'Ruang dihapus.'
 }else return 'Panel sudah kedaluwarsa.'
 return 'Berhasil • '+actions[key]
}
