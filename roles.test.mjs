import test from 'node:test'
import assert from 'node:assert/strict'
import {configure,react,allowed,emojiKey} from './roles.mjs'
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
