import {existsSync,readFileSync,renameSync,writeFileSync} from 'node:fs'

export const shops={steam:'Steam',epic:'Epic Games Store',gog:'GOG',humble:'Humble Store',fanatical:'Fanatical'}
const hosts={gog:'www.gog.com',epic:'store.epicgames.com',humble:'www.humblebundle.com',fanatical:'www.fanatical.com'}
export const fold=s=>s.toLowerCase().replace(/[™®©]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const query=(base,params)=>base+'?'+new URLSearchParams(params)

// Keep prices in the original shop currency. Several Indonesian storefronts bill in USD.
function normalize(store,region,term,products){
 const words=fold(term).split(' ').filter(Boolean)
 const rows=[]
 for(const p of products){
   if(!p.id||!p.title||!p.url||!words.length||!words.every(w=>fold(p.title).includes(w)))continue
   if(!URL.canParse(p.url))continue
   const link=new URL(p.url)
   if(link.origin!=='https://'+hosts[store]||link.username||link.password)continue
   const {currency,amount,base}=p
   const expiry=typeof p.expiry==='number'&&p.expiry>0?new Date(p.expiry*1000).toISOString():p.expiry||undefined
   const cut=p.cut??Math.round(100*(1-amount/base))
   if(!['USD','IDR'].includes(currency)||region==='US'&&currency!=='USD'||
     !Number.isFinite(amount)||amount<0||!Number.isFinite(base)||base<=amount||
     !Number.isInteger(cut)||cut<1||cut>100||expiry&&!(Date.parse(expiry)>Date.now()))continue
   rows.push({title:p.title,shop:shops[store],source:p.source||shops[store],amount,currency,cut,url:link.href,expiry,
     key:[region,store,p.id,currency,amount,cut].join('|')})
 }
 return rows
}
async function read(url,signal,options={}){
 const r=await fetch(url,{...options,signal,redirect:'error'})
 if(!r.ok)throw Object.assign(Error('Catalog HTTP '+r.status),{status:r.status})
 return r
}
async function gog(region,term,signal){
 const url=query('https://catalog.gog.com/v1/catalog',{countryCode:region,locale:'en-US',currencyCode:'USD',query:term,limit:24})
 const {products}=await (await read(url,signal)).json()
 return products.filter(p=>p.price?.finalMoney&&p.price.baseMoney?.currency===p.price.finalMoney.currency).map(p=>({
   id:p.id,title:p.title,url:p.storeLink,amount:parseFloat(p.price.finalMoney.amount),base:parseFloat(p.price.baseMoney.amount),
   currency:p.price.finalMoney.currency,cut:Math.abs(parseInt(p.price.discount,10))
 }))
}

async function fanatical(region,term,signal){
 const url='https://mcp.fanatical.com/mcp'
 const headers={'content-type':'application/json',accept:'application/json, text/event-stream'}
 async function rpc(method,params,id){
   const response=await read(url,signal,{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',method,params,id})})
   const session=response.headers.get('mcp-session-id')
   if(session)headers['mcp-session-id']=session
   const raw=await response.text()
   if(!id)return
   const message=JSON.parse(raw.split('\n').find(line=>line.startsWith('data:'))?.slice(5)||raw)
   if(message.id!==id||!message.result||message.result.isError)throw Error('Fanatical MCP')
   return message.result
 }
 try{
   await rpc('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'kolega',version:'1.1.0'}},1)
   await rpc('notifications/initialized',{})
   const result=await rpc('tools/call',{name:'search_products',arguments:{query:term,region,limit:20,min_discount:1}},2)
   const data=result.structuredContent?.results?result.structuredContent:JSON.parse(result.content[0].text)
   if(data.region!==region)throw Error('Fanatical region')
   return data.results.filter(p=>p.in_stock!==false).map(p=>({
     id:p.product_id,title:p.name,url:p.url,currency:data.currency,amount:p.price,base:p.full_price,cut:p.discount_percent,expiry:p.valid_until
   }))
 }finally{
   if(headers['mcp-session-id'])await fetch(url,{method:'DELETE',headers,redirect:'error',signal:AbortSignal.timeout(1500)}).catch(()=>{})
 }
}
async function epic(region,term,signal){
 const operation='query searchStore($country:String!,$keywords:String!){Catalog{searchStore(country:$country,allowCountries:$country,keywords:$keywords,count:20,start:0){elements{id title productSlug offerMappings{pageSlug} price(country:$country){totalPrice{originalPrice discountPrice currencyCode currencyInfo{decimals}}}}}}}'
 const url=query('https://store.epicgames.com/graphql',{query:operation,variables:JSON.stringify({country:region,keywords:term})})
 const {data}=await (await read(url,signal)).json()
 return data.Catalog.searchStore.elements.map(p=>{
   const price=p.price?.totalPrice
   const slug=p.offerMappings?.[0]?.pageSlug||p.productSlug
   const unit=10**price?.currencyInfo?.decimals
   return {id:p.id,title:p.title,url:slug&&'https://store.epicgames.com/p/'+slug,currency:price?.currencyCode,
     amount:price?.discountPrice/unit,base:price?.originalPrice/unit}
 })
}
async function humble(region,term,signal){
 const url=query('https://www.humblebundle.com/store/api/search',{country:region,search:term,page:0,request:1,sort:'bestselling'})
 const {results}=await (await read(url,signal)).json()
 return results.filter(p=>p.human_url&&p.current_price?.[1]===p.full_price?.[1]).map(p=>({
   id:p.human_url,title:p.human_name||p.name,url:'https://www.humblebundle.com/store/'+p.human_url,
   amount:p.current_price?.[0],base:p.full_price?.[0],currency:p.current_price?.[1]
 }))
}

// Reserve before sending. Persist the rolling limit across restarts of this bot.
export function reserveCredit(path='data/promo-credits.json',now=Date.now()){
 const recent=existsSync(path)?JSON.parse(readFileSync(path,'utf8')).filter(t=>t>now-31*86400000):[]
 if(recent.length>=900)throw Error('API.SH quota')
 writeFileSync(path+'.tmp',JSON.stringify([...recent,now]),{mode:0o600})
 renameSync(path+'.tmp',path)
}
export async function backupSearch(store,region,term,key,reserve=reserveCredit){
 const path={epic:'epic-games/v1/search',humble:'humble/v1/store/search'}[store]
 if(!path||!key)throw Error('API.SH disabled')
 reserve()
 const url=query('https://api.api.sh/'+path,{q:term,country:region})
 const data=await (await read(url,AbortSignal.timeout(9000),{headers:{'x-api-key':key}})).json()
 if(data.country&&data.country!==region)throw Error('API.SH region')
 return normalize(store,region,term,data.items.map(p=>({
   id:p.slug||p.id,title:p.title||p.name,url:p.url,currency:p.currency,amount:p.price,base:p.original_price??p.full_price,
   cut:p.discount_percent,expiry:p.sale_ends||p.sale_end,source:shops[store]+' (API.SH)'
 })))
}
const loaders={epic,gog,humble,fanatical}
const cooldown=new Map()
export async function catalogSearch(store,region,term){
 if(!(cooldown.get(store)>Date.now())){
   try{
     const products=await loaders[store](region,term,AbortSignal.timeout(9000))
     return normalize(store,region,term,products)
   }catch(error){
     if([403,429].includes(error.status))cooldown.set(store,Date.now()+300000)
   }
 }
 if(['epic','humble'].includes(store)&&process.env.PROMO_APISH_KEY){
   return backupSearch(store,region,term,process.env.PROMO_APISH_KEY)
 }
 throw Error('Catalog unavailable')
}
