import {PermissionOverwrites} from 'discord.js'

const fields=['userLimit','bitrate','rtcRegion']
const toggles={Connect:['locked','priorConnect'],ViewChannel:['hidden','priorView']}
const lists=['trusted','blocked']
export function permission(row,field){
 return row?.allow.has(field,false)?true:row?.deny.has(field,false)?false:null
}
export function pair(row){
 return {Connect:permission(row,'Connect'),ViewChannel:permission(row,'ViewChannel')}
}
export function profile(s,r){
 s.roomProfiles??={}
 return s.roomProfiles[r.owner]??={}
}
function setMember(target,id,list){
 for(const key of lists)target[key]=(target[key]||[]).filter(x=>x!==id)
 if(list)target[list].push(id)
}
export function rememberMember(s,r,id,list){
 // Change only this member. A transferred room may still have its previous owner's ACL.
 setMember(r,id,list)
 setMember(profile(s,r),id,list)
}
export function observe(c,g){
 const cache=c.permissionOverwrites.cache
 const members={}
 for(const row of cache.values()){
   if(row.type!==1||row.id===g.client?.user.id)continue
   const {Connect,ViewChannel}=pair(row)
   if(Connect!==null&&Connect===ViewChannel)members[row.id]=Connect?'trusted':'blocked'
 }
 return {userLimit:c.userLimit,bitrate:c.bitrate,rtcRegion:c.rtcRegion,...pair(cache.get(g.id)),members}
}
export function syncSettings(s,r,current,save){
 const old=r.observed
 if(!old){
   // Existing rooms predate profiles. Keep only explicitly managed access rules.
   const p=profile(s,r)
   for(const key of fields)if(current[key]!==undefined&&p[key]===undefined)p[key]=current[key]
   for(const [flag,prior] of Object.values(toggles))if(prior in r)p[flag]??=true
   for(const list of lists)if(r[list].length)p[list]??=[...r[list]]
 }else{
   let changed=false
   for(const key of fields){
     if(current[key]===old[key]||current[key]===undefined)continue
     profile(s,r)[key]=current[key]
     changed=true
   }
   for(const [field,[flag,prior]] of Object.entries(toggles)){
     if(current[field]===old[field])continue
     changed=true
     if(current[field]===false&&!(prior in r)){
       r[prior]=old[field]
       profile(s,r)[flag]=true
     }else if(current[field]!==false&&prior in r){
       delete r[prior]
       profile(s,r)[flag]=false
     }
   }
   for(const id of new Set([...Object.keys(old.members),...Object.keys(current.members)])){
     const next=current.members[id]
     if(old.members[id]===next)continue
     changed=true
     if(id===r.owner)continue
     const initial=r.baseMembers?.[id]
     const allowed=next==='trusted'
     const inherited=initial?.Connect===allowed&&initial?.ViewChannel===allowed
     if(next&&!inherited){
       if(!r[next].includes(id))rememberMember(s,r,id,next)
     }else if(lists.some(k=>r[k].includes(id)))rememberMember(s,r,id,null)
   }
   if(!changed)return
 }
 r.observed=current
 save()
}

export function roomOptions(g,lobby,owner,p={}){
 const bot=g.client.user.id
 const permissions=new Map(lobby.permissionOverwrites.cache)
 const room={owner,trusted:[],blocked:[],baseMembers:{}}
 for(const row of permissions.values()){
   if(row.type===1&&row.id!==bot&&row.id!==owner)room.baseMembers[row.id]=pair(row)
 }
 const options={}
 if(p.userLimit!=null)options.userLimit=p.userLimit
 if(p.bitrate!=null)options.bitrate=Math.min(p.bitrate,g.maximumBitrate??384000)
 if('rtcRegion' in p)options.rtcRegion=p.rtcRegion
 function merge(id,type,patch){
   const bits=PermissionOverwrites.resolveOverwriteOptions(patch,permissions.get(id))
   permissions.set(id,{id,type,...bits})
 }
 for(const [field,[flag,prior]] of Object.entries(toggles)){
   if(!p[flag])continue
   room[prior]=permission(permissions.get(g.id),field)
   merge(g.id,0,{[field]:false})
 }
 for(const list of lists){
   const allow=list==='trusted'
   for(const id of new Set(p[list])){
     if(id===owner||id===bot||id===g.id||allow&&p.blocked?.includes(id))continue
     room[list].push(id)
     merge(id,1,{ViewChannel:allow,Connect:allow})
   }
 }
 permissions.set(owner,{id:owner,type:1,allow:['ViewChannel','Connect','ReadMessageHistory']})
 permissions.set(bot,{id:bot,type:1,allow:['ViewChannel','Connect','Speak','ManageChannels','MoveMembers','ManageRoles','SendMessages','ReadMessageHistory','EmbedLinks']})
 return {options:{...options,permissionOverwrites:[...permissions.values()]},room}
}

export async function createRoomChannel(g,lobby,owner,name,p){
 const {options,room}=roomOptions(g,lobby,owner,p)
 const create=()=>g.channels.create({name,type:2,parent:lobby.parentId,...options})
 try{
   return {channel:await create(),room}
 }catch(error){
   // Only retry a rejected payload, never an ambiguous timeout or a permission failure.
   const errors=error.rawError?.errors
   if(error.code!==50035||!errors)throw error
   let retry=false
   if(errors.rtc_region&&options.rtcRegion){
     options.rtcRegion=null
     retry=true
   }
   const absent=new Set()
   for(const index of Object.keys(errors.permission_overwrites||{})){
     const id=options.permissionOverwrites[index]?.id
     if(!id||!lists.some(k=>room[k].includes(id)))continue
     try{await g.members.fetch({user:id,force:true})}
     catch(e){
       if(e.code!==10007&&e.code!==10013)throw e
       absent.add(id)
     }
   }
   if(absent.size){
     options.permissionOverwrites=options.permissionOverwrites.filter(row=>!absent.has(row.id))
     for(const key of lists)room[key]=room[key].filter(id=>!absent.has(id))
     retry=true
   }
   if(!retry)throw error
   return {channel:await create(),room}
 }
}
