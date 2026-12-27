import {setTimeout as wait} from 'node:timers/promises'
import {response} from './theme.mjs'
const blocked=['Administrator','ManageGuild','ManageRoles','ManageChannels','ManageMessages','ManageWebhooks','ManageThreads','ManageEvents','ManageGuildExpressions','BanMembers','KickMembers','ModerateMembers','MuteMembers','DeafenMembers','MoveMembers','MentionEveryone','ViewAuditLog','ManageNicknames']
export function allowed(g,r,m){
 if(m&&(!m.permissions.has('ManageGuild')||!m.permissions.has('ManageRoles')))return false
 if(!r||r.id===g.id||r.managed||!r.editable||blocked.some(p=>r.permissions.has(p)))return false
 return !m||m.id===g.ownerId||m.roles.highest.comparePositionTo(r)>0
}
export function emojiKey(s){
 return s.match(/^<a?:\w+:(\d{16,20})>$/)?.[1]??s.replace(/\uFE0F/g,'')
}
function content(list,g){
 const body=response('Role komunitas','## Pilih role kamu\nTambahkan reaksi biasa untuk mengambil role. Lepas reaksinya untuk mengembalikan role. Jika profil belum berubah, pilih role di menu untuk memeriksa reaksimu.\n\n'+list.map(x=>x.emoji+'   ·   <@&'+x.role+'>').join('\n'))
 body.components=[{type:1,components:[{type:3,custom_id:'role:check',placeholder:'Periksa dan sinkronkan role saya',options:list.map(x=>({
   value:x.role,label:(g.roles.cache.get(x.role)?.name||'Role terhapus').slice(0,100),
   emoji:x.emoji.startsWith('<')?{id:emojiKey(x.emoji)}:{name:x.emoji}
 }))}]}]
 return body
}
function problem(g,role,m){
 if(!role)return 'Role sudah dihapus.'
 if(g.members.me?.permissions&&!g.members.me.permissions.has('ManageRoles'))return 'Beri Kolega izin Manage Roles.'
 if(!role.editable&&!role.managed)return 'Pindahkan role Kolega ke atas '+role.name+' di pengaturan server.'
 if(!allowed(g,role,m))return 'Pilih role biasa di bawah pengelola, tanpa izin moderasi atau integrasi.'
}
const matchReaction=(msg,key)=>msg.reactions.cache.find(r=>(r.emoji.id||emojiKey(r.emoji.name))===key)
async function sync(g,m,c,group,s,save){
 if(!group.length)return 'Belum ada panel role di channel ini.'
 for(const rule of group){
   const issue=problem(g,g.roles.cache.get(rule.role),m)
   if(issue)return issue
 }
 let msg
 try{msg=await c.messages.fetch({message:group[0].message,force:true})}
 catch(e){
   if(e.code!==10008)throw e
   msg=await c.send(content(group,g))
   for(const rule of group)rule.message=msg.id
   save()
 }
 if(msg.author.id!==g.members.me.id)return 'Panel ini bukan milik Kolega.'
 await msg.edit(content(group,g))
 let added=0,removed=0,active=0,failed=0
 for(const rule of group){
   const key=emojiKey(rule.emoji)
   let reaction=matchReaction(msg,key)
   if(!reaction?.me)reaction=await msg.react(rule.emoji)
   const users=new Set()
   let after
   for(;;){
     const page=await reaction.users.fetch({limit:100,after,type:0})
     for(const user of page.values())if(!user.bot)users.add(user.id)
     if(page.size<100)break
     after=page.lastKey()
   }
   active+=users.size
   const granted=new Set(rule.granted||[])
   for(const id of new Set([...users,...granted])){
     const add=users.has(id)
     const changed=await react(g,s,{message_id:msg.id,channel_id:c.id,user_id:id,emoji:reaction.emoji},add,save)
     if(changed==='added')added++
     if(changed==='removed')removed++
     if(changed==='failed')failed++
   }
 }
 return 'Panel <#'+c.id+'> diperiksa. '+active+' reaksi biasa aktif, '+added+' role diberikan, '+removed+' dicabut, '+failed+' gagal.'+(failed?' Periksa /autorole daftar.':'')
}
export function roleView(g,m,s){
 const roles=[...g.roles.cache.values()].filter(r=>allowed(g,r,m)).map(r=>({id:r.id,name:r.name}))
 const rules=(s.rules||[]).filter(x=>g.channels.cache.get(x.channel)?.permissionsFor(m)?.has('ViewChannel')).map(({role,emoji,channel,message,last})=>({role,emoji,channel,message,last,name:g.roles.cache.get(role)?.name||'Role terhapus'}))
 return {roles,rules}
}
export async function configure(i,action,s,save){
 const {guild:g,member:m,options:o}=i
 if(!m.permissions.has('ManageGuild')||!m.permissions.has('ManageRoles'))return 'Perlu izin Kelola Server dan Kelola Role.'
 const rules=s.rules??=[]
 if(action==='daftar'){
   const lines=roleView(g,m,s).rules.map(x=>x.emoji+' <@&'+x.role+'> di <#'+x.channel+'>  ·  '+(problem(g,g.roles.cache.get(x.role),m)||x.last||'[Buka panel](https://discord.com/channels/'+g.id+'/'+x.channel+'/'+x.message+')'))
   return lines.join('\n').slice(0,1900)||'Belum ada aturan.'
 }
 const c=o.getChannel('channel')
 if(!c||c.type!==0||!c.permissionsFor(m)?.has(['ViewChannel','SendMessages']))return 'Pilih channel teks yang bisa Anda gunakan.'
 const group=rules.filter(x=>x.channel===c.id)
 if(action!=='hapus'&&!c.permissionsFor(g.members.me)?.has(['ViewChannel','SendMessages','EmbedLinks','ReadMessageHistory','AddReactions']))return 'Cek izin bot di channel termasuk Add Reactions dan Read Message History.'
 if(action==='sinkron')return sync(g,m,c,group,s,save)
 const emoji=o.getString('emoji').trim(),key=emojiKey(emoji)
 const rule=group.find(x=>emojiKey(x.emoji)===key)
 if(action==='hapus'){
   if(!rule)return 'Aturan tidak ditemukan.'
   const role=g.roles.cache.get(rule.role)
   if(role&&m.id!==g.ownerId&&m.roles.highest.comparePositionTo(role)<=0)return 'Role berada di atas posisi Anda.'
   const remaining=group.filter(x=>x!==rule)
   try{
     const msg=await c.messages.fetch(rule.message)
     if(remaining.length){
       await msg.edit(content(remaining,g))
       const reaction=msg.reactions?.cache.find(r=>(r.emoji.id||emojiKey(r.emoji.name))===key)
       await reaction?.users.remove(g.members.me.id).catch(()=>{})
     }else await msg.delete()
   }catch(e){if(e.code!==10008)throw e}
   s.rules=rules.filter(x=>x!==rule);save()
   return 'Aturan dihapus. Role yang sudah diterima tetap dimiliki.'
 }
 const role=o.getRole('role')
 const issue=problem(g,role,m)
 if(issue)return issue
 if(rule||rules.some(x=>x.role===role.id))return 'Emoji di channel ini atau role tersebut sudah dipakai.'
 if(group.length>=20)return 'Batas 20 emoji per panel.'
 if(/^\d{16,20}$/.test(key)){
   if(!g.emojis.cache.has(key)||!emoji.startsWith('<'))return 'Gunakan emoji milik server ini.'
 }else if(!/\p{Emoji}/u.test(emoji)||[...new Intl.Segmenter().segment(emoji)].length!==1)return 'Masukkan satu emoji, misalnya 🎮.'
 const entry={channel:c.id,role:role.id,emoji,granted:[]}
 const body=content([...group,entry],g)
 const msg=group.length?await c.messages.fetch(group[0].message):await c.send(body)
 try{
   await msg.react(emoji)
   if(group.length)await msg.edit(body)
 }catch(e){
   if(!group.length)await msg.delete().catch(()=>{})
   throw e
 }
 entry.message=msg.id;rules.push(entry);save()
 return 'Aktif • '+emoji+' → '+role.name+' di <#'+c.id+'>'
}
// A fresh message and the caller's own normal reaction are the only authority here.
export async function checkOwnRole(i,s,save){
 const roleId=i.values[0]
 const rule=s.rules?.find(x=>x.channel===i.channelId&&x.message===i.message.id&&x.role===roleId)
 if(!rule)return 'Panel kedaluwarsa. Buka panel terbaru.'
 const g=i.guild,id=i.user.id
 const msg=await i.channel.messages.fetch({message:rule.message,force:true})
 if(msg.author.id!==g.members.me.id)return 'Panel ini bukan milik Kolega.'
 const reaction=matchReaction(msg,emojiKey(rule.emoji))
 const users=await reaction?.users.fetch({type:0,limit:1,after:String(BigInt(id)-1n)})
 const add=!!users?.has(id)
 const result=await applyRole(g,rule,id,add,save)
 const prefix='<@&'+roleId+'> · '
 if(result==='failed')return prefix+rule.last
 if(result==='added')return prefix+'Reaksi aktif. Role diberikan dan terverifikasi.'
 if(result==='removed')return prefix+'Reaksi dilepas. Role dicabut dan terverifikasi.'
 if(result==='present')return prefix+'Reaksi aktif. Role sudah ada di profil.'
 return prefix+'Tidak ada reaksi biasa yang aktif. Role manual tetap dipertahankan.'
}

export async function react(g,s,d,add,save){
 const key=d.emoji.id||emojiKey(d.emoji.name)
 const rule=s.rules?.find(x=>x.message===d.message_id&&x.channel===d.channel_id&&emojiKey(x.emoji)===key)
 if(!rule||d.user_id===g.members.me?.id||d.burst||d.type===1)return
 return applyRole(g,rule,d.user_id,add,save)
}
async function applyRole(g,rule,id,add,save){
 const role=g.roles.cache.get(rule.role)
 rule.granted??=[]
 if(!add&&!rule.granted.includes(id))return
 function report(message,result){
   rule.last=message+' · <t:'+Math.floor(Date.now()/1000)+':R>'
   if(result==='failed')console.warn('Role reaksi',g.id,rule.message,rule.role,message)
   save()
   return result
 }
 const issue=problem(g,role)
 if(issue)return report(issue,'failed')
 const fetchMember=()=>g.members.fetch({user:id,force:true})
 try{
   const m=await fetchMember()
   if(m.user.bot)return
   if(m.roles.cache.has(role.id)===add){
     if(!add)rule.granted=rule.granted.filter(x=>x!==id)
     return report(add?'Role sudah ada':'Role sudah dilepas',add?'present':'absent')
   }
   if(add)await m.roles.add(role.id,'Kolega • reaksi ditambahkan')
   else await m.roles.remove(role.id,'Kolega • reaksi dilepas')
   // discord.js returns a locally patched clone. Confirm the actual member on Discord.
   let verified=(await fetchMember()).roles.cache.has(role.id)===add
   if(!verified){
     await wait(750)
     verified=(await fetchMember()).roles.cache.has(role.id)===add
   }
   if(!verified)return report((add?'Pemberian':'Pencabutan')+' belum terkonfirmasi. Coba sinkronkan lagi.','failed')
   if(add&&!rule.granted.includes(id))rule.granted.push(id)
   if(!add)rule.granted=rule.granted.filter(x=>x!==id)
   return report(add?'Pemberian terverifikasi':'Pencabutan terverifikasi',add?'added':'removed')
 }catch(e){
   if(e.code===10007){
     rule.granted=rule.granted.filter(x=>x!==id)
     return report('Anggota sudah keluar.','absent')
   }
   const reason=e.code===50013?'Periksa Manage Roles dan posisi role Kolega di atas role pilihan.':
     e.code===50001?'Periksa akses Kolega ke server.':'Cek log bot di VPS dan ulangi sinkronisasi.'
   return report('Discord '+(Number(e.code)||'gagal')+' · '+reason,'failed')
 }
}
