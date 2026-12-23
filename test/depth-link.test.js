const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {relay,validPacket}=require('../depth-relay');
const bf=['BF1-1400-1400-300-300-29'];
const pd=['BV1-640-400-000-62','BV1-643-396-009-53','BV1-638-402-007-83'];
const js=fs.readFileSync(require.resolve('../public/depth-link.js'),'utf8');
function fixture(){
 let now=10,consent=true;
 const service=relay({now:()=>now,access:async(owner,customer)=>consent&&owner==='deskA'&&customer===4});
 const request=async(action,body,owner='deskA',status=200)=>{
  const [code,result]=await service.handle(action,body,owner);
  assert.equal(code,status,action+' '+code);return result;
 };
 async function open(kind='shape'){
  const {id,pin}=await request('open',{customer:4,kind});
  const read={id,customer:4};
  const pair=await request('pair',{pin,kind},null);
  return {id,pin,read,pair,approve:{...read,match:pair.match}};
 }
 return {service,request,open,advance:t=>now+=t,revoke:()=>consent=false};
}
test('One approved phone, one owner, one read; no client or raw face data fields',async()=>{
 const {request,open}=fixture();
 const {pin,read,pair,approve}=await open();
 assert.equal(pin.length,12);
 assert.deepEqual(Object.keys(pair).sort(),['match','ok','ticket']);
 await request('pair',{pin,kind:'shape'},null,410);
 await request('poll',read,'deskB',410);
 await request('poll',{...read,customer:8},'deskA',410);
 await request('push',{ticket:pair.ticket,codes:bf},null,409);
 await request('approve',{...approve,match:'wrong'},'deskA',400);
 await request('approve',approve);
 for(const bad of [{codes:pd},{codes:[bf[0]+'x']},{codes:bf,photo:'test'},{codes:bf,customer:4}])
   await request('push',{ticket:pair.ticket,...bad},null,400);
 await request('push',{ticket:pair.ticket,codes:bf},null);
 await request('push',{ticket:pair.ticket,codes:bf},null,410);
 assert.deepEqual((await request('poll',read)).codes,bf);
 await request('poll',read,'deskA',410);
});
test('Revoke, logout, cancel, expiry and replay fail closed',async()=>{
 for(const scenario of ['cancel','revoke','timeout','drop','buffer']){
   const {request,open,advance,revoke,service}=fixture();
   const {read,pair,approve}=await open('pd');
   await request('approve',approve);
   if(scenario==='cancel')await request('cancel',read);
   if(scenario==='drop')service.drop('deskA');
   if(scenario==='revoke')revoke();
   if(scenario==='timeout')advance(300001);
   await request('push',{ticket:pair.ticket,codes:pd},null,scenario==='buffer'?200:410);
   if(scenario==='buffer')advance(30001);
   await request('poll',read,'deskA',scenario==='revoke'?403:410);
 }
 assert.equal(validPacket(pd.slice(0,2),'pd'),false);
 assert.equal(validPacket([pd[0],pd[1],'BV1-638-403-007-83'],'pd'),false);
});
test('Simultaneous poll delivers at most once',async()=>{
 const {request,open,service}=fixture();
 const {read,pair,approve}=await open('pd');
 await request('approve',approve);
 await request('push',{ticket:pair.ticket,codes:pd},null);
 const responses=await Promise.all([1,2].map(()=>service.handle('poll',read,'deskA')));
 assert.deepEqual(responses.map(r=>r[0]).sort(),[200,410]);
});
function screen(kind,packet,send){
 const html=fs.readFileSync(require.resolve('../public/'+(kind==='shape'?'try-on':'td-lab')+'.html'),'utf8');
 const el=()=>({value:'',textContent:'',children:[],append(e){this.children.push(e)},replaceChildren(){this.children=[]},classList:{toggle(){}},setAttribute(){},addEventListener(){}});
 const ui=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],el()]));
 const window={addEventListener(){},BVNativeResult:packet};
 const timers=[];
 const sandbox={document:{querySelectorAll:()=>[],getElementById:id=>ui[id],createElement:()=>{const e=el();Object.defineProperty(e,'id',{set:id=>ui[id]=e});return e}},window,
  location:{protocol:send?'https:':'file:',search:'?customer=4'},URLSearchParams,
  fetch:send,setTimeout(fn,delay){if(delay<3000)timers.push(fn);return fn},clearTimeout(t){const i=timers.indexOf(t);if(i>=0)timers.splice(i,1)}};
 vm.runInNewContext(html.match(/<script>([\s\S]+?)<\/script>/)[1],sandbox);
 vm.runInNewContext(js,sandbox);return {ui,window,timers};
}
test('Bundled local OS opens both result types without network, rejects wrong mode and incomplete PD',()=>{
 const shape=screen('shape',{kind:'shape',codes:bf});
 assert.equal(shape.window.BVNativeResult,undefined);
 assert.match(shape.ui.profile.textContent,/140.0/);
 assert.match(screen('pd',{kind:'pd',codes:pd}).ui.range.textContent,/0.5/);
 assert.equal(screen('shape',{kind:'pd',codes:pd}).ui.code.value,'');
 assert.equal(screen('pd',{kind:'pd',codes:pd.slice(1)}).ui.codes.value,'');
});
test('Browser automatically consumes the complete phone packet after matching number confirmation',async()=>{
 for(const kind of ['shape','pd']){
  const {service,request}=fixture();
  const {ui,timers}=screen(kind,null,async(path,options)=>{
    const [status,data]=await service.handle(path.split('/').pop(),JSON.parse(options.body),'deskA');
    return {ok:status===200,json:async()=>data};
  });
  await ui.depthStart.onclick();
  const pin=ui.depthMessage.textContent.replace(/\D/g,'').slice(0,12);
  const {match,ticket}=await request('pair',{pin,kind},null);
  await timers.shift()();
  assert.ok(ui.depthMessage.textContent.includes(match));
  ui.depthApprove.onclick();await new Promise(r=>setImmediate(r));
  await request('push',{ticket,codes:kind==='shape'?bf:pd},null);
  await timers.shift()();
  assert.match(ui.depthMessage.textContent,/결과를 받았습니다/);
  if(kind==='shape')assert.equal(ui.code.value,bf[0]);else assert.equal(ui.codes.value,pd.join('\n'));
 }
});
test('HTTP integration: sender has no store cookie, receiver requires TLS and login, customer consent and logout work',async t=>{
 const {spawn}=require('node:child_process'),{once}=require('node:events'),{randomUUID}=require('node:crypto');
 const net=require('node:net'),path=require('node:path');
 const socket=net.createServer();
 socket.listen(0,'127.0.0.1');await once(socket,'listening');
 const port=socket.address().port;
 await new Promise(done=>socket.close(done));
 const pass=randomUUID();
 const child=spawn(process.execPath,['server.js'],{cwd:path.resolve(__dirname,'..'),env:{...process.env,BV_LISTEN_HOST:'127.0.0.1',DATABASE_URL:'',DEMO_SEED:'on',AUTH_ON:'true',PORT:String(port),BV_DEPTH_RELAY:'1',STORE_PASS:pass,HQ_PASS:pass}});
 t.after(()=>child.kill());await once(child.stdout,'data');
 let cookie='';
 async function post(route,data,status=200,phone=false,tls=true){
  const res=await fetch('http://127.0.0.1:'+port+'/api/'+route,{method:'POST',body:JSON.stringify(data),headers:{'Content-Type':'application/json','x-forwarded-proto':tls?'https':'http',cookie:phone?'':cookie}});
  if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];
  const reply=await res.json();
  assert.equal(res.status,status,route+' '+(reply.error||''));
  if(route.startsWith('depth/'))assert.equal(res.headers.get('cache-control'),'no-store');
  return reply;
 }
 const request={kind:'shape',customer:1};
 await post('depth/open',request,401);
 await post('login',{username:'seongsu',pass});
 await post('depth/open',request,403,false,false);
 await post('depth/open',request,403);
 await post('consent',{customer_id:1,required:true},201);
 const {id,pin}=await post('depth/open',request);
 const {ticket,match}=await post('depth/pair',{pin,kind:'shape'},200,true);
 await post('depth/push',{ticket,codes:bf},409,true);
 await post('depth/approve',{id,customer:1,match});
 await post('depth/push',{ticket,codes:bf},200,true);
 await post('depth/poll',{id,customer:1},401,true);
 assert.deepEqual((await post('depth/poll',{id,customer:1})).codes,bf);
 await post('depth/poll',{id,customer:1},410);
 const next=await post('depth/open',request);
 await post('logout',{});
 await post('depth/pair',{pin:next.pin,kind:'shape'},410,true);
});
