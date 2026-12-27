import test from 'node:test'
import assert from 'node:assert/strict'
import {normalize,fresh,successor,nextTrack,commands,offers} from './core.mjs'
const deal={shop:{name:'Steam'},price:{currency:'IDR',amount:49999},cut:50,url:'https://store.steampowered.com/app/1'}
const game={id:'a',title:'Example',deal}
test('harga toko tidak dikonversi',()=>{
 assert.equal(normalize(game,'ID').amount,49999)
 assert.equal(normalize(game,'US'),null)
 assert.equal(normalize({...game,deal:{...deal,expiry:'2020-01-01'}},'ID'),null)
})
test('diskon, duplikasi dan perubahan harga',()=>{
 const item=normalize(game,'ID')
 assert.equal(fresh([item],{min:55}).length,0)
 assert.equal(fresh([item,item],{min:50}).length,1)
 assert.equal(fresh([item],{seen:[item.key]}).length,0)
 assert.equal(fresh([item],{seen:[]}).length,1)
})
test('pemilik keluar dan bot ditinggal',()=>{
 const members=[{id:'x',user:{bot:true}},{id:'b',user:{}},{id:'a',user:{}}]
 assert.equal(successor(members,'a'),'a')
 assert.equal(successor(members,'z'),'b')
 assert.equal(successor(members.slice(0,1),'a'),undefined)
})
test('loop dan skip',()=>{
 const s={queue:['b'],current:'a',loop:'semua'}
 assert.equal(nextTrack(s),'b')
 assert.deepEqual(s.queue,['a'])
 s.loop='satu'
 assert.equal(nextTrack(s,true),'a')
 assert.equal(nextTrack(s,true),undefined)
})
test('command unik dan urutan argumen',()=>{
 assert.equal(new Set(commands.map(c=>c.name)).size,commands.length)
 function check(list){let optional=false; for(const o of list){if(o.required)assert.ok(!optional);else optional=true;check(o.options||[])}}
 check(commands)
})
test('pencarian mengambil harga per negara dan toko',async()=>{
 const calls=[]
 const get=async(path,params,body)=>{
 calls.push([path,params,body])
 if(path.includes('search'))return [{id:'a',title:'Example'}]
 if(path.includes('shops'))return [{id:61,title:'Steam'}]
 return [{id:'a',deals:[deal]}]
 }
 const result=await offers({region:'ID',store:'steam',title:'Example'},get)
 assert.equal(result[0].title,'Example')
 assert.ok(calls.some(([,p,b])=>p.country==='ID'&&String(p.shops)==='61'&&b[0]==='a'))
})
