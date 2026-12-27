import {test} from 'node:test'
import assert from 'node:assert/strict'
import {voice,reconcile,joined,prompt,rememberRoomName} from './voice.mjs'
import {parse} from './web.mjs'
function fixture(){
 const members=new Map([['A',{id:'A',user:{}}],['B',{id:'B',user:{}}]])
 const edits=[]
 const c={id:'room',members,permissionOverwrites:{cache:new Map(),edit:(...x)=>edits.push(x),delete:id=>edits.push(id)},delete:()=>edits.push('deleted')}
 const guild={id:'G',roles:{everyone:'G'},channels:{cache:new Map([['room',c]])}}
 const s={rooms:{room:{owner:'A',trusted:[],blocked:[]}}}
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
async function createRoom(guild,s,id){
 const lobby={id:'lobby',permissionOverwrites:{cache:new Map()}}
 guild.client={user:{id:'bot'}}
 s.lobby=lobby.id
 let created
 guild.channels.create=async({name})=>{
   created={id:'new-'+id,name,send:async()=>({id:'panel'})}
   guild.channels.cache.set(created.id,created)
   return created
 }
 await joined({id,displayName:'User '+id,guild,user:{},voice:{channel:lobby,channelId:lobby.id,setChannel:async()=>{}}},s,()=>{})
 return created.name
}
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
   assert.equal(await createRoom(guild,restored,'B'),'🎧 User B')
   assert.equal(await createRoom(guild,{rooms:{}},'A'),'🎧 User A')
 }
})
test('sinkronisasi setelah offline menyimpan perubahan nama sebelum transfer, tanpa menyalin nama bawaan',async()=>{
 const {s,c,guild}=fixture()
 c.name=s.rooms.room.lastName='🎧 User A'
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
