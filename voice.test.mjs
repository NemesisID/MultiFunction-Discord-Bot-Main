import {test} from 'node:test'
import assert from 'node:assert/strict'
import {voice,reconcile,joined,prompt} from './voice.mjs'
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
