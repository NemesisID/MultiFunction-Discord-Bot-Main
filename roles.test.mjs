import test from 'node:test'
import assert from 'node:assert/strict'
import {configure,react,allowed,emojiKey} from './roles.mjs'
import * as panel from './roles.mjs'
function fixture(){
 const perms={has:()=>true}
 const role={id:'r',name:'Gaming',editable:true,permissions:{has:()=>false}}
 const roles=new Set(),calls=[]
 const member={user:{bot:false},roles:{cache:roles,add:id=>{calls.push('+');roles.add(id)},remove:id=>{calls.push('-');roles.delete(id)}}}
 const msg={id:'message',react:async()=>{},edit:async()=>{},delete:async()=>{}}
 const channel={id:'text',type:0,permissionsFor:()=>perms,send:async()=>msg,messages:{fetch:async()=>msg}}
 const guild={id:'guild',ownerId:'admin',roles:{cache:new Map([['r',role]])},members:{me:{id:'bot'},fetch:async()=>member},channels:{cache:new Map([['text',channel]])}}
 const i={guild,member:{id:'admin',permissions:perms},options:{getRole:()=>role,getString:()=> '🎮',getChannel:()=>channel}}
 const s={},save=()=>{},event={user_id:'user',channel_id:'text',message_id:'message',emoji:{name:'🎮'}}
 return {s,role,i,roles,calls,event,member,setup:()=>configure(i,'tambah',s,save),run:add=>react(guild,s,event,add,save)}
}
test('reaksi berulang dan pencabutan',async()=>{
 const f=fixture();await f.setup();await f.run(true);await f.run(true);await f.run(false)
 assert.deepEqual(f.calls,['+','-'])
})
test('role manual tetap di akun',async()=>{
 const f=fixture();f.roles.add('r');await f.setup();await f.run(true);await f.run(false)
 assert.deepEqual(f.calls,[])
})
test('pesan lain, bot dan role berbahaya diabaikan',async()=>{
 const f=fixture();await f.setup();f.event.message_id='other';await f.run(true)
 f.event.message_id='message';f.member.user.bot=true;await f.run(true)
 f.member.user.bot=false;f.role.permissions.has=()=>true;await f.run(true)
 assert.deepEqual(f.calls,[])
})
test('izin pengelola, duplikat dan nonaktif',async()=>{
 const f=fixture()
 assert.equal(allowed(f.i.guild,f.role,{permissions:{has:()=>false}}),false)
 await f.setup();assert.match(await f.setup(),/sudah/)
 await configure(f.i,'hapus',f.s,()=>{});await f.run(true);assert.deepEqual(f.calls,[])
})
test('emoji Discord dan variasi Unicode',()=>{
 assert.equal(emojiKey('❤️'),emojiKey('❤'))
 assert.equal(emojiKey('<a:game:123456789012345678>'),'123456789012345678')
})

test('sinkron sesudah restart memulihkan role tanpa mencabut role manual',async()=>{
 const f=fixture()
 await f.setup()
 const c=f.i.options.getChannel()
 const msg=await c.messages.fetch()
 msg.author={id:'bot'}
 const users=new Map([['bot',{id:'bot',bot:true}],['user',{id:'user'}]])
 const reaction={me:true,emoji:f.event.emoji,users:{fetch:async()=>users}}
 msg.reactions={cache:[reaction]}
 const sync=()=>configure(f.i,'sinkron',f.s,()=>{})
 delete f.s.rules[0].granted
 await sync();await sync()
 assert.deepEqual(f.calls,['+'])
 reaction.users.fetch=async()=>{throw Error('Discord unavailable')}
 await assert.rejects(sync(),/unavailable/)
 assert.deepEqual(f.calls,['+'])
 users.delete('user')
 reaction.users.fetch=async()=>users
 await sync()
 assert.deepEqual(f.calls,['+','-'])
 f.roles.add('r');users.set('user',{id:'user'})
 await sync();users.delete('user');await sync()
 assert.deepEqual(f.calls,['+','-'])
 f.role.editable=false
 assert.match(await sync(),/atas/)
 f.i.guild.members.me.permissions={has:()=>false}
 assert.match(await sync(),/Manage Roles/)
})
test('emoji kustom cocok dari ID mentah setelah pesan tidak di cache',async()=>{
 const f=fixture()
 await f.setup()
 f.s.rules[0].emoji='<:game:123456789012345678>'
 f.event.emoji={id:'123456789012345678',name:'renamed'}
 await f.run(true);await f.run(false)
 assert.deepEqual(f.calls,['+','-'])
})
test('izin ditolak Discord muncul di daftar admin tanpa mencatat role sebagai diberikan',async()=>{
 const f=fixture();await f.setup()
 f.member.roles.add=async()=>{throw Object.assign(Error('Missing Permissions'),{code:50013})}
 await f.run(true)
 const list=await configure(f.i,'daftar',f.s,()=>{})
 assert.match(list,/50013.*Manage Roles/)
 assert.deepEqual(f.s.rules[0].granted,[])
})
test('perubahan yang belum terlihat saat anggota dibaca ulang tidak dilaporkan sukses',async()=>{
 const f=fixture();await f.setup()
 f.member.roles.add=async()=>{}
 await f.run(true)
 assert.match(await configure(f.i,'daftar',f.s,()=>{}),/belum terkonfirmasi/)
 assert.deepEqual(f.s.rules[0].granted,[])
 f.roles.add('r')
 await f.run(false)
 assert.ok(f.roles.has('r'))
})
test('panel mengecek reaksi aktif pemanggil dan memulihkan event yang terlewat',async()=>{
 const f=fixture()
 const channel=f.i.options.getChannel(),msg=await channel.messages.fetch()
 let body
 channel.send=async payload=>{body=payload;return msg}
 await f.setup()
 assert.equal(body.components?.[0].components[0].custom_id,'role:check')
 const id='123456789012345678'
 const users=new Map([[id,{id,bot:false}]])
 msg.author={id:'bot'}
 msg.reactions={cache:[{emoji:f.event.emoji,users:{fetch:async()=>users}}]}
 const i={guild:f.i.guild,channel,channelId:channel.id,message:msg,user:{id},values:['r']}
 const check=()=>panel.checkOwnRole(i,f.s,()=>{})
 assert.match(await check(),/diberikan/)
 assert.deepEqual(f.s.rules[0].granted,[id])
 await check()
 users.clear()
 assert.match(await check(),/dicabut/)
 f.roles.add('r')
 await check()
 assert.deepEqual(f.calls,['+','-'])
 i.message={id:'other'}
 assert.match(await check(),/kedaluwarsa/)
})
