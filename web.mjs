import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'
import {commands} from './core.mjs'
const tickets=new Map()
const token=()=>randomBytes(32).toString('hex')
function prune(){
 for(const [k,v] of tickets)if(v.until<=Date.now())tickets.delete(k)
}
export function link(i){
 if(!i.memberPermissions.has('ManageGuild'))return 'Butuh izin Kelola Server.'
 if(!process.env.PUBLIC_URL||!process.env.BRIDGE_SECRET)return 'Isi PUBLIC_URL dan BRIDGE_SECRET untuk menghubungkan VPS.'
 prune()
 const key=token()
 tickets.set(key,{guild:i.guildId,user:i.user.id,once:true,until:Date.now()+90000})
 return 'Tautan pribadi sekali pakai, berlaku 90 detik. Jangan dibagikan.\n[Kelola '+ 'Kolega]('+new URL(process.env.PUBLIC_URL).origin+'/#'+key+')'
}
export function parse(guild,member,{command,action,values={}}){
 const schema=commands.find(c=>c.name===command)
 if(!schema||['bantuan','dashboard','search'].includes(command))throw Error('Perintah tidak valid')
 const sub=schema.options.some(o=>o.type===1)
 const options=sub?schema.options.find(o=>o.name===action)?.options:schema.options
 if(!options)throw Error('Aksi tidak valid')
 const valid=new Map()
 for(const o of options){
   let v=values[o.name]
   if(v==null||v===''){if(o.required)throw Error('Isi '+o.name);continue}
   if(o.type===4){
     v=Number(v)
     if(!Number.isInteger(v)||v<o.min_value||v>o.max_value)throw Error('Periksa '+o.name)
   }else if(typeof v!=='string'||!v.trim()||v.length>(o.max_length||100)||o.choices&&!o.choices.some(c=>c.value===v))throw Error('Nilai tidak valid')
   if(o.type===7){
     v=guild.channels.cache.get(v)
     if(!o.channel_types.includes(v?.type)||!v.permissionsFor(member).has('ViewChannel'))throw Error('Channel tidak tersedia')
   }
   if(o.type===6){
     if(!/^\d{16,20}$/.test(v))throw Error('ID anggota tidak valid')
     v={id:v}
   }
   valid.set(o.name,v)
 }
 // The dashboard's "Pustaka server" form sends judul. Keep those queries private.
 if(command==='play'&&valid.has('judul')){
   if(valid.has('koleksi'))throw Error('Pilih satu judul koleksi.')
   valid.set('koleksi',valid.get('judul'))
   valid.delete('judul')
 }
 const get=name=>valid.get(name)
 return {guild,guildId:guild.id,user:member.user,member,commandName:command,isModalSubmit:()=>false,
 channel:member.voice.channel,options:{getRole:name=>guild.roles.cache.get(get(name)),getString:get,getInteger:get,getUser:get,getChannel:get,getSubcommand:()=>action,getAttachment:()=>null}}
}
export function dashboard({client,read,run}){
 const origin=new URL(process.env.PUBLIC_URL)
 if(origin.protocol!=='https:')throw Error('PUBLIC_URL harus HTTPS')
 return createServer(async(req,res)=>{
   res.setHeader('Cache-Control','no-store')
   res.setHeader('X-Content-Type-Options','nosniff')
   res.setHeader('Referrer-Policy','no-referrer')
   res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'")
   const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
   if(req.method!=='POST'||req.url!=='/api'||req.headers.origin!==origin.origin||req.headers['content-type']!=='application/json')return send(403,{error:'Akses ditolak'})
   try{
     prune()
     const key=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
     const session=tickets.get(key)
     if(!session)return send(401,{error:'Buka /dashboard dari Discord untuk masuk.'})
     if(session?.once)tickets.delete(key)
     let body=''
     req.setEncoding('utf8')
     for await(const chunk of req){body+=chunk;if(body.length>4096)return send(413,{error:'Data terlalu panjang'})}

     const data=JSON.parse(body)
     if(data.logout){tickets.delete(key);return send(200,{})}
     const guild=client.guilds.cache.get(session.guild)
     const member=await guild?.members.fetch({user:session.user,force:true})
     if(!member?.permissions.has('ManageGuild')){tickets.delete(key);return send(401,{error:'Izin Kelola Server diperlukan.'})}
     let access,result
     if(session.once){
       access=token()
       tickets.set(access,{...session,once:false,until:Date.now()+1800000})
     }else if(data.command){
       result=await run(parse(guild,member,data),data)
     }
     send(200,{access,result,...await read(guild,member,data)})
   }catch(e){
     console.error('Dashboard',e.name,e.code||'')
     send(400,{error:/^(Isi |Periksa |Admin perlu|Toko tidak|IsThereAnyDeal|ID anggota)/.test(e.message)?e.message:'Gagal memproses. Cek input, izin dan log bot di VPS.'})
   }
 })
}
