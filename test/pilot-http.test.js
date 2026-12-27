'use strict';
// End-to-end HTTP + real isolated PostgreSQL. Never point at a live database.
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const net=require('node:net');
const {randomUUID}=require('node:crypto');
const core=require('../public/assets/eyewear-core');
const database=process.env.BV_PILOT_TEST_DATABASE;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const blank=keys=>Object.fromEntries(keys.map(k=>[k,null]));
test('Authenticated HTTP pilot: registration to delivery, adjustment, CRM and store isolation',
 {skip:!database,timeout:90000},async()=>{
  const u=new URL(database);
  assert.ok(['127.0.0.1','localhost'].includes(u.hostname)&&u.pathname==='/postgres');
  const {Pool}=require('pg');
  const pg=new Pool({connectionString:database,max:1});
  let child;
  try{
    // pg_virtualenv supplies a freshly created instance: refuse an existing application schema.
    assert.equal((await pg.query("SELECT to_regclass('public.customers') AS t")).rows[0].t,null);
    const probe=net.createServer(); await new Promise(r=>probe.listen(0,'127.0.0.1',r));
    const port=probe.address().port;await new Promise(r=>probe.close(r));
    const hp='synthetic-hq-'+randomUUID(),sp='synthetic-store-'+randomUUID();
    child=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:String(port),AUTH_ON:'true',DEMO_SEED:'off',DATABASE_URL:database,PGSSL:'off',HQ_PASS:hp,STORE_PASS:sp},stdio:['ignore','ignore','pipe']});
    let logs='';child.stderr.on('data',x=>{logs=(logs+x).slice(-3000)});
    const base='http://127.0.0.1:'+port;
    let up=false;
    for(let i=0;i<100;i++){try{const r=await fetch(base+'/api/me');if(r.ok){up=true;break}}catch{}await delay(200)}
    assert.ok(up,'server failed to start: '+logs);
    const req=async(method,path,cookie,body,expect=200)=>{
      const r=await fetch(base+path,{method,headers:{...(cookie?{cookie}:{}),...(body?{'content-type':'application/json','x-bv-visit':'1'}:{})},...(body?{body:JSON.stringify(body)}:{})});
      const d=await r.json();assert.equal(r.status,expect,method+' '+path+': '+JSON.stringify(d));return {d,r};
    };
    const login=async(username,pass)=>(await req('POST','/api/login',null,{username,pass})).r.headers.get('set-cookie').split(';')[0];
    const store=await login('seongsu',sp),other=await login('hongdae',sp),hq=await login('hq',hp);
    assert.equal((await req('GET','/api/customers',store)).d.customers.length,0);
    const cid=(await req('POST','/api/customers',store,{name:'Synthetic pilot customer'},201)).d.id;
    const visit='/api/optical-visits/'+cid,pairPath=visit+'/eyewear';
    await req('GET',visit,null,undefined,401); await req('GET',visit,other,undefined,403);
    await req('GET',visit,store,undefined,409);
    const consent=(await req('POST','/api/consent',store,{customer_id:cid,required:true,marketing:false},201)).d.consent.id;
    for(const api of ['aftercare/mine','quotes/mine','measurements/mine']){
      await req('GET','/api/'+api+'?customer_id='+cid,null,undefined,401);
      await req('GET','/api/'+api+'?customer_id='+cid,other,undefined,403);
      await req('GET','/api/'+api+'?customer_id='+cid,store);
    }
    for(const api of ['as/mine','outbox/subscribe','measure/sessions/adhoc/result']){
      await req('POST','/api/'+api,null,{customer_id:cid,symptom:'synthetic',pd:63},401);
      await req('POST','/api/'+api,other,{customer_id:cid,symptom:'synthetic',pd:63},403);
    }
    const sess=(await req('POST','/api/measure/sessions',store,{customer_id:cid,device:'ipad'},201)).d.session.id;
    await req('POST','/api/measure/sessions/'+sess+'/result',store,{pd:64,face_width:140,ear_depth:110,method:'manual',confidence:1},201);
    const rx={R:{S:-1,C:0,A:null},L:{S:-1,C:0,A:null}};
    const envelope=record=>({requestId:randomUUID(),consentId:consent,reviewed:true,record});
    const examCode=envelope({depth:null,objective:rx,source:'manual',subjective:rx,final:rx,ADD:0});
    const exam=(await req('POST',visit,store,examCode,201)).d.receipt;
    assert.ok(exam.exam_id);
    assert.deepEqual((await req('POST',visit,store,examCode,201)).d.receipt,exam);
    const order=(await req('POST','/api/workorders',store,{customer_id:cid,sku:'CL-M',lens:'단초점'},201)).d.workorder;
    const fit=(await req('POST','/api/fit/result',store,{customer_id:cid,workorder_id:order.id,frame:order.frame,actual:{gap:140,vd:12},target:{gap:140,vd:12}},201)).d.id;
    const post=async(record)=>(await req('POST',pairPath,store,envelope(record),201)).d;
    // Independent point-of-sale pilot path: no fake internal sale.
    const pair=(await post({kind:'pair',visit:exam.id,order:order.id,fitting:fit,sale:null,care:null,front:'M',temple:'M',pdR:32,pdL:32,hR:20,hL:20})).saved;
    const snapshot=v=>({...blank(core.measureFields),...v});
    const frame=v=>({...blank(core.frameFields),...v});
    await post({kind:'external',method:'manual',label:'previous synthetic spectacles',values:snapshot({vdR:14,vdL:14}),frame:frame({A:52,B:40,DBL:18,ED:57})});
    await post({kind:'frame',method:'manual',pair,frame:frame({A:53,B:40,DBL:18,ED:58,frontWidth:140})});
    await post({kind:'adjustment',method:'manual',pair,issue:'흘러내림',action:'코받침 조정',result:'해소',before:snapshot({vdR:14,vdL:14}),after:snapshot({vdR:12,vdL:12})});
    const d=await post({kind:'check',pair,stage:'extra',issue:'편함',action:'조정 없음',result:'해당 없음'});
    assert.equal(d.pairs.length,1); assert.equal(d.observations.length,3);
    const crm=(await req('GET','/api/customer/timeline?id='+cid,store)).d;
    for(const kind of ['측정','검안','가공 지시서','피팅'])assert.ok(crm.events.some(e=>e.kind===kind),kind);
    await req('GET','/api/customer/timeline?id='+cid,other,undefined,403);
    await req('GET','/api/optical-visits/quality',store,undefined,403);
    assert.deepEqual((await req('GET','/api/optical-visits/quality',hq)).d.items,[]);
    assert.equal((await pg.query('SELECT count(*)::int n FROM bv_eyewear_observations')).rows[0].n,3);
    await req('POST','/api/consent',store,{customer_id:cid,required:false},201);
    await req('GET',pairPath,store,undefined,409);
    await req('POST',visit,store,examCode,409);
  }finally{
    if(child){child.kill();await new Promise(r=>{if(child.exitCode!==null||child.signalCode!==null)r();else child.once('exit',r)})}
    await pg.end();
  }
});
