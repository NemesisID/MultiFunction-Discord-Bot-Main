import {randomBytes} from 'node:crypto'
import {escapeMarkdown} from 'discord.js'
import {fresh} from './core.mjs'
import {sendDeals} from './deals.mjs'
import {accent} from './theme.mjs'

const size=6
const panels=new Map()
const priceFormats={
 ID:new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}),
 US:new Intl.NumberFormat('id-ID',{style:'currency',currency:'USD'})
}
export function webOffers(items,region,notice=''){
 const itad=process.env.ITAD_KEY?'IsThereAnyDeal API':'IsThereAnyDeal RSS'
 const source=[...new Set(items.map(row=>row.source||itad))].join(' + ')
 return {source,notice,offers:items.map(({title,shop,cut,url,amount,expiry,currency})=>({
   title,shop,cut,url,expiry,price:amount===0?'GRATIS':priceFormats[currency==='USD'?'US':region].format(amount)
 }))}
}
function snapshot(items,region,guild,user,notice){
 return {...webOffers(items,region,notice),region,guild,user,id:randomBytes(9).toString('hex'),timestamp:new Date().toISOString()}
}
function remember(panel){
 for(const [key,value] of panels)if(value.until<=Date.now())panels.delete(key)
 if(panels.size>=128)panels.delete(panels.keys().next().value)
 panels.set(panel.id,{panel,until:Date.now()+(panel.user?1800000:86400000)})
}
function field({title,shop,cut,url,expiry,price}){
 const name=escapeMarkdown(title).slice(0,230)
 const label=escapeMarkdown(shop).slice(0,80)
 const link=url.replaceAll('(','%28').replaceAll(')','%29')
 const store=link.length<=500?'['+label+']('+link+')':label
 const end=Date.parse(expiry)
 return {name,value:'**'+price+'**  ·  −'+cut+'%  ·  '+store+(end?'  ·  berakhir <t:'+Math.floor(end/1000)+':R>':'')}
}
function render(panel,page=0){
 const {offers,region,id,source,timestamp}=panel
 const start=page*size,total=offers.length,pages=Math.ceil(total/size)
 const fields=offers.slice(start,start+size).map(field)
 const button=(label,n,disabled,style=2)=>({type:2,style,label,disabled,custom_id:'promo:'+id+':'+n+':'+label})
 const components=pages===1?[]:[{type:1,components:[
   button('Awal',0,page===0),button('Sebelumnya',Math.max(0,page-1),page===0),
   button('Berikutnya',Math.min(pages-1,page+1),page===pages-1,1),button('Akhir',pages-1,page===pages-1)
 ]}]
 return {embeds:[{color:accent,author:{name:'KOLEGA   /   PROMO GAME'},
   title:'Diskon '+(region==='ID'?'Indonesia 🇮🇩':'Amerika Serikat 🇺🇸'),
   description:'**Halaman '+(page+1)+' / '+pages+'**  ·  '+(start+1)+'–'+(start+fields.length)+' dari '+total+' promo'+(panel.notice?'\n'+panel.notice:''),
   fields,footer:{text:source+' • Periksa harga dan kupon saat checkout'},timestamp}],components}
}
export function promoPanel(items,region,guild,user,notice){
 const panel=snapshot(items,region,guild,user,notice)
 if(items.length>size)remember(panel)
 return render(panel)
}
export function turnPromo(i,latest){
 const [,id,raw]=i.customId.split(':')
 const entry=panels.get(id)
 const panel=latest?.id===id?latest:entry?.until>Date.now()?entry.panel:null
 const page=Number(raw)
 if(!panel||panel.guild!==i.guildId||!Number.isInteger(page)||page<0||page*size>=panel.offers.length){
   return {update:false,body:{content:'Halaman promo sudah tidak tersedia. Buka /promo terbaru atau ulangi /promo cari.'}}
 }
 // A reader browsing a shared notification gets a private copy.
 return {update:i.message.flags.has('Ephemeral')||panel.user===i.user.id,body:render(panel,page)}
}
export async function publishPromo(g,p,items,notice){
 const batch=fresh(items,p)
 if(!batch.length)return
 const panel=snapshot(batch,p.region,g.id,undefined,notice)
 await sendDeals(g,p,render(panel))
 if(batch.length>size){
   remember(panel)
   p.latest=panel
 }
 p.seen=[...(p.seen||[]),...batch.map(d=>d.key)].slice(-1500)
}
