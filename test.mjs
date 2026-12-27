import {parseFeed,sendDeals} from './deals.mjs'
import {help} from './theme.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {normalize,fresh,successor,nextTrack,commands,offers} from './core.mjs'
test('panduan musik mengikuti ketersediaan pustaka judul',()=>{
 process.env.MUSIC_PLAYBACK_ENABLED='false'
 process.env.YOUTUBE_MUSIC_ENABLED='false'
 assert.doesNotMatch(help(true),/\/play |\/search/)
 process.env.MUSIC_PLAYBACK_ENABLED='true'
 process.env.YOUTUBE_MUSIC_ENABLED='true'
 assert.equal(typeof help,'function')
 assert.match(help(false),/\/play file/)
 assert.match(help(false),/\/play judul/)
 assert.match(help(true),/\/play judul/)
})
const deal={shop:{name:'Steam'},price:{currency:'IDR',amount:49999},cut:50,url:'https://store.steampowered.com/app/1'}
const game={id:'a',title:'Example',deal}
test('harga toko tidak dikonversi',()=>{
 assert.equal(normalize(game,'ID').amount,49999)
 assert.equal(normalize(game,'US'),null)
 assert.equal(normalize({...game,deal:{...deal,expiry:'2020-01-01'}},'ID'),null)
})
test('diskon, duplikasi dan perubahan harga',()=>{
 const item=normalize(game,'ID')
 assert.equal(fresh([item],{min:55}).length,0)
 assert.equal(fresh([item,item],{min:50}).length,1)
 assert.equal(fresh([item],{seen:[item.key]}).length,0)
 assert.equal(fresh([item],{seen:[]}).length,1)
})
test('pemilik keluar dan bot ditinggal',()=>{
 const members=[{id:'x',user:{bot:true}},{id:'b',user:{}},{id:'a',user:{}}]
 assert.equal(successor(members,'a'),'a')
 assert.equal(successor(members,'z'),'b')
 assert.equal(successor(members.slice(0,1),'a'),undefined)
})
test('loop dan skip',()=>{
 const s={queue:['b'],current:'a',loop:'semua'}
 assert.equal(nextTrack(s),'b')
 assert.deepEqual(s.queue,['a'])
 s.loop='satu'
 assert.equal(nextTrack(s,true),'a')
 assert.equal(nextTrack(s,true),undefined)
})
test('command unik dan urutan argumen',()=>{
 assert.equal(new Set(commands.map(c=>c.name)).size,commands.length)
 function check(list){let optional=false; for(const o of list){if(o.required)assert.ok(!optional);else optional=true;check(o.options||[])}}
 check(commands)
})
test('pencarian mengambil harga per negara dan toko',async()=>{
 const calls=[]
 const get=async(path,params,body)=>{
 calls.push([path,params,body])
 if(path.includes('search'))return [{id:'a',title:'Example'}]
 if(path.includes('shops'))return [{id:61,title:'Steam'}]
 return [{id:'a',deals:[deal]}]
 }
 const result=await offers({region:'ID',store:'steam',title:'Example'},get)
 assert.equal(result[0].title,'Example')
 assert.ok(calls.some(([,p,b])=>p.country==='ID'&&String(p.shops)==='61'&&b[0]==='a'))
})

test('RSS IsThereAnyDeal tanpa kunci, filter, mata uang dan cache region',async t=>{
 const xml='<rss><item><title>A &amp; B</title><link>https://isthereanydeal.com/game/a/info/</link><description><![CDATA[<b>Rp 12.500</b> <i>-50%</i> <a>Steam</a><br/><b>$4.99</b> <i>-30%</i> <a>GOG</a>]]></description></item></rss>'
 assert.equal(parseFeed(xml,'US')[0].amount,4.99)
 assert.throws(()=>parseFeed('<html/>','ID'))
 const before=process.env.ITAD_KEY
 delete process.env.ITAD_KEY
 t.after(()=>{if(before!==undefined)process.env.ITAD_KEY=before})
 const get=t.mock.method(globalThis,'fetch',async url=>{
   assert.equal(url,'https://isthereanydeal.com/feeds/ID/IDR/deals.rss')
   return new Response(xml)
 })
 const opts={region:'ID',store:'steam',title:'a & b',min:50}
 const rows=await offers(opts)
 assert.equal(rows[0].amount,12500)
 assert.deepEqual(await offers({...opts,min:51}),[])
 assert.deepEqual(await offers({...opts,store:'epic'}),[])
 assert.equal(get.mock.callCount(),1)
})
test('webhook promo hanya memakai webhook buatan bot di channel tujuan',async()=>{
 const sent=[],me={id:'bot'}
 const hooks=[{owner:{id:'other'},token:'x',name:'Kolega Promo'}]
 const c={fetchWebhooks:async()=>hooks,createWebhook:async({name})=>{
   const hook={owner:me,name,token:'stub',send:async body=>sent.push(body)}
   hooks.push(hook);return hook
 }}
 const g={members:{me},channels:{cache:new Map([['dest',c]])}}
 const p={channel:'dest',delivery:'webhook'}
 for(let n=0;n<2;n++)await sendDeals(g,p,{content:'@everyone'})
 assert.equal(sent.length,2)
 assert.deepEqual(sent[0].allowedMentions,{parse:[]})
 assert.equal(hooks.length,2)
 assert.deepEqual(Object.keys(p),['channel','delivery'])
})
