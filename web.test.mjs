import {test} from 'node:test'
import assert from 'node:assert/strict'
import {link,parse,dashboard} from './web.mjs'
import {Readable} from 'node:stream'
function request(server,authorization,body,origin=process.env.PUBLIC_URL){
 const req=Object.assign(Readable.from([JSON.stringify(body)]),{method:'POST',url:'/api',headers:{authorization,origin,'content-type':'application/json'}})
 return new Promise(resolve=>{
   server.emit('request',req,{setHeader(){},writeHead(status){this.status=status},end(value){resolve({status:this.status,json:()=>JSON.parse(value)})}})
 })
}
process.env.BRIDGE_SECRET='a'.repeat(64)
process.env.PUBLIC_URL='https://kolega.example.com'
const allow={has:()=>true}
const member={permissions:allow,user:{id:'x'},voice:{}}
const guild={id:'G',members:{fetch:async()=>member}}
test('validasi input dashboard',()=>{
 const play=parse(guild,member,{command:'play',values:{judul:'Lagu YouTube'}})
 assert.equal(play.options.getString('judul'),'Lagu YouTube')
 assert.throws(()=>parse(guild,member,{command:'play',values:{}}))
 assert.throws(()=>parse(guild,member,{command:'volume',values:{persen:101}}))
 assert.throws(()=>parse(guild,member,{command:'voice',action:'other'}))
 assert.throws(()=>parse(guild,member,{command:'promo',action:'terbaru',values:{region:'EU'}}))
 assert.equal(parse(guild,member,{command:'loop',values:{mode:'satu'}}).options.getString('mode'),'satu')
})
test('sesi sekali pakai, isolasi server, origin, logout dan izin',async t=>{
 const client={guilds:{cache:new Map([['G',guild]])}}
 const server=dashboard({client,read:g=>({guild:g.id}),run:i=>i.guildId})
 const ticket=()=>link({memberPermissions:allow,user:member.user,guildId:'G'}).match(/#([a-f0-9]+)/)[1]
 const post=(key,obj={},origin)=>request(server,'Bearer '+key,obj,origin)
 const key=ticket()
 assert.equal((await post(key,{},'https://invalid.example')).status,403)
 const data=await (await post(key)).json()
 assert.equal(data.guild,'G')
 assert.equal((await post(key)).status,401)
 assert.equal((await (await post(data.access,{guild:'B',command:'stop'})).json()).result,'G')
 await post(data.access,{logout:true})
 assert.equal((await post(data.access)).status,401)
 member.permissions={has:()=>false}
 assert.equal((await post(ticket())).status,401)
})
