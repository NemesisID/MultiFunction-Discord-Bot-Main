const blocked=['Administrator','ManageGuild','ManageRoles','ManageChannels','ManageMessages','ManageWebhooks','ManageThreads','ManageEvents','ManageGuildExpressions','BanMembers','KickMembers','ModerateMembers','MuteMembers','DeafenMembers','MoveMembers','MentionEveryone','ViewAuditLog','ManageNicknames']
export function allowed(g,r,m){
 if(m&&(!m.permissions.has('ManageGuild')||!m.permissions.has('ManageRoles')))return false
 if(!r||r.id===g.id||r.managed||!r.editable||blocked.some(p=>r.permissions.has(p)))return false
 return !m||m.id===g.ownerId||m.roles.highest.comparePositionTo(r)>0
}
export function emojiKey(s){
 return s.match(/^<a?:\w+:(\d{16,20})>$/)?.[1]??s.replace(/\uFE0F/g,'')
}
function content(list){
 return {embeds:[{title:'Pilih role kamu',color:0x13ae89,description:'Klik emoji untuk mendapatkan role. Lepas reaksi untuk mengembalikannya.\n\n'+list.map(x=>x.emoji+'  <@&'+x.role+'>').join('\n')}]}
}
export function roleView(g,m,s){
 const roles=[...g.roles.cache.values()].filter(r=>allowed(g,r,m)).map(r=>({id:r.id,name:r.name}))
 const rules=(s.rules||[]).filter(x=>g.channels.cache.get(x.channel)?.permissionsFor(m)?.has('ViewChannel')).map(({role,emoji,channel,message})=>({role,emoji,channel,message,name:g.roles.cache.get(role)?.name||'Role terhapus'}))
 return {roles,rules}
}
export async function configure(i,action,s,save){
 const {guild:g,member:m,options:o}=i
 if(!m.permissions.has('ManageGuild')||!m.permissions.has('ManageRoles'))return 'Perlu izin Kelola Server dan Kelola Role.'
 const rules=s.rules??=[]
 if(action==='daftar'){
   const lines=roleView(g,m,s).rules.map(x=>x.emoji+' <@&'+x.role+'> di <#'+x.channel+'>')
   return lines.join('\n').slice(0,1900)||'Belum ada aturan.'
 }
 const c=o.getChannel('channel'),emoji=o.getString('emoji').trim(),key=emojiKey(emoji)
 if(!c||c.type!==0||!c.permissionsFor(m)?.has(['ViewChannel','SendMessages']))return 'Pilih channel teks yang bisa Anda gunakan.'
 const group=rules.filter(x=>x.channel===c.id)
 const rule=group.find(x=>emojiKey(x.emoji)===key)
 if(action==='hapus'){
   if(!rule)return 'Aturan tidak ditemukan.'
   const role=g.roles.cache.get(rule.role)
   if(role&&m.id!==g.ownerId&&m.roles.highest.comparePositionTo(role)<=0)return 'Role berada di atas posisi Anda.'
   const remaining=group.filter(x=>x!==rule)
   try{
     const msg=await c.messages.fetch(rule.message)
     if(remaining.length){
       await msg.edit(content(remaining))
       const reaction=msg.reactions?.cache.find(r=>(r.emoji.id||emojiKey(r.emoji.name))===key)
       await reaction?.users.remove(g.members.me.id).catch(()=>{})
     }else await msg.delete()
   }catch(e){if(e.code!==10008)throw e}
   s.rules=rules.filter(x=>x!==rule);save()
   return 'Aturan dihapus. Role yang sudah diterima tetap dimiliki.'
 }
 const role=o.getRole('role')
 if(!allowed(g,role,m))return 'Pilih role biasa di bawah Kolega dan pengelola, tanpa izin moderasi.'
 if(rule||rules.some(x=>x.role===role.id))return 'Emoji di channel ini atau role tersebut sudah dipakai.'
 if(group.length>=20)return 'Batas 20 emoji per panel.'
 if(/^\d{16,20}$/.test(key)){
   if(!g.emojis.cache.has(key)||!emoji.startsWith('<'))return 'Gunakan emoji milik server ini.'
 }else if(!/\p{Emoji}/u.test(emoji)||[...new Intl.Segmenter().segment(emoji)].length!==1)return 'Masukkan satu emoji, misalnya 🎮.'
 if(!c.permissionsFor(g.members.me)?.has(['ViewChannel','SendMessages','EmbedLinks','ReadMessageHistory','AddReactions']))return 'Cek izin bot di channel termasuk Add Reactions dan Read Message History.'
 const entry={channel:c.id,role:role.id,emoji,granted:[]}
 const body=content([...group,entry])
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
export async function react(g,s,d,add,save){
 const key=d.emoji.id||emojiKey(d.emoji.name)
 const rule=s.rules?.find(x=>x.message===d.message_id&&x.channel===d.channel_id&&emojiKey(x.emoji)===key)
 if(!rule||d.user_id===g.members.me?.id||d.burst||d.type===1)return
 const role=g.roles.cache.get(rule.role)
 if(!allowed(g,role)||(!add&&!rule.granted.includes(d.user_id)))return
 const m=await g.members.fetch({user:d.user_id,force:true})
 if(m.user.bot)return
 if(add){
   if(m.roles.cache.has(role.id))return
   await m.roles.add(role.id,'Kolega • reaksi ditambahkan')
   if(!rule.granted.includes(d.user_id))rule.granted.push(d.user_id)
 }else{
   if(m.roles.cache.has(role.id))await m.roles.remove(role.id,'Kolega • reaksi dilepas')
   rule.granted=rule.granted.filter(id=>id!==d.user_id)
 }
 save()
}
