import {parseFeed,sendDeals} from './deals.mjs'
import {promoPanel,turnPromo,publishPromo,webOffers} from './promo.mjs'
import {help} from './theme.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {normalize,fresh,successor,nextTrack,commands,offers} from './core.mjs'
import {findPromos} from './store-search.mjs'
import {backupSearch,reserveCredit} from './catalogs.mjs'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
test('Dave The Diver di luar RSS, harga Steam regional, cache lintas kapital dan diskon minimum',async t=>{
 const opts={region:'ID',store:'steam',title:'Dave The Diver',min:50}
 const get=t.mock.method(globalThis,'fetch',async url=>{
   const {pathname,searchParams:q}=new URL(url)
   assert.equal(q.get('cc'),'ID')
   if(pathname==='/api/storesearch/'){
     assert.equal(q.get('term'),'dave the diver')
     return Response.json({items:[
       {id:1868140,type:'app',name:'DAVE THE DIVER',price:{currency:'IDR',initial:16599900,final:8299900}},
       {id:2,type:'app',name:'DLC',price:{currency:'USD',initial:499,final:299}},
       {id:3,type:'app',name:'Demo'}
     ]})
   }
   assert.equal(pathname,'/api/appdetails')
   assert.equal(q.get('appids'),'1868140')
   return Response.json({1868140:{success:true,data:{price_overview:{currency:'IDR',initial:16599900,final:8299900,discount_percent:50}}}})
 })
 const rss=async()=>[]
 const [{items},mixed]=await Promise.all([findPromos(opts,rss),findPromos({...opts,title:'  DAVE   THE DIVER '},rss)])
 assert.equal(items.length,1)
 assert.deepEqual(mixed.items,items)
 assert.equal(items[0].amount,82999)
 assert.equal(items[0].cut,50)
 assert.match(items[0].url,/steampowered\.com\/app\/1868140\//)
 assert.match(webOffers(items,'ID').source,/Steam/)
 assert.deepEqual((await findPromos({...opts,min:51},rss)).items,[])
 assert.equal(get.mock.callCount(),2)
})
test('pencarian menggabungkan toko, menghapus Steam ganda, dan mengisolasi gangguan sumber',async()=>{
 const options={store:'semua',title:'Portal',region:'US'}
 const item={shop:'Steam',title:'Portal',cut:80,amount:1.99,key:'a'}
 const other={...item,shop:'GOG',key:'b'}
 const direct={...item,source:'Steam',title:'PORTAL™',key:'c'}
 const itad=async()=>[item,other],steam=async s=>s==='steam'?[direct]:[]
 const fail=async()=>{throw Error('offline')}
 assert.deepEqual((await findPromos(options,itad,steam)).items,[direct,other])
 assert.deepEqual((await findPromos(options,fail,steam)).items,[direct])
 const partial=await findPromos(options,itad,fail)
 assert.deepEqual(partial.items,[item,other])
 assert.match(partial.notice,/Steam/)
 assert.equal((await findPromos(options,fail,fail)).unavailable,true)
 const unused=async()=>assert.fail('Steam seharusnya tidak diakses')
 assert.deepEqual(await findPromos({...options,title:''},itad,unused),{items:[item,other]})
})
test('empat katalog tanpa RSS, mata uang asli, diskon minimum dan judul relevan',async t=>{
 const requests=[]
 const title='Resident Evil'
 const restore=['ITAD_KEY','PROMO_APISH_KEY']
 for(const k of restore){
   const before=process.env[k]
   delete process.env[k]
   t.after(()=>{if(before!==undefined)process.env[k]=before})
 }
 t.mock.method(globalThis,'fetch',async (url,init)=>{
   const {hostname,searchParams:q}=new URL(url)
   requests.push(hostname)
   if(hostname==='catalog.gog.com'){
     assert.equal(q.get('countryCode'),'ID')
     const p={id:1,title,storeLink:'https://www.gog.com/en/game/re',price:{discount:'-75%',baseMoney:{amount:'20',currency:'USD'},finalMoney:{amount:'5',currency:'USD'}}}
     return Response.json({products:[p,{...p,title:'Other'},{...p,storeLink:'https://other.test/'}]})
   }
   if(hostname==='www.humblebundle.com'){
     assert.equal(q.get('country'),'ID')
     return Response.json({results:[{human_name:title,human_url:'resident-evil',current_price:[5,'USD'],full_price:[10,'USD']}]})
   }
   if(hostname==='store.epicgames.com'){
     assert.equal(JSON.parse(q.get('variables')).country,'ID')
     const price={totalPrice:{currencyCode:'IDR',currencyInfo:{decimals:2},originalPrice:10000000,discountPrice:4000000}}
     return Response.json({data:{Catalog:{searchStore:{elements:[{id:'e',title,productSlug:'resident-evil',price}]}}}})
   }
   assert.equal(hostname,'mcp.fanatical.com')
   if(init.method==='DELETE')return new Response(null)
   const {method,id,params}=JSON.parse(init.body)
   if(method==='initialize')return Response.json({id,result:{}},{headers:{'mcp-session-id':'stub'}})
   assert.equal(init.headers['mcp-session-id'],'stub')
   if(method==='notifications/initialized')return new Response(null)
   assert.equal(params.arguments.region,'ID')
   const results=[{product_id:'f',name:title,url:'https://www.fanatical.com/en/game/resident-evil',full_price:20,price:6,discount_percent:70,valid_until:2000000000}]
   return new Response('event: message\ndata: '+JSON.stringify({id,result:{structuredContent:{region:'ID',currency:'USD',results}}})+'\n\n')
 })
 const unused=t.mock.fn(async()=>[])
 for(const [store,cut] of [['gog',75],['epic',60],['humble',50],['fanatical',70]]){
   const opts={store,region:'ID',title,min:cut}
   const {items,notice}=await findPromos(opts,unused)
   assert.equal(notice,'',store)
   assert.equal(items.length,1)
   assert.equal(items[0].cut,cut)
   assert.match(webOffers(items,'ID').offers[0].price,store==='epic'?/Rp.*40\.000/:/US\$/)
   assert.equal((await findPromos({...opts,min:cut+1},unused)).items.length,0)
 }
 assert.equal(unused.mock.callCount(),0)
 assert.equal(requests.length,7)
})
test('API.SH cadangan hanya memakai host tetap, region dan anggaran tersimpan',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'kolega-catalog-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const path=join(dir,'credits.json'),now=Date.now()
 writeFileSync(path,JSON.stringify(Array(898).fill(now)))
 const get=t.mock.method(globalThis,'fetch',async (url,init)=>{
   const u=new URL(url)
   assert.equal(u.origin,'https://api.api.sh')
   assert.equal(u.searchParams.get('country'),'ID')
   assert.equal(init.headers['x-api-key'],'stub')
   const product=u.pathname==='/epic-games/v1/search'?
     {id:'1',title:'Test',price:50000,original_price:100000,currency:'IDR',url:'https://store.epicgames.com/p/test'}:
     {slug:'test',name:'Test',price:5,full_price:10,currency:'USD',url:'https://www.humblebundle.com/store/test'}
   return Response.json({items:[{...product,discount_percent:50}]})
 })
 const lookup=s=>backupSearch(s,'ID','test','stub',()=>reserveCredit(path,now))
 assert.equal((await lookup('epic'))[0].amount,50000)
 assert.equal((await lookup('humble'))[0].amount,5)
 await assert.rejects(lookup('epic'),/quota/)
 assert.equal(get.mock.callCount(),2)
 reserveCredit(path,now+32*86400000)
})
test('Steam US terpisah dari ID, harga region salah dan batas permintaan memicu peringatan',async t=>{
 const {findPromos:lookup}=await import('./store-search.mjs?regions')
 const get=t.mock.method(globalThis,'fetch',async url=>{
   const req=new URL(url)
   if(req.searchParams.get('term')==='limited')return new Response(null,{status:429})
   const price={currency:'USD',initial:1999,final:999,discount_percent:50}
   if(req.pathname==='/api/storesearch/')return Response.json({items:[{id:1,type:'app',name:'Game',price}]})
   return Response.json({1:{success:true,data:{price_overview:price}}})
 })
 const find=(region,title='Game')=>lookup({region,title,store:'steam'},async()=>[])
 assert.equal((await find('US')).items[0].amount,9.99)
 assert.match((await find('ID')).notice,/Steam/)
 assert.match((await find('US','limited')).notice,/Steam/)
 assert.match((await find('ID','next')).notice,/Steam/)
 assert.equal(get.mock.callCount(),4)
})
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
