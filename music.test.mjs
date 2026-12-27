import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {Shoukaku} from 'shoukaku'
import {vote} from './core.mjs'
import {configure} from './lavalink.mjs'
import {music,status,checkListeners,restore} from './music.mjs'
process.env.MUSIC_PLAYBACK_ENABLED='true'
process.env.YOUTUBE_MUSIC_ENABLED='true'
const songs={
 '12345678901':{title:'Midnight Cruiser',author:'Kolega'},
 '22222222222':{title:'Space Echo',author:'Kolega'},
 '33333333333':{title:'Sunrise',author:'Kolega'}
}
function fakeNode(){
 const node={queries:[],rest:{async resolve(query){
   node.queries.push(query)
   if(query.startsWith('ytmsearch:')){
     const q=query.slice(10).toLowerCase()
     if(q==='midnight cruiser')return {loadType:'search',data:[{info:{identifier:'12345678901',title:'Midnight Cruiser',author:'Kolega'}}]}
     if(q==='space echo')return {loadType:'search',data:[{info:{identifier:'22222222222',title:'Space Echo',author:'Kolega'}}]}
     if(q==='kolega')return {loadType:'search',data:[{info:{identifier:'33333333333',title:'Sunrise',author:'Kolega'}}]}
     return {loadType:'empty'}
   }
   if(query.startsWith('ytsearch:'))return {loadType:'empty'}
   const id=query.match(/^https:\/\/music\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})$/)?.[1]
   const meta=songs[id]
   if(!meta)return {loadType:'empty'}
   return {loadType:'track',data:{encoded:'enc-'+id,info:{sourceName:'youtube',identifier:id,title:meta.title,author:meta.author,length:180000,isSeekable:true}}}
 }}}
 return node
}
test('vote unik berasal dari pendengar manusia aktif',()=>{
 const votes=new Set(['gone'])
 const members=['a','b','bot'].map(id=>({id,user:{bot:id==='bot'}}))
 assert.equal(vote(votes,members,'a'),2)
 vote(votes,members,'a')
 vote(votes,members,'bot')
 assert.deepEqual([...votes],['a'])
})
test('pemutar YouTube Music, favorit, playlist, DJ, 24/7 dan pemulihan',async t=>{
 const node=fakeNode()
 const events=[]
 const remote=Object.assign(new EventEmitter(),{
   node,position:15000,
   async playTrack(body){events.push(body);this.emit('start',body)},
   async stopTrack(){},async setPaused(value){this.paused=value},
   async update(body){Object.assign(this,body)}
 })
 const proto=Shoukaku.prototype
 t.mock.method(proto,'getIdealNode',()=>node)
 const join=t.mock.method(proto,'joinVoiceChannel',async()=>remote)
 const leave=t.mock.method(proto,'leaveVoiceChannel',async()=>{})
 configure(new EventEmitter(),()=>{},{LAVALINK_URL:'https://node.invalid',LAVALINK_PASSWORD:'fake'})
 const db={},save=()=>{}
 const c={id:'voice',type:2,members:[]}
 const g={id:'guild',channels:{cache:new Map([[c.id,c]])}}
 const member={voice:{channel:c},permissions:{has:()=>true},roles:{cache:new Map()}}
 const i={guild:g,guildId:g.id,channel:c,user:{id:'u',username:'u'},member,options:{}}
 const optsFor=opts=>({getString:n=>opts[n],getInteger:n=>opts[n],getAttachment:()=>null,getRole:n=>opts[n]})
 const run=async(k,opts={})=>{
   i.options=optsFor(opts)
   const result=await music(i,db,save,k)
   await new Promise(done=>setImmediate(done))
   return result
 }
 assert.match(await run('play',{judul:'Midnight Cruiser'}),/Masuk antrean/)
 assert.equal(status(g.id).engine,'Lavalink')
 assert.equal(status(g.id).source,'YouTube Music')
 assert.equal(status(g.id).playing,'Midnight Cruiser · Kolega')
 assert.equal(join.mock.callCount(),1)
 await run('play',{judul:'Space Echo'})
 assert.equal(status(g.id).queue.length,1)
 await run('favorit')
 assert.deepEqual(db.lists.u[0].yt,['12345678901'])
 assert.match(await run('playlist',{aksi:'lihat'}),/YouTube Music/)
 const other={...i,user:{id:'v',username:'v'},options:optsFor({aksi:'lihat'})}
 assert.match(await music(other,db,save,'playlist'),/tidak ditemukan/)
 await run('playlist',{aksi:'tambah',nama:'Kerja'})
 assert.deepEqual(db.lists.u.find(l=>l.name==='kerja').yt,['12345678901'])
 await run('stay',{mode:'aktif'})
 checkListeners(g)
 assert.deepEqual(db.playback.yt,['12345678901','22222222222'])
 assert.equal('ids' in db.playback,false)
 await run('dj',{role:{id:'dj'}})
 member.permissions.has=()=>false
 assert.match(await run('stop'),/khusus DJ/)
 member.roles.cache.set('dj',true)
 await run('skip')
 assert.equal(status(g.id).playing,'Space Echo · Kolega')
 assert.deepEqual(db.playback.yt,['22222222222'])
 const snapshot=structuredClone(db)
 await run('stop')
 assert.equal(db.playback,undefined)
 assert.equal(leave.mock.callCount(),1)
 assert.match(await run('play',{judul:'https://example.com/song.mp3'}),/tanpa URL/)
 assert.match(await run('play',{judul:''}),/Masukkan judul/)
 const restarted=await import('./music.mjs?restart')
 const joins=join.mock.callCount()
 await restarted.restore(g,{stay:true,playback:{channel:c.id,ids:['one'],yt:[]}},save)
 assert.equal(join.mock.callCount(),joins)
 await restarted.restore(g,snapshot,save)
 assert.match(restarted.status(g.id).playing,/Space Echo/)
 await new Promise(done=>setImmediate(done))
 await restarted.music(i,snapshot,save,'stop')
 assert.equal(restarted.status(g.id),undefined)
})
test('kick atau channel dibubarkan menyimpan checkpoint antrean',async t=>{
 const node=fakeNode()
 const remote=Object.assign(new EventEmitter(),{node,position:0,
   async playTrack(body){this.emit('start',body)},async stopTrack(){},async setPaused(){},async update(b){Object.assign(this,b)}})
 const proto=Shoukaku.prototype
 t.mock.method(proto,'getIdealNode',()=>node)
 const join=t.mock.method(proto,'joinVoiceChannel',async()=>remote)
 t.mock.method(proto,'leaveVoiceChannel',async()=>{})
 configure(new EventEmitter(),()=>{},{LAVALINK_URL:'https://node.invalid',LAVALINK_PASSWORD:'fake'})
 const db={},save=()=>{}
 const c={id:'voice2',type:2,members:[{user:{bot:false}}]}
 const g={id:'guild2',channels:{cache:new Map([[c.id,c]])}}
 const member={voice:{channel:c},permissions:{has:()=>true},roles:{cache:new Map()}}
 const i={guild:g,guildId:g.id,channel:c,user:{id:'u',username:'u'},member,options:{}}
 const optsFor=opts=>({getString:n=>opts[n],getInteger:n=>opts[n],getAttachment:()=>null,getRole:n=>opts[n]})
 const run=async(k,opts={})=>{
   i.options=optsFor(opts)
   const result=await music(i,db,save,k)
   await new Promise(done=>setImmediate(done))
   return result
 }
 await run('play',{judul:'Midnight Cruiser'})
 await run('play',{judul:'Space Echo'})
 assert.deepEqual(db.playback.yt,['12345678901','22222222222'])
 c.members=[]
 checkListeners(g)
 assert.equal(status(g.id),undefined)
 assert.deepEqual(db.playback.yt,['12345678901','22222222222'])
 assert.equal(db.playback.held,true)
 const joins=join.mock.callCount()
 await restore(g,db,save)
 assert.equal(join.mock.callCount(),joins)
 assert.match(await run('play',{judul:'kolega'}),/Masuk antrean/)
 assert.equal(status(g.id).playing,'Midnight Cruiser · Kolega')
 assert.deepEqual(status(g.id).queue,['YouTube Music · 22222222222','Sunrise · Kolega'])
 remote.emit('closed')
 await new Promise(done=>setImmediate(done))
 assert.equal(status(g.id),undefined)
 assert.equal(db.playback.held,true)
 assert.deepEqual(db.playback.yt,['12345678901','22222222222','33333333333'])
})
