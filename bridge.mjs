import WebSocket from 'ws'
function settings(){
 const url=new URL(process.env.PUBLIC_URL)
 const key=process.env.BRIDGE_SECRET||''
 if(url.protocol!=='https:'||!/^[a-f0-9]{64}$/i.test(key))throw Error('Gunakan PUBLIC_URL HTTPS dan BRIDGE_SECRET hex 64 karakter')
 return {url,key}
}
export function connectBot(server){
 const {url,key}=settings()
 const api='http://127.0.0.1:'+server.address().port+'/api'
 function connect(){
   const socket=new WebSocket('wss://'+url.host+'/bridge',{headers:{Authorization:'Bearer '+key},handshakeTimeout:12000,maxPayload:16384})
   let last=Date.now()
   const timer=setInterval(()=>{if(Date.now()-last>75000)socket.terminate()},20000)
   socket.on('open',()=>console.log('Terhubung ke dashboard VPS'))
   socket.on('ping',()=>{last=Date.now()})
   socket.on('close',()=>{clearInterval(timer);setTimeout(connect,10000)})
   socket.on('error',e=>console.warn('Koneksi VPS',e.code||'cek domain dan kunci'))
   socket.on('message',async raw=>{
     try{
       const {id,auth,body}=JSON.parse(raw)
       const res=await fetch(api,{method:'POST',headers:{Origin:url.origin,Authorization:auth,'Content-Type':'application/json'},body,signal:AbortSignal.timeout(45000)})
       const data=await res.json()
       if(socket.readyState===1)socket.send(JSON.stringify({id,status:res.status,data}))
     }catch{console.warn('Permintaan dashboard gagal')}
   })
 }
 connect()
}
