import {playbackEnabled,publicSearchEnabled} from './audio-config.mjs'

const cache=new Map()
const source='wikimedia_audio'
const license=/^https:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/(?:deed\.[a-z-]+\/?)?$/i
const file=/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/[0-9a-f]\/[0-9a-f]{2}\/[^/?#\\\s]+\.(?:ogg|oga|mp3|flac|wav)$/i

export function isCommonsTrack(track){
 return track?.source==='Wikimedia CC0'&&file.test(track.url)&&!/%(?:2f|5c|00)/i.test(track.url)
}
function recording(row){
 if(row?.source!==source||row.provider!==source||row.license!=='cc0'||row.license_version!=='1.0'||
    !license.test(row.license_url)||row.mature!==false||!Number.isFinite(row.duration)||
    row.duration<30000||row.duration>3600000||typeof row.title!=='string'||!row.title.trim())return
 const name=row.title.replace(/[\r\n\t]+/g,' ').trim().slice(0,100)
 const track={name,source:'Wikimedia CC0',url:row.url,duration:Math.round(row.duration/1000)}
 if(isCommonsTrack(track))return track
}
async function search(query){
 const url=new URL('https://api.openverse.org/v1/audio/')
 url.search=new URLSearchParams({q:query,source,license:'cc0',length:'medium,long',page_size:'10'})
 const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(7000),
   headers:{Accept:'application/json','User-Agent':'Kolega/1.0 (Discord audio search)'}})
 if(!res.ok)throw Error('Openverse HTTP '+res.status)
 const {results}=await res.json()
 if(!Array.isArray(results))throw Error('Format Openverse tidak valid')
 for(const row of results){
   const track=recording(row)
   if(track)return track
 }
}
export async function findCommons(title){
 if(!playbackEnabled()||!publicSearchEnabled())return
 const query=title.trim().replace(/\s+/g,' ').toLowerCase()
 if(!query||query.length>100||query.includes('://'))return
 let entry=cache.get(query)
 if(!entry||entry.until<=Date.now()){
   if(cache.size>=100)cache.delete(cache.keys().next().value)
   entry={until:Date.now()+300000,pending:search(query)}
   cache.set(query,entry)
 }
 try{return await entry.pending}
 catch(e){
   if(cache.get(query)===entry)cache.delete(query)
   throw e
 }
}
