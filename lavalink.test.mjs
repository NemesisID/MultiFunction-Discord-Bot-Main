import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {Shoukaku} from 'shoukaku'
import {searchPanel,choose,playerPanel,picked} from './panel.mjs'
import {configure,allowed,youtubeSearch,nodeConfig,playRemote,youtubeTrack,watchUrl,isYouTubeTrack} from './lavalink.mjs'
import {music,status,startAudio} from './music.mjs'

process.env.MUSIC_PLAYBACK_ENABLED='true'
process.env.YOUTUBE_MUSIC_ENABLED='true'

test('mode mati memblokir play, playlist, pencarian, dan restore 24/7 tanpa menghapus antrean',async t=>{
 t.after(()=>{process.env.MUSIC_PLAYBACK_ENABLED='true';process.env.YOUTUBE_MUSIC_ENABLED='true'})
 const request=t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected network')})
 const g={id:'off',channels:{cache:{get:()=>{throw Error('unexpected restore')}}}}
 const db={stay:true,playback:{channel:'v',yt:['dQw4w9WgXcQ']}}
 const i={guild:g,member:{permissions:{has:()=>true},voice:{channel:{id:'v',type:2}}},user:{id:'1'},
   options:{getString:n=>({judul:'Piano',aksi:'putar'})[n],getAttachment:()=>null}}
 for(const value of [undefined,'false','typo']){
   for(const key of ['MUSIC_PLAYBACK_ENABLED','YOUTUBE_MUSIC_ENABLED']){
     if(value===undefined)delete process.env[key]
     else process.env[key]=value
   }
   for(const action of ['play','playlist','resume','stay'])assert.match(await music(i,db,()=>{},action),/pemutaran.*nonaktif/i)
   const r=await youtubeSearch('Piano')
   assert.match(r.notice,/nonaktif/)
   assert.equal(r.url,undefined)
   assert.equal(searchPanel(i,r).components?.length||0,0)
 }
 assert.equal(request.mock.callCount(),0)
 assert.deepEqual(db.playback.yt,['dQw4w9WgXcQ'])
})

test('/search membuka metadata sedangkan /play memerlukan judul dan voice',async t=>{
 const data=Array.from({length:30},(_,i)=>({encoded:'never return',info:{identifier:String(i).padStart(11,'0'),title:'Judul '+i,author:'Piano',uri:'https://invalid.example/'}}))
 const node={rest:{async resolve(query){
   assert.equal(query,'ytmsearch:piano')
   return {loadType:'search',data:[{info:{identifier:'bad'}},...data,data[0]]}
 }}}
 t.mock.method(Shoukaku.prototype,'getIdealNode',()=>node)
 configure(new EventEmitter(),()=>{},{LAVALINK_URL:'https://node.invalid',LAVALINK_PASSWORD:'fake'})
 const i={guildId:'g',guild:{id:'g'},user:{id:'a'},member:{voice:{}},options:{getString:n=>n==='judul'?'piano':null,getAttachment:()=>null}}
 const result=await youtubeSearch('piano')
 assert.equal(result.hits.length,25)
 assert.deepEqual(Object.keys(result.hits[0]),['name','title','artist','url','ytId','query'])
 assert.equal(status('g'),undefined)
 i.member.permissions={has:()=>true}
 assert.match(await music(i,{},()=>{},'play'),/Masuk ke voice/)
 i.member.voice.channel={type:2,id:'v'}
 assert.match(await music({...i,options:{...i.options,getString:()=>null}},{},()=>{},'play'),/Masukkan judul/)
 const view=searchPanel(i,result)
 assert.equal(view.components[0].components[0].url,'https://music.youtube.com/watch?v=00000000000')
 assert.equal(picked({...i,customId:view.components[1].components[0].custom_id}),result.hits[0].url)
 const artists=choose({...i,customId:view.components[2].components[1].custom_id}).page
 assert.match(artists.embeds[0].title,/ARTIS/)
 const byArtist=choose({...i,customId:artists.components[0].components[0].custom_id}).page
 assert.match(byArtist.embeds[0].title,/LAGU/)
 const customId=view.components[2].components[3].custom_id
 const page=choose({...i,customId}).page
 assert.match(page.embeds[0].footer.text,/Halaman 2/)
 assert.ok(choose({...i,customId,user:{id:'b'}}).error)
 assert.equal(page.components[0].components[0].url,result.hits[5].url)
 const play=picked({...i,customId:page.components[1].components[0].custom_id})
 assert.equal(play,result.hits[5].url)
 const artistPage=choose({...i,customId:view.components[2].components[1].custom_id}).page
 assert.match(artistPage.embeds[0].title,/ARTIS/)
 assert.equal(picked({...i,customId:artistPage.components[1].components[0].custom_id}),undefined)
})
test('Kegagalan node menghasilkan tautan resmi saja',async t=>{
 const node={rest:{async resolve(){throw Error('offline')}}}
 t.mock.method(Shoukaku.prototype,'getIdealNode',()=>node)
 configure(new EventEmitter(),()=>{},{LAVALINK_URL:'https://node.invalid',LAVALINK_PASSWORD:'fake'})
 const r=await youtubeSearch('piano & jazz')
 assert.deepEqual(r.hits,[])
 assert.equal(r.url,'https://music.youtube.com/search?q=piano%20%26%20jazz')
 assert.match(r.notice,/gagal/)
})
test('HTTPS default dan sumber non-YouTube ditolak',()=>{
 for(const url of ['http://example.org','https://a:b@host','https://host/test']){
   assert.throws(()=>configure(null,null,{LAVALINK_URL:url,LAVALINK_PASSWORD:'test'}))
 }
 assert.equal(allowed({url:'https://cdn.discordapp.com/file.mp3'}),false)
 assert.equal(allowed({source:'Wikimedia CC0',url:'https://upload.wikimedia.org/wikipedia/commons/a/af/Piano.ogg'}),false)
})
test('HTTP dan WS hanya aktif bila dipilih secara eksplisit',()=>{
 const config={LAVALINK_URL:'http://node.example:2333',LAVALINK_PASSWORD:'dummy',LAVALINK_SECURE:'false'}
 assert.deepEqual(nodeConfig(config),{name:'audio',url:'node.example:2333',auth:'dummy',secure:false})
 assert.equal(nodeConfig({LAVALINK_URL:'https://node.example',LAVALINK_PASSWORD:'dummy'}).secure,true)
 for(const override of [{LAVALINK_SECURE:'true'},{LAVALINK_SECURE:'0'},{LAVALINK_PASSWORD:''},
   {LAVALINK_URL:'https://node.example'},{LAVALINK_URL:'http://node.example/v4'},{LAVALINK_URL:'http://user:pass@node.example'}]){
   assert.throws(()=>nodeConfig({...config,...override}))
 }
})
test('hanya ID YouTube 11 karakter dan tautan watch yang diterima',()=>{
 assert.equal(watchUrl('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=x'),'dQw4w9WgXcQ')
 assert.equal(watchUrl('https://youtu.be/dQw4w9WgXcQ'),'dQw4w9WgXcQ')
 assert.equal(watchUrl('https://evil.example/watch?v=dQw4w9WgXcQ'),undefined)
 assert.equal(youtubeTrack({ytId:'bad'}),undefined)
 const track=youtubeTrack({ytId:'dQw4w9WgXcQ',title:'Uji',artist:'Eka'})
 assert.equal(track.name,'Uji · Eka')
 assert.equal(track.url,'https://music.youtube.com/watch?v=dQw4w9WgXcQ')
 assert.ok(isYouTubeTrack(track))
 process.env.YOUTUBE_MUSIC_ENABLED='false'
 assert.equal(allowed(track),false)
 process.env.YOUTUBE_MUSIC_ENABLED='true'
 assert.equal(allowed(track),true)
})
test('sumber YouTube diterima, sumber asing ditolak',async()=>{
 const yt={name:'Lagu uji',source:'YouTube Music',ytId:'dQw4w9WgXcQ',url:'https://music.youtube.com/watch?v=dQw4w9WgXcQ'}
 const play=(track,info)=>{
   const remote={node:{rest:{resolve:async()=>({loadType:'track',data:{encoded:'mock',info}})}},playTrack:()=>{}}
   return playRemote({remote,sequence:0,volume:0.5,db:{}},track,AbortSignal.timeout(2000))
 }
 await play(yt,{sourceName:'youtube',identifier:'dQw4w9WgXcQ',length:1000})
 await assert.rejects(play(yt,{sourceName:'http',identifier:'dQw4w9WgXcQ'}),/tidak diizinkan/)
 await assert.rejects(play(yt,{sourceName:'soundcloud',identifier:'dQw4w9WgXcQ'}),/tidak diizinkan/)
 await assert.rejects(play(yt,{sourceName:'youtube',identifier:'aaaaaaaaaaa'}),/berubah/)
 await assert.rejects(play(yt,{sourceName:'youtube'}),/berubah/)
 await assert.rejects(play({name:'Audio uji',source:'Wikimedia CC0',url:'https://upload.wikimedia.org/wikipedia/commons/3/37/Test.ogg'},
   {sourceName:'http'}),/Sumber privat/)
})

test('/play judul mencari di node lalu memutar audio YouTube Music',async t=>{
 const requests=[]
 const node={rest:{async resolve(query){
   requests.push(query)
   if(query.startsWith('ytmsearch:'))return {loadType:'search',data:[{encoded:'unused',info:{identifier:'00000000000',title:'Pagi',author:'Eka'}}]}
   return {loadType:'track',data:{encoded:'yt-encoded',info:{sourceName:'youtube',identifier:'00000000000',title:'Pagi',author:'Eka',length:180000,isSeekable:true}}}
 }}}
 const played=[]
 const remote=Object.assign(new EventEmitter(),{node,async playTrack(body){played.push(body);this.emit('start',body)},async stopTrack(){}})
 t.mock.method(Shoukaku.prototype,'getIdealNode',()=>node)
 const join=t.mock.method(Shoukaku.prototype,'joinVoiceChannel',async()=>remote)
 t.mock.method(Shoukaku.prototype,'leaveVoiceChannel',async()=>{})
 configure(new EventEmitter(),()=>{},{LAVALINK_URL:'https://node.invalid',LAVALINK_PASSWORD:'fake'})
 const i={guild:{id:'no-library'},member:{voice:{channel:{id:'v',type:2}},permissions:{has:()=>true}},user:{id:'u'},
   options:{getString:n=>n==='judul'?'Pagi Eka':null,getAttachment:()=>null}}
 const result=await music(i,{},()=>{},'play')
 await new Promise(done=>setImmediate(done))
 assert.match(result,/Masuk antrean/)
 assert.deepEqual(requests,['ytmsearch:Pagi Eka','https://music.youtube.com/watch?v=00000000000'])
 assert.equal(join.mock.callCount(),1)
 assert.equal(played[0].track.encoded,'yt-encoded')
 assert.equal(status(i.guild.id).source,'YouTube Music')
 assert.equal(status(i.guild.id).state,'playing')
 assert.equal(status(i.guild.id).playing,'Pagi · Eka')
 await music(i,{},()=>{},'stop')
})
test('node tanpa ytmsearch memakai ytsearch sebagai cadangan',async t=>{
 const requests=[]
 const node={rest:{async resolve(query){
   requests.push(query)
   if(query.startsWith('ytmsearch:'))return {loadType:'empty'}
   return {loadType:'search',data:[{encoded:'unused',info:{identifier:'00000000000',title:'Pagi',author:'Eka'}}]}
 }}}
 t.mock.method(Shoukaku.prototype,'getIdealNode',()=>node)
 configure(new EventEmitter(),()=>{},{LAVALINK_URL:'https://node.invalid',LAVALINK_PASSWORD:'fake'})
 const result=await youtubeSearch('Pagi Eka')
 assert.deepEqual(requests,['ytmsearch:Pagi Eka','ytsearch:Pagi Eka'])
 assert.equal(result.hits.length,1)
 assert.equal(result.hits[0].ytId,'00000000000')
 assert.equal(result.hits[0].query,'ytmsearch:Pagi · Eka')
})
test('Sesi Lavalink, kontrol, filter, antrean dan peristiwa terlambat',async t=>{
 const events=[],requests=[]
 const titles={'12345678901':['Midnight Cruiser','Kolega'],'22222222222':['Space Echo','Kolega'],'33333333333':['Sunrise','Kolega']}
 const node={rest:{async resolve(query){
   requests.push(query)
   if(query==='ytmsearch:midnite kruiser')return {loadType:'search',data:[{info:{identifier:'12345678901',title:'Midnight Cruiser',author:'Kolega'}}]}
   if(query==='ytmsearch:Space Echo')return {loadType:'search',data:[{info:{identifier:'22222222222',title:'Space Echo',author:'Kolega'}}]}
   if(query==='ytmsearch:Kolega')return {loadType:'search',data:[{info:{identifier:'33333333333',title:'Sunrise',author:'Kolega'}}]}
   const id=query.match(/^https:\/\/music\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})$/)?.[1]
   const pair=titles[id]
   if(!pair)throw Error('unexpected provider')
   return {loadType:'track',data:{encoded:'enc-'+id,info:{sourceName:'youtube',identifier:id,title:pair[0],author:pair[1],length:90000,isSeekable:true}}}
 }}}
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
 process.env.LAVALINK_URL='https://node.invalid'
 process.env.LAVALINK_PASSWORD='fake'
 startAudio(new EventEmitter())
 const channel={type:2,id:'voice'}
 const i={user:{id:'1',username:'u'},member:{permissions:{has:()=>true},voice:{channel}},guild:{id:'g',shardId:0}}
 const db={}
 const run=async(k,opts={})=>{
   i.options={getAttachment:()=>null,getString:n=>opts[n],getInteger:n=>opts[n]}
   const r=await music(i,db,()=>{},k)
   await new Promise(done=>setImmediate(done))
   return r
 }
 await run('efek',{mode:'bass'})
 await run('play',{judul:'midnite kruiser'})
 assert.deepEqual(requests.slice(-2),['ytmsearch:midnite kruiser','https://music.youtube.com/watch?v=12345678901'])
 assert.equal(join.mock.calls[0].arguments[0].channelId,'voice')
 assert.equal(events[0].track.encoded,'enc-12345678901')
 assert.equal(status('g').engine,'Lavalink')
 assert.equal(status('g').state,'playing')
 assert.ok(events[0].filters.equalizer.length)
 assert.equal(playerPanel(status('g')).components.length,2)
 await run('pause')
 await run('volume',{persen:45})
 assert.equal(remote.paused,true)
 await run('resume')
 await run('seek',{detik:30})
 assert.equal(status('g').elapsed,30)
 await run('play',{judul:'Space Echo'})
 assert.equal(status('g').queue.length,1)
 await run('skip')
 assert.match(status('g').playing,/Space Echo/)
 await run('previous')
 assert.match(status('g').playing,/Midnight Cruiser/)
 await run('replay')
 assert.equal(status('g').queue.length,1)
 remote.emit('end',{...events.at(-1),reason:'finished'})
 await new Promise(done=>setImmediate(done))
 assert.match(status('g').playing,/Space Echo/)
 await run('autoplay',{mode:'aktif'})
 remote.emit('end',{...events.at(-1),reason:'finished'})
 await new Promise(done=>setImmediate(done))
 assert.equal(status('g').requested,'Autoplay')
 assert.match(status('g').playing,/Sunrise/)
 await run('stop')
 assert.equal(leave.mock.callCount(),1)
 assert.equal(status('g'),undefined)
 assert.equal(db.playback,undefined)
 remote.removeAllListeners()
 await run('play',{judul:'Space Echo'})
 assert.deepEqual(db.playback.yt,['22222222222'])
 remote.emit('closed',{code:4006})
 assert.equal(status('g'),undefined)
 assert.deepEqual(db.playback.yt,['22222222222'])
 await run('stop')
 assert.equal(db.playback,undefined)
 const joins=join.mock.callCount()
 const pending=run('play',{judul:'midnite kruiser'})
 i.member.voice.channel={type:2,id:'another'}
 assert.match(await pending,/Ruang suara berubah/)
 assert.equal(join.mock.callCount(),joins)
})
