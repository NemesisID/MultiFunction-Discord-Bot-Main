import {parseFeed,sendDeals} from './deals.mjs'
import {promoPanel,turnPromo,publishPromo,webOffers} from './promo.mjs'
import {help} from './theme.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {normalize,fresh,successor,nextTrack,commands,offers} from './core.mjs'
test('panduan musik mengikuti sakelar YouTube Music',()=>{
 process.env.MUSIC_PLAYBACK_ENABLED='false'
 process.env.YOUTUBE_MUSIC_ENABLED='false'
 assert.doesNotMatch(help(),/\/play |\/search/)
 process.env.MUSIC_PLAYBACK_ENABLED='true'
 process.env.YOUTUBE_MUSIC_ENABLED='true'
 assert.match(help(),/\/play judul/)
 assert.match(help(),/\/search/)
})
const deal={shop:{name:'Steam'},price:{currency:'IDR',amount:49999},cut:50,url:'https://store.steampowered.com/app/1'}
const game={id:'a',title:'Example',deal}
const promos=Array.from({length:14},(_,n)=>normalize({...game,id:String(n),title:'Game '+(n+1)},'ID'))
const click=(page,index,user='a',guildId='g',ephemeral=false)=>({
 customId:page.components[0].components[index].custom_id,user:{id:user},guildId,message:{flags:{has:flag=>flag==='Ephemeral'&&ephemeral}}
})
test('semua promo dapat dibuka, halaman publik milik pemanggil, anggota lain mendapat salinan privat',()=>{
 const first=promoPanel(promos,'ID','g','a')
 assert.equal(first.embeds[0].fields.length,6)
 assert.match(first.embeds[0].description,/1–6 dari 14/)
 assert.equal(first.components[0].components[1].disabled,true)
 const second=turnPromo(click(first,2))
 assert.equal(second.update,true)
 const last=turnPromo(click(second.body,3)).body
 assert.equal(last.components[0].components[2].disabled,true)
 assert.deepEqual([first,second.body,last].flatMap(p=>p.embeds[0].fields.map(f=>f.name)),promos.map(p=>p.title))
 assert.deepEqual(turnPromo(click(last,1)).body,second.body)
 assert.deepEqual(turnPromo(click(last,0)).body,first)
 assert.equal(turnPromo(click(first,2,'b')).update,false)
 assert.match(turnPromo(click(first,2,'a','other')).body.content,/promo terbaru/)
 assert.match(turnPromo({...click(first,2),customId:'promo:invalid:99'}).body.content,/promo terbaru/)
 assert.equal(promoPanel(promos.slice(0,6),'ID','g','a').components.length,0)
 assert.deepEqual(webOffers(promos,'ID').offers.map(r=>r.title),promos.map(r=>r.title))
})
test('notifikasi mencakup semua promo baru dan tetap dapat dibuka setelah restart',async()=>{
 const sent=[],channel={send:async body=>sent.push(body)}
 const guild={id:'g',members:{me:{id:'app'}},channels:{cache:new Map([['dest',channel]])}}
 const p={channel:'dest',region:'ID',seen:[promos[0].key]}
 await publishPromo(guild,p,promos)
 await publishPromo(guild,p,promos)
 assert.equal(sent.length,1)
 assert.equal(p.seen.length,14)
 assert.equal(sent[0].embeds[0].fields[0].name,'Game 2')
 const saved=JSON.parse(JSON.stringify(p.latest))
 const {turnPromo:afterRestart}=await import('./promo.mjs?restart')
 const next=afterRestart(click(sent[0],2),saved)
 assert.equal(next.update,false)
 assert.equal(next.body.embeds[0].fields[0].name,'Game 8')
 const last=afterRestart(click(next.body,3,'a','g',true),saved)
 assert.equal(last.update,true)
 assert.equal(last.body.embeds[0].fields[0].name,'Game 14')
 const failed={...p,seen:[]}
 channel.send=async()=>{throw Error('offline')}
 await assert.rejects(publishPromo(guild,failed,promos),/offline/)
 assert.deepEqual(failed.seen,[])
})
test('gagal mengirim kontrol webhook membatalkan notifikasi agar bisa dicoba ulang',async()=>{
 let removed=false
 const me={id:'app'}
 const hook={owner:me,name:'Kolega Promo',token:'stub',send:async()=>({delete:async()=>{removed=true}})}
 const c={fetchWebhooks:async()=>[hook],send:async()=>{throw Error('no permission')}}
 const g={id:'g',members:{me},channels:{cache:new Map([['dest',c]])}}
 const p={channel:'dest',region:'ID',delivery:'webhook',seen:[]}
 await assert.rejects(publishPromo(g,p,promos),/no permission/)
 assert.equal(removed,true)
 assert.deepEqual(p.seen,[])
 assert.equal(p.latest,undefined)
})
test('webhook biasa memakai kontrol bot, webhook aplikasi membawa tombol sendiri',async()=>{
 for(const applicationId of [null,'app']){
   const sent=[],buttons=[],me={id:'app'}
   const hook={owner:me,name:'Kolega Promo',token:'stub',applicationId,send:async body=>sent.push(body)}
   const c={fetchWebhooks:async()=>[hook],send:async body=>buttons.push(body)}
   const g={id:'g',members:{me},channels:{cache:new Map([['dest',c]])}}
   await publishPromo(g,{channel:'dest',region:'ID',delivery:'webhook',seen:[]},promos)
   assert.equal(sent.length,1)
   assert.equal(buttons.length,applicationId?0:1)
   if(!applicationId)assert.equal(sent[0].components,undefined)
   assert.equal(turnPromo(click(buttons[0]||sent[0],3)).body.embeds[0].fields.length,2)
 }
})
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
