import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {catalog,refresh,resolve,library,vote} from './catalog.mjs'
process.env.MUSIC_PLAYBACK_ENABLED='true'
process.env.PUBLIC_MUSIC_SEARCH='false'
process.env.YOUTUBE_MUSIC_ENABLED='false'
const base='https://library.example/catalog.json'
const row={id:'one',title:'Pagi',artist:'Éka',album:'Kota',duration:130,url:'one.ogg'}
const rows=[{...row,id:'two',title:'Pagi Cerah',url:'two.mp3'},row]
test('katalog hanya menerima ID unik dan media HTTPS di origin katalog',()=>{
 assert.equal(catalog(rows,base).get('one').url,'https://library.example/one.ogg')
 for(const url of ['file:///music','//else.example/song','http://library.example/song','']){
   assert.throws(()=>catalog([{...row,url}],base))
 }
 assert.throws(()=>catalog([row,row],base))
})
test('vote unik berasal dari pendengar manusia aktif',()=>{
 const votes=new Set(['gone'])
 const members=['a','b','bot'].map(id=>({id,user:{bot:id==='bot'}}))
 assert.equal(vote(votes,members,'a'),2)
 vote(votes,members,'a')
 vote(votes,members,'bot')
 assert.deepEqual([...votes],['a'])
})
test('pencarian, pemutar, playlist pribadi, DJ, 24/7 dan pemulihan',async t=>{
 const hooks=registerHooks({resolve(specifier,context,next){
   if(specifier!=='@discordjs/voice')return next(specifier,context)
   const source=`
    import {EventEmitter} from 'node:events'
    export const joinVoiceChannel=()=>Object.assign(new EventEmitter(),{state:{},destroy(){},subscribe(){}})
    export const createAudioPlayer=()=>Object.assign(new EventEmitter(),{state:{},stop:()=>false})
    export const createAudioResource=()=>{},entersState=async()=>{},VoiceConnectionStatus={Disconnected:'lost'},AudioPlayerStatus={Idle:'idle'},StreamType={}
   `
   return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(source)}
 }})
 t.after(()=>hooks.deregister())
 const {music,status,checkListeners}=await import('./music.mjs')
 t.mock.method(globalThis,'fetch',async (url,{signal})=>{
   if(String(url)===base)return Response.json(rows)
   return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error())))
 })
 assert.ok(await refresh(base))
 assert.equal(resolve('pagi').id,'one')
 assert.equal(resolve('kota eka cerah').id,'two')
 assert.deepEqual(library('cerah'),[{name:'Pagi Cerah · Éka · Kota',value:'@two'}])
 const db={},save=()=>{}
 const c={id:'voice',type:2,members:[]}
 const g={id:'guild',channels:{cache:new Map([[c.id,c]])}}
 const member={voice:{channel:c},permissions:{has:()=>true},roles:{cache:new Map()}}
 const run=(k,opts={},id='u')=>music({member,guild:g,user:{id},options:{getString:n=>opts[n],getAttachment:()=>opts.file,getRole:n=>opts[n]}},db,save,k)
 const file={url:'https://cdn.discordapp.com/attachments/a/b/QA.wav',size:1024,name:'QA.wav'}
 assert.match(await run('play',{file,judul:'Tes Suara'}),/Masuk antrean/)
 await run('stop')
 await run('play',{judul:'tes suara'},'other')
 assert.equal(status(g.id),undefined)
 g.id='other-guild'
 await run('play',{judul:'tes suara'})
 assert.equal(status(g.id),undefined)
 g.id='guild'
 assert.match(await run('play',{judul:'tes suara'}),/Masuk antrean/)
 assert.equal(status(g.id).source,'Unggahan')
 assert.ok(!JSON.stringify(db).includes('discordapp'))
 await run('stop')
 const start=Date.now()
 const clock=t.mock.method(Date,'now',()=>start+31*60*1000)
 await run('play',{judul:'tes suara'})
 assert.equal(status(g.id),undefined)
 clock.mock.restore()
 await run('play',{judul:'pagi'})
 await run('favorit')
 assert.match(await run('playlist',{aksi:'lihat'}),/Pagi/)
 assert.match(await run('playlist',{aksi:'lihat'},'v'),/tidak ditemukan/)
 await run('play',{koleksi:'@two'})
 await run('stay',{mode:'aktif'})
 checkListeners(g)
 assert.deepEqual(db.playback.ids,['one','two'])
 assert.equal(status(g.id).queue.length,1)
 await run('dj',{role:{id:'dj'}})
 member.permissions.has=()=>false
 assert.match(await run('stop'),/khusus DJ/)
 member.roles.cache.set('dj',true)
 await run('skip')
 assert.deepEqual(db.playback.ids,['two'])
 const snapshot=structuredClone(db)
 await run('stop')
 assert.equal(db.playback,undefined)
 const restarted=await import('./music.mjs?restart')
 await restarted.restore(g,snapshot,save)
 assert.match(restarted.status(g.id).playing,/Cerah/)
 await restarted.music({member,guild:g},snapshot,save,'stop')
})
