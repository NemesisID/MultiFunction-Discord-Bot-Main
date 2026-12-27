import {offers} from './core.mjs'
import {shops,fold,catalogSearch} from './catalogs.mjs'

const cache=new Map()
let retryAt=0
const active=new Map()

async function request(path,params,signal){
 const url='https://store.steampowered.com/api/'+path+'?'+new URLSearchParams(params)
 const res=await fetch(url,{signal,redirect:'error',headers:{Accept:'application/json'}})
 if(res.status===429){
   const seconds=Number(res.headers.get('retry-after'))
   retryAt=Date.now()+1000*(Number.isFinite(seconds)&&seconds>60?seconds:60)
 }
 if(!res.ok)throw Error('Steam HTTP '+res.status)
 return res.json()
}
async function loadSteam(region,term){
 const currency=region==='ID'?'IDR':'USD'
 const params={cc:region,l:'english'}
 const signal=AbortSignal.timeout(9000)
 const {items}=await request('storesearch/',{...params,term},signal)
 if(!Array.isArray(items))throw Error('Steam search')
 const priced=items.filter(a=>a.type==='app'&&Number.isSafeInteger(a.id)&&a.id>0&&a.name&&a.price)
 if(priced.length&&!priced.some(a=>a.price.currency===currency))throw Error('Steam currency')
 const apps=priced.filter(a=>a.price.currency===currency&&a.price.initial>a.price.final).slice(0,20)
 if(!apps.length)return []
 // One batch for the storefront's actual discount percentages, including rounded IDR prices.
 const prices=await request('appdetails',{...params,appids:apps.map(a=>a.id).join(','),filters:'price_overview'},signal)
 if(!apps.some(a=>prices[a.id]?.success&&prices[a.id].data?.price_overview?.currency===currency))throw Error('Steam prices')
 const rows=[]
 for(const {id,name} of apps){
   const price=prices[id]?.data?.price_overview
   if(!prices[id]?.success||!price)continue
   const {initial,final,discount_percent:cut}=price
   if(price.currency!==currency||!Number.isSafeInteger(final)||final<0||!(initial>final)||
     !Number.isInteger(cut)||cut<1||cut>100)continue
   const amount=final/100
   rows.push({title:name,shop:'Steam',source:'Steam',amount,cut,url:'https://store.steampowered.com/app/'+id+'/?cc='+region,
     key:[region,'steam',id,amount,cut].join('|')})
 }
 return rows
}
function search(store,{title,region}){
 const term=title.trim().toLowerCase().replace(/\s+/g,' ')
 const key=store+'|'+region+'|'+term
 if(cache.get(key)?.until>Date.now())return cache.get(key).pending
 const count=active.get(store)||0
 if(count>=3||store==='steam'&&Date.now()<retryAt)return Promise.reject(Error('Store busy'))
 active.set(store,count+1)
 const request=store==='steam'?loadSteam(region,term):catalogSearch(store,region,term)
 const pending=request.catch(error=>{
   cache.delete(key)
   throw error
 }).finally(()=>active.set(store,active.get(store)-1))
 if(cache.size>=128)cache.delete(cache.keys().next().value)
 const ttl=['epic','humble'].includes(store)&&process.env.PROMO_APISH_KEY?7200000:300000
 cache.set(key,{pending,until:Date.now()+ttl})
 return pending
}
export async function findPromos(options,itad=offers,lookup=search){
 const {title,store='semua',region,min=1}=options
 if(!['ID','US'].includes(region))throw Error('IsThereAnyDeal region tidak valid.')
 if(!title?.trim())return {items:await itad(options)}
 if(store!=='semua'&&!Object.hasOwn(shops,store))throw Error('Toko tidak dikenal.')
 const sources=store==='semua'?Object.keys(shops):[store]
 if(store==='semua'||store==='steam'||process.env.ITAD_KEY)sources.push('itad')
 const results=await Promise.allSettled(sources.map(async s=>s==='itad'?itad(options):lookup(s,options)))
 const failed=[],items=[],seen=new Set()
 let exhausted=false
 for(const [n,result] of results.entries()){
   const s=sources[n]
   if(result.status==='rejected'){
     if(result.reason?.message==='API.SH quota')exhausted=true
     failed.push(shops[s]||'IsThereAnyDeal')
     continue
   }
   for(const r of result.value){
     const shop=Object.keys(shops).find(k=>fold(r.shop).startsWith(k))||fold(r.shop)
     const key=shop+'|'+fold(r.title)
     if(seen.has(key)||r.expiry&&Date.parse(r.expiry)<=Date.now())continue
     seen.add(key)
     if(r.cut>=min)items.push(r)
   }
 }
 const notice=failed.length?'Harga belum bisa diperiksa di '+failed.join(', ')+'.'+(exhausted?' Batas pemakaian API.SH Kolega tercapai.':''):''
 return {items,notice,unavailable:failed.length===sources.length}
}
