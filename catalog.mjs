let tracks=new Map()
const fold=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().trim()
export function catalog(rows,base){
 const result=new Map()
 if(!Array.isArray(rows)||rows.length>5000)throw Error('Katalog maksimal 5000 entri')
 for(const {id,title,artist='',album='',url,duration} of rows){
   const src=new URL(url,base)
   if(typeof id!=='string'||!/^[\w-]{1,64}$/.test(id)||result.has(id)||
      ![title,artist,album].every(x=>typeof x==='string'&&x.length<=120)||!title.trim()||
      typeof url!=='string'||!url.trim()||src.protocol!=='https:'||src.origin!==new URL(base).origin||src.username||src.password||
      !Number.isFinite(duration)||duration<=0)throw Error('Format katalog tidak valid')
   const name=[title,artist,album].filter(Boolean).join(' · ').slice(0,100)
   result.set(id,{id,artist,name,url:src.href,duration,keywords:fold([title,artist,album].join(' ')),title:fold(title)})
 }
 return result
}
export async function refresh(base=process.env.MUSIC_CATALOG_URL){
 if(!base)return false
 try{
   const url=new URL(base)
   if(url.protocol!=='https:'||url.username||url.password)throw Error()
   const res=await fetch(url,{signal:AbortSignal.timeout(10000),redirect:'error'})
   if(!res.ok)throw Error()
   const chunks=[]
   let size=0
   for await(const chunk of res.body){
     if((size+=chunk.length)>4000000)throw Error()
     chunks.push(chunk)
   }
   const custom=catalog(JSON.parse(Buffer.concat(chunks).toString()),url)
   tracks=custom
   return true
 }catch{console.warn('Katalog musik gagal dimuat. Periksa MUSIC_CATALOG_URL dan format JSON.');return false}
}
export const hasLibrary=()=>tracks.size>0
export const lookup=id=>tracks.get(id)
export function library(query=''){
 const q=fold(query),terms=q.split(/\s+/)
 const rank=t=>t.title===q?0:t.title.startsWith(q)?1:2
 return [...tracks.values()].filter(t=>terms.every(w=>t.keywords.includes(w)))
   .sort((a,b)=>rank(a)-rank(b)).map(({name,id})=>({name,value:'@'+id}))
}
export function resolve(query){
 if(query.startsWith('@'))return lookup(query.slice(1))
 if(!query.trim())return
 const hit=library(query)[0]
 return hit&&lookup(hit.value.slice(1))
}
// Metadata may identify a recording, but only the connected library supplies its audio.
export function matchRecording(hit){
 if(!hit?.title||!hit.artist)return
 const artist=fold(hit.artist).replace(/\s+-\s+topic$/,'')
 const title=fold(hit.title)
 if(!artist||!title)return
 const matches=[...tracks.values()].filter(t=>t.title===title&&fold(t.artist)===artist)
 if(matches.length===1)return matches[0]
}
export function vote(votes,members,id){
 const active=new Set(members.filter(m=>!m.user.bot).map(m=>m.id))
 for(const v of votes)if(!active.has(v))votes.delete(v)
 if(active.has(id))votes.add(id)
 return Math.floor(active.size/2)+1
}
