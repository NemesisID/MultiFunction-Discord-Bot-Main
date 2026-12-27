const feeds=new Map()
const decode=text=>text.replace(/&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[0-9a-f]+);/gi,(_,code)=>{
 if(code.startsWith('#')){
   const n=Number(code.slice(1).replace(/^x/i,'0x'))
   return n>0&&n<=0x10ffff?String.fromCodePoint(n):''
 }
 return {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '}[code.toLowerCase()]
}).trim()

export function parseFeed(xml,region){
 if(!xml.includes('<rss')||!xml.includes('</rss>'))throw Error('IsThereAnyDeal RSS tidak valid.')
 const rows=[]
 for(const [,item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)){
   const title=decode(item.match(/<title>([\s\S]*?)<\/title>/i)?.[1]||'')
   const url=item.match(/<link>(https:\/\/isthereanydeal\.com\/game\/[^<\s()]+)<\/link>/i)?.[1]
   if(!title||!url)continue
   const desc=item.match(/<description>([\s\S]*?)<\/description>/i)?.[1]||''
   for(const line of desc.split(/<br\s*\/?>/i)){
     const price=decode(line.match(/<b>([^<]+)<\/b>/i)?.[1]||'')
     const shop=decode(line.match(/<a\b[^>]*>([^<]+)<\/a>/i)?.[1]||'')
     const cut=Number(line.match(/<i>[-−]?(\d+)%<\/i>/i)?.[1])
     const free=/^free$/i.test(price)||cut===100
     const amount=free?0:region==='ID'&&/^Rp/i.test(price)?Number(price.replace(/[^\d,]/g,'').replace(',','.')):
       region==='US'&&price.startsWith('$')?Number(price.slice(1).replaceAll(',','')):NaN
     if(!shop||!Number.isFinite(amount)||!(cut>=1&&cut<=100))continue
     rows.push({title,url,shop,amount,cut,key:[region,url,shop,amount,cut].join('|')})
   }
 }
 if(xml.includes('<item>')&&!rows.length)throw Error('IsThereAnyDeal RSS belum memiliki harga yang bisa dibaca.')
 return rows
}

async function load(region){
 const path=region==='ID'?'ID/IDR':'US/USD'
 const res=await fetch('https://isthereanydeal.com/feeds/'+path+'/deals.rss',{
   signal:AbortSignal.timeout(12000),redirect:'error',headers:{Accept:'application/rss+xml, application/xml'}
 })
 if(!res.ok)throw Error('IsThereAnyDeal RSS HTTP '+res.status)
 const chunks=[]
 let size=0
 for await(const chunk of res.body){
   if((size+=chunk.length)>4000000)throw Error('IsThereAnyDeal RSS terlalu besar.')
   chunks.push(chunk)
 }
 return parseFeed(Buffer.concat(chunks).toString('utf8'),region)
}
export async function feedOffers({region,store,title,min=1}){
 if(!['ID','US'].includes(region))throw Error('IsThereAnyDeal region tidak valid.')
 let entry=feeds.get(region)
 if(!entry||entry.until<=Date.now()){
   entry={until:Date.now()+600000,pending:load(region)}
   feeds.set(region,entry)
 }
 let rows
 try{rows=await entry.pending}catch(error){
   if(feeds.get(region)===entry)feeds.delete(region)
   throw error
 }
 return rows.filter(r=>r.cut>=min&&(!title||r.title.toLowerCase().includes(title.toLowerCase()))&&
   (!store||store==='semua'||r.shop.toLowerCase().replace(/[^a-z]/g,'').startsWith(store)))
}

const hookName='Kolega Promo'
export async function delivery(channel,me,mode){
 if(!channel)throw Error('Channel promo tidak tersedia.')
 if(mode!=='webhook')return channel
 const hooks=await channel.fetchWebhooks()
 const owned=hooks.find(h=>h.owner?.id===me.id&&h.name===hookName&&h.token)
 return owned||channel.createWebhook({name:hookName,reason:'Notifikasi IsThereAnyDeal oleh Kolega'})
}
export async function sendDeals(g,p,body){
 const channel=g.channels.cache.get(p.channel)
 const target=await delivery(channel,g.members.me,p.delivery)
 const allowedMentions={parse:[]}
 if(p.delivery==='webhook'&&body.components?.length){
   if(target.applicationId===g.members.me.id)return target.send({...body,withComponents:true,allowedMentions})
   // A regular incoming webhook cannot receive button interactions.
   const {components,...message}=body
   const posted=await target.send({...message,allowedMentions})
   try{
     await channel.send({content:'Buka halaman promo lainnya secara pribadi',components,allowedMentions})
   }catch(error){
     await posted.delete().catch(()=>{})
     throw error
   }
   return
 }
 await target.send({...body,allowedMentions})
}
