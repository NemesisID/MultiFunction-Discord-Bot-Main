import {test} from 'node:test'
import assert from 'node:assert/strict'
import {voice,reconcile,joined,prompt,rememberRoomName,roomChanged} from './voice.mjs'
import {createRoomChannel,observe,roomOptions} from './voice-profile.mjs'
import {PermissionsBitField,PermissionOverwrites} from 'discord.js'
import {parse} from './web.mjs'
function fixture(){
 const members=new Map([['A',{id:'A',user:{}}],['B',{id:'B',user:{}}]])
 const edits=[]
 const c={id:'room',members,userLimit:0,bitrate:64000,rtcRegion:null,permissionOverwrites:{cache:new Map(),edit:(...x)=>edits.push(x),delete:id=>edits.push(id)},delete:()=>edits.push('deleted')}
 const guild={id:'G',roles:{everyone:'G'},channels:{cache:new Map([['room',c]])}}
 const s={rooms:{room:{owner:'A',trusted:[],blocked:[],observed:observe(c,guild)}}}
 const i={guild,member:{voice:{channel:c}},user:{id:'B'},isModalSubmit:()=>false}
 return {c,guild,s,i,edits}
}
test('anggota biasa tidak dapat menghapus ruang atau mengatur lobi',async()=>{
 const {s,i,edits}=fixture()
 assert.match(await voice(i,'hapus',s,()=>{},false),/Hanya/)
 assert.match(await voice(i,'setup',s,()=>{},false),/Kelola/)
 assert.deepEqual(edits,[])
})
test('pemilik baru dan pembersihan saat kosong',async()=>{
 const {c,guild,s,edits}=fixture()
 c.members.delete('A')
 await reconcile(guild,s,()=>{},c.id)
 assert.equal(s.rooms.room.owner,'B')
 c.members.clear()
 await reconcile(guild,s,()=>{},c.id)
 assert.equal(edits.at(-1),'deleted')
 assert.deepEqual(s.rooms,{})
})
async function createRoom(guild,s,id,cache=new Map()){
 const lobby={id:'lobby',permissionOverwrites:{cache}}
 guild.client={user:{id:'bot'}}
 s.lobby=lobby.id
 let created
 guild.channels.create=async options=>{
   const rows=options.permissionOverwrites.map(row=>PermissionOverwrites.resolve(row,guild))
   created={id:'new-'+id,...options,permissionOverwrites:{cache:new Map(rows.map(row=>[row.id,overwrite(row.id,row.type,row.allow,row.deny)]))},send:async()=>({id:'panel'})}
   guild.channels.cache.set(created.id,created)
   return created
 }
 await joined({id,displayName:'User '+id,guild,user:{},voice:{channel:lobby,channelId:lobby.id,setChannel:async()=>{}}},s,()=>{})
 return created.name
}
function overwrite(id,type,allow=[],deny=[]){
 return {id,type,allow:new PermissionsBitField(allow),deny:new PermissionsBitField(deny)}
}
function controls(){
 const setup=fixture()
 const {c,guild,i}=setup
 i.user.id='A'
 guild.client={user:{id:'bot'}}
 guild.members={fetch:async id=>({id,user:{}})}
 c.setUserLimit=async n=>{c.userLimit=n}
 c.setBitrate=async n=>{c.bitrate=n}
 c.setRTCRegion=async region=>{c.rtcRegion=region}
 const cache=c.permissionOverwrites.cache
 c.permissionOverwrites.edit=async(target,patch)=>{
   const id=target.id??target
   cache.set(id,{id,type:id===guild.id?0:1,...PermissionOverwrites.resolveOverwriteOptions(patch,cache.get(id))})
 }
 c.permissionOverwrites.delete=async id=>cache.delete(id)
 const run=(key,v)=>voice({...i,options:{getInteger:()=>v,getString:()=>v,getUser:()=>({id:v})}},key,setup.s,()=>{},false)
 return {...setup,run}
}
test('seluruh profil dipulihkan saat pembuatan, termasuk izin lobi, setelah kosong dan restart',async()=>{
 const {s,c,guild,run}=controls()
 for(const [key,v] of [['limit',9],['bitrate',128],['region','singapore'],['hide'],['lock'],['trust','T'],['block','X']])await run(key,v)
 c.members.clear()
 await reconcile(guild,s,()=>{},c.id)
 const restored=JSON.parse(JSON.stringify(s))
 const lobby=new Map([['G',overwrite('G',0,['Connect','Speak'],['SendMessages'])],['T',overwrite('T',1,[],['SendMessages'])]])
 guild.maximumBitrate=96000
 await createRoom(guild,restored,'A',lobby)
 const created=guild.channels.cache.get('new-A'),room=restored.rooms[created.id]
 assert.deepEqual([created.userLimit,created.bitrate,created.rtcRegion],[9,96000,'singapore'])
 assert.equal(restored.roomProfiles.A.bitrate,128000)
 assert.equal(room.priorConnect,true)
 assert.equal(room.priorView,null)
 const access=created.permissionOverwrites.cache
 assert.ok(access.get('G').deny.has(['Connect','ViewChannel','SendMessages']))
 assert.ok(access.get('G').allow.has('Speak'))
 assert.ok(lobby.get('G').allow.has('Connect'))
 for(const id of ['A','bot','T'])assert.ok(access.get(id).allow.has(['Connect','ViewChannel']))
 assert.ok(access.get('T').deny.has('SendMessages'))
 assert.ok(access.get('X').deny.has(['Connect','ViewChannel']))
 assert.deepEqual(room.trusted,['T'])
 assert.deepEqual(room.blocked,['X'])
 await createRoom(guild,restored,'B')
 assert.equal(guild.channels.cache.get('new-B').permissionOverwrites.cache.has('T'),false)
})
test('pembatalan, tanpa batas dan region otomatis tidak menghidupkan ulang pengaturan lama',async()=>{
 const {s,guild,run}=controls()
 for(const [key,v] of [['limit',5],['limit',0],['bitrate',80],['region','japan'],['region','auto'],['hide'],['show'],['lock'],['unlock'],
   ['trust','T'],['block','T'],['unblock','T'],['block','X'],['trust','X'],['untrust','X']])await run(key,v)
 await run('hapus')
 await createRoom(guild,s,'A')
 const c=guild.channels.cache.get('new-A')
 assert.deepEqual([c.userLimit,c.bitrate,c.rtcRegion],[0,80000,null])
 assert.deepEqual([...c.permissionOverwrites.cache.keys()],['A','bot'])
})
test('perubahan Discord saat offline tersimpan sebelum transfer, preferensi pemilik baru tetap terpisah',async()=>{
 const {s,guild,c,run,i}=controls()
 s.roomProfiles={B:{userLimit:2,blocked:['Z']}}
 c.userLimit=6;c.bitrate=88000;c.rtcRegion='japan'
 const cache=c.permissionOverwrites.cache
 cache.set('G',overwrite('G',0,[],['Connect','ViewChannel']))
 cache.set('T',overwrite('T',1,['Connect','ViewChannel']))
 cache.set('X',overwrite('X',1,[],['ViewChannel','Connect']))
 c.members.delete('A')
 await reconcile(guild,s,()=>{},c.id)
 assert.equal(s.rooms.room.owner,'B')
 const saved=structuredClone(s.roomProfiles.A)
 assert.deepEqual(saved,{userLimit:6,bitrate:88000,rtcRegion:'japan',locked:true,hidden:true,trusted:['T'],blocked:['X']})
 i.user.id='B'
 await run('trust','Y')
 await run('region','auto')
 roomChanged(s,guild,c,()=>{})
 assert.deepEqual(s.roomProfiles.A,saved)
 assert.deepEqual(s.roomProfiles.B,{userLimit:2,rtcRegion:null,blocked:['Z'],trusted:['Y']})
})
test('penolakan Discord tidak menyimpan pengaturan yang gagal',async()=>{
 const {s,c,run}=controls()
 const fail=async()=>{throw Error('ditolak')}
 c.setBitrate=c.setUserLimit=c.setRTCRegion=c.permissionOverwrites.edit=fail
 for(const [key,v] of [['limit',7],['bitrate',120],['region','japan'],['lock'],['hide'],['trust','T'],['block','X']])await assert.rejects(run(key,v),/ditolak/)
 assert.equal(s.roomProfiles,undefined)
 assert.equal('priorConnect' in s.rooms.room,false)
})
test('melepas trust dan block memulihkan izin lobi tanpa menghapus izin lain',async()=>{
 const {s,c,guild,run}=controls()
 for(const [id,action] of [['T','trust'],['X','block']]){
   const cache=c.permissionOverwrites.cache
   cache.set(id,overwrite(id,1,['Speak'],['Connect','SendMessages']))
   await run(action,id)
   roomChanged(s,guild,c,()=>{})
   await run('un'+action,id)
   roomChanged(s,guild,c,()=>{})
   assert.ok(cache.get(id).allow.has('Speak'))
   assert.ok(cache.get(id).deny.has(['Connect','SendMessages']))
   assert.ok(!cache.get(id).allow.has('ViewChannel'))
 }
 assert.deepEqual(s.roomProfiles.A.trusted,[])
 assert.deepEqual(s.roomProfiles.A.blocked,[])
})
test('ruang lama dimigrasi sekali dan perubahan manual di Discord bisa dibatalkan',async()=>{
 const {s,c,guild}=controls()
 const r=s.rooms.room
 delete r.observed
 r.priorView=null
 r.blocked=['X']
 const cache=c.permissionOverwrites.cache
 cache.set('G',overwrite('G',0,[],['ViewChannel']))
 cache.set('X',overwrite('X',1,[],['Connect','ViewChannel']))
 roomChanged(s,guild,c,()=>{})
 assert.equal(s.roomProfiles.A.hidden,true)
 assert.deepEqual(s.roomProfiles.A.blocked,['X'])
 cache.clear()
 c.userLimit=4
 roomChanged(s,guild,c,()=>{})
 const p=s.roomProfiles.A
 assert.equal(p.hidden,false)
 assert.deepEqual(p.blocked,[])
 assert.equal(p.userLimit,4)
 roomChanged(s,guild,c,()=>assert.fail('tidak ada perubahan'))
})
test('profil tidak menggandakan izin, blokir diutamakan, pemilik dan bot tetap memiliki akses',()=>{
 const {guild}=controls()
 const {room,options}=roomOptions(guild,{permissionOverwrites:{cache:new Map()}},'A',{
   trusted:['X','Y','Y'],blocked:['A','bot','X','X']
 })
 assert.deepEqual(room.blocked,['X'])
 assert.deepEqual(room.trusted,['Y'])
 assert.equal(options.permissionOverwrites.length,4)
})
test('anggota keluar dan region lama tidak menggagalkan pembuatan atau membuka ruang privat',async()=>{
 const {guild}=controls()
 const p={locked:true,hidden:true,blocked:['X','Y'],rtcRegion:'old'}
 let calls=0
 guild.channels.create=async options=>{
   calls++
   const index=options.permissionOverwrites.findIndex(row=>row.id==='X')
   if(index>=0)throw Object.assign(Error('invalid'),{code:50035,rawError:{errors:{permission_overwrites:{[index]:{}},rtc_region:{}}}})
   return options
 }
 guild.members.fetch=async({user})=>{assert.equal(user,'X');throw Object.assign(Error('left'),{code:10007})}
 const {channel,room}=await createRoomChannel(guild,{permissionOverwrites:{cache:new Map()}},'A','Test',p)
 assert.equal(calls,2)
 assert.equal(channel.rtcRegion,null)
 assert.equal(p.rtcRegion,'old')
 assert.deepEqual(p.blocked,['X','Y'])
 assert.deepEqual(room.blocked,['Y'])
 for(const id of ['G','Y'])assert.ok(channel.permissionOverwrites.find(row=>row.id===id).deny.has(['Connect','ViewChannel']))
})
test('nama dari perintah, dashboard dan modal tetap ada setelah ruang kosong dan restart',async()=>{
 for(const via of ['command','dashboard','modal']){
   const {s,c,guild,i}=fixture()
   i.user.id='A'
   i.isModalSubmit=()=>via==='modal'
   i.options={getString:()=> '  Ruang sore  '}
   i.fields={getTextInputValue:()=> '  Kafe 🎧  '}
   const request=via==='dashboard'?parse(guild,{...i.member,user:i.user},{command:'voice',action:'nama',values:{teks:'  Ruang sore  '}}):i
   c.setName=async name=>{c.name=name;return c}
   let persisted
   const save=()=>{persisted=JSON.stringify(s)}
   await voice(request,'nama',s,save,via==='dashboard')
   assert.equal(JSON.parse(persisted).roomNames.A,c.name)
   c.members.clear()
   await reconcile(guild,s,save,c.id)
   const restored=JSON.parse(persisted)
   assert.deepEqual(restored.rooms,{})
   assert.equal(await createRoom(guild,restored,'A'),via==='modal'?'Kafe 🎧':'Ruang sore')
   assert.equal(await createRoom(guild,restored,'B'),'User B Channel')
   assert.equal(await createRoom(guild,{rooms:{}},'A'),'User A Channel')
 }
})
test('sinkronisasi setelah offline menyimpan perubahan nama sebelum transfer, tanpa menyalin nama bawaan',async()=>{
 const {s,c,guild}=fixture()
 c.name=s.rooms.room.lastName='User A Channel'
 await reconcile(guild,s,()=>assert.fail('nama tetap'),c.id)
 assert.equal(s.roomNames,undefined)
 c.name='Nama saat offline'
 c.members.delete('A')
 await reconcile(guild,s,()=>{},c.id)
 assert.deepEqual(s.roomNames,{A:'Nama saat offline'})
 assert.equal(s.rooms.room.owner,'B')
})
test('perubahan langsung di Discord mengikuti pemilik saat diubah, tanpa mewariskan preferensi',async()=>{
 const {s,c,guild}=fixture()
 s.roomNames={B:'Nama B'}
 const save=()=>{}
 rememberRoomName(s,'lobby','Jangan disimpan',save)
 rememberRoomName(s,c.id,'Studio A',save)
 c.name='Studio A'
 c.members.delete('A')
 await reconcile(guild,s,save,c.id)
 assert.equal(s.rooms.room.owner,'B')
 await reconcile(guild,s,save,c.id)
 assert.deepEqual(s.roomNames,{A:'Studio A',B:'Nama B'})
 rememberRoomName(s,c.id,'Studio B',save)
 delete s.rooms.room
 assert.equal(await createRoom(guild,s,'A'),'Studio A')
 assert.equal(await createRoom(guild,s,'B'),'Studio B')
})
test('gagal mengubah nama, input kosong dan akses ditolak tidak menimpa nama sebelumnya',async()=>{
 const {s,c,i}=fixture()
 s.roomNames={A:'Nama lama'}
 i.options={getString:()=> 'Ubah'}
 c.setName=async()=>{throw Error('Discord menolak')}
 const save=()=>assert.fail('tidak boleh disimpan')
 assert.match(await voice(i,'nama',s,save,false),/Hanya/)
 i.user.id='A'
 await assert.rejects(voice(i,'nama',s,save,false),/Discord menolak/)
 i.options.getString=()=> '  '
 assert.match(await voice(i,'nama',s,save,false),/kosong/)
 assert.deepEqual(s.roomNames,{A:'Nama lama'})
})
test('izin awal kembali setelah dikunci',async()=>{
 const {c,s,i,edits}=fixture()
 c.permissionOverwrites.cache.set('G',{allow:new Set(),deny:new Set(['Connect'])})
 i.user.id='A'
 for(const key of ['lock','unlock'])await voice(i,key,s,()=>{},false)
 assert.deepEqual(edits.at(-1),['G',{Connect:false}])
})
test('gagal pindah tidak meninggalkan ruang kosong',async()=>{
 const {c,s,guild}=fixture()
 c.members.clear()
 guild.client={user:{id:'bot'}}
 guild.channels.create=async()=>c
 s.rooms={};s.lobby='lobby'
 const m={id:'A',guild,user:{},voice:{channelId:'lobby',channel:{id:'lobby',permissionOverwrites:{cache:new Map()}},setChannel:async()=>{throw Error('move')}}}
 await assert.rejects(joined(m,s,()=>{}),/move/)
 assert.deepEqual(s.rooms,{})
})

test('lobi memindahkan pemilik lalu mengirim dua menu ke chat ruang yang sama',async()=>{
 const {c,s,i,guild}=fixture()
 const lobby={id:'lobby',parentId:'category',permissionOverwrites:{cache:new Map()},permissionsFor:()=>({missing:()=>[]})}
 guild.client={user:{id:'bot',displayAvatarURL:()=> 'https://cdn.discordapp.com/avatar.png'}}
 guild.members={me:guild.client.user}
 guild.channels.create=async()=>c
 c.guild=guild
 i.options={getChannel:key=>{assert.equal(key,'lobi');return lobby}}
 s.rooms={}
 const save=()=>{}
 await voice(i,'setup',s,save,true)
 assert.equal(s.lobby,lobby.id)
 const sent=[]
 c.send=async data=>{sent.push(data);return {id:'panel'}}
 const member={id:'A',guild,user:{},voice:{channel:lobby,channelId:lobby.id,setChannel:async target=>sent.push(target.id)}}
 await joined(member,s,save)
 assert.equal(sent[0],c.id)
 assert.equal(sent[1].flags,32768)
 const parts=sent[1].components[0].components
 assert.deepEqual(parts.filter(x=>x.type===1).map(x=>x.components[0].custom_id),['v:settings','v:access','v:info'])
 assert.equal(s.rooms[c.id].panel,'panel')
 let modal
 assert.ok(await prompt({isButton:()=>false,customId:'v:settings',showModal:m=>modal=m},'nama'))
 assert.equal(modal.custom_id,'v:nama')
 c.messages={fetch:async()=>{throw Object.assign(Error(),{code:10008})}}
 i.user.id='A'
 await voice(i,'panel',s,save,false)
 assert.equal(sent.length,3)
})
