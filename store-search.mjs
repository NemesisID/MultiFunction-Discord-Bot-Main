import {offers} from './core.mjs'

const cache=new Map()
let active=0,retryAt=0
const fold=s=>s.toLowerCase().replace(/[™®©]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()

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
function steamSearch({title,region}){
 const term=title.trim().toLowerCase().replace(/\s+/g,' ')
 const key=region+'|'+term
 if(cache.get(key)?.until>Date.now())return cache.get(key).pending
 if(active>=4||Date.now()<retryAt)return Promise.reject(Error('Steam busy'))
 active++
 const pending=loadSteam(region,term).catch(error=>{
   cache.delete(key)
   throw error
 }).finally(()=>{active--})
 if(cache.size>=128)cache.delete(cache.keys().next().value)
 cache.set(key,{pending,until:Date.now()+300000})
 return pending
}
export async function findPromos(options,itad=offers,steam=steamSearch){
 const {title,store='semua',region,min=1}=options
 if(!['ID','US'].includes(region))throw Error('IsThereAnyDeal region tidak valid.')
 if(!title?.trim()||!['semua','steam'].includes(store))return {items:await itad(options)}
 const [catalog,direct]=await Promise.allSettled([itad(options),steam(options)])
 if(catalog.status==='rejected'&&direct.status==='rejected'){
   throw Error('Steam dan IsThereAnyDeal sedang tidak dapat diakses. Coba lagi nanti.')
 }
 const notice=direct.status==='rejected'?'Steam tidak dapat diakses. Hasil hanya dari IsThereAnyDeal.':
   catalog.status==='rejected'?'IsThereAnyDeal tidak dapat diakses. Hasil hanya dari Steam.':''
 const steamRows=direct.value||[]
 const names=new Set(steamRows.map(r=>fold(r.title)))
 const extra=(catalog.value||[]).filter(r=>r.shop.toLowerCase()!=='steam'||!names.has(fold(r.title)))
 const items=[...steamRows,...extra].filter(r=>r.cut>=min)
 return {items,notice}
}
