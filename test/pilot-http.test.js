'use strict';
// End-to-end HTTP + real isolated PostgreSQL. Never point at a live database.
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const net=require('node:net');
const {randomUUID}=require('node:crypto');
const core=require('../public/assets/eyewear-core');
const journey=require('../public/assets/customer-journey');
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
      const r=await fetch(base+path,{method,headers:{...(cookie?{cookie}:{}),...(body?{'content-type':'application/json','x-bv-visit':'1','x-bv-master':'1','x-bv-pos':'1','x-bv-identity':'1'}:{})},...(body?{body:JSON.stringify(body)}:{})});
      const d=await r.json();assert.equal(r.status,expect,method+' '+path+': '+JSON.stringify(d));return {d,r};
    };
    assert.deepEqual((await req('GET','/api/mobile/pilot-status',null,undefined,404)).d,{ok:false});
    const login=async(username,pass)=>(await req('POST','/api/login',null,{username,pass})).r.headers.get('set-cookie').split(';')[0];
    const store=await login('seongsu',sp),other=await login('hongdae',sp),hq=await login('hq',hp);
    assert.equal((await req('GET','/api/customers',store)).d.customers.length,0);
    const cid=(await req('POST','/api/customers',store,{name:'Synthetic pilot customer'},201)).d.id;
    const visit='/api/optical-visits/'+cid,pairPath=visit+'/eyewear';
    await req('GET',visit,null,undefined,401); await req('GET',visit,other,undefined,403);
    await req('GET',visit,store,undefined,409);
    await req('POST','/api/measure/sessions/adhoc/result',store,{customer_id:cid,pd:64,confidence:1},409);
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
    assert.deepEqual(journey.derive((await req('GET',pairPath,store)).d).stages.slice(0,3).map(x=>x.state),['done','done','done']);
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
    const fm='/api/frame-master', client=fm+'/customer/'+cid;
    const shared={expected:0,enabled:true,family:'FAMILY-1',size:'M',source:'manual',reference:'synthetic validation',material:'아세테이트'};
    const front={...shared,code:'FRONT-1',label:'Sample front',A:53,B:41,DBL:18,ED:60,frontWidth:142,hingeGap:134,faceForm:4,pad:'조절형'};
    const temple={...shared,code:'TEMPLE-1',label:'Sample temple',size:'L',length:150,shape:'곧음'};
    await req('POST',fm+'/front',store,front,403);
    await req('POST',fm+'/front',hq,front,201);
    await req('POST',fm+'/temple',hq,temple,201);
    const comb={code:'BV-SAMPLE',expected:0,label:'Sample M/L',enabled:true,brand:'Synthetic',model:'Sample',line:'대중',front:{code:front.code,rev:1},temple:{code:temple.code,rev:1}};
    await req('POST',fm+'/combination',hq,comb,201);
    await req('POST',fm+'/combination',hq,comb,409);
    assert.equal((await req('GET',fm,store)).d.combinations.length,1);
    await req('GET',client,other,undefined,403);
    assert.equal((await req('GET',client,store)).d.measurement.face_width,140);
    const woReq={requestId:randomUUID(),consentId:consent,visit:exam.id,product:{code:comb.code,rev:1},lens:'Synthetic lens',pdR:31,pdL:33,hR:20,hL:21,reviewed:true};
    const wo=(await req('POST',client+'/workorder',store,woReq,201)).d.workorder;
    assert.equal(wo.calc.R.pd,31);assert.equal(wo.calc.L.pd,33);assert.equal(wo.calc.R.ed,60);assert.equal(wo.calc.R.mbs,null);
    assert.equal(wo.calc.faceReference.width,140);
    assert.equal((await req('POST',client+'/workorder',store,woReq,201)).d.workorder.id,wo.id);
    await req('POST',fm+'/front',hq,{...front,expected:1,A:54,ED:61},201);
    await req('POST',fm+'/combination',hq,{...comb,expected:1,front:{code:front.code,rev:2}},201);
    await req('POST',client+'/workorder',store,{...woReq,requestId:randomUUID()},409);
    const historical=(await req('GET',client,store)).d.orders.find(o=>o.id===wo.id);
    assert.equal(historical.calc.spec.a,53);assert.equal(historical.calc.master.rev,1);
    const prefill=(await req('GET','/api/fit/prefill?customer_id='+cid+'&order='+wo.id,store)).d;
    assert.equal(prefill.values.frontA,124);assert.equal(prefill.values.templeLen,150);
    const rough=journey.derive((await req('GET',pairPath,store)).d,wo.id);
    assert.equal(rough.visit.id,exam.id);assert.equal(rough.stages[4].state,'pending');assert.equal(rough.stages[5].state,'pending');
    const fit2=(await req('POST','/api/fit/result',store,{customer_id:cid,workorder_id:wo.id,frame:wo.frame,actual:{gap:140,vd:12},target:{gap:140,vd:12}},201)).d.id;
    const p2={kind:'pair',visit:exam.id,order:wo.id,fitting:fit2,sale:null,care:null,front:'M',temple:'L',pdR:31,pdL:33,hR:20,hL:21};
    await req('POST',pairPath,store,envelope({...p2,temple:'M'}),409);
    await post(p2);
    const pos={consentId:consent,order:wo.id,provider:'EXTERNAL',receipt:'SALE-01',line:'1',date:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'})};
    const linked=(await req('POST',client+'/pos',store,pos,201)).d.link;
    assert.equal((await req('POST',client+'/pos',store,pos,201)).d.link.id,linked.id);
    await req('POST',client+'/pos',store,{...pos,order:order.id},409);
    const projected=journey.derive((await req('GET',pairPath,store)).d,wo.id);
    assert.equal(projected.pos.id,linked.id);assert.equal(projected.visit.id,exam.id);
    assert.equal(projected.stages[4].state,'done');assert.equal(projected.stages[5].state,'done');
    assert.equal(journey.derive((await req('GET',pairPath,store)).d,order.id).pos,null);
    const posApi='/api/pos-connector';
    const mapping={store:'성수점',provider:'EXTERNAL',externalSku:'EXT-1',localSku:'BV-SAMPLE',expected:0};
    await req('POST',posApi+'/mapping',store,mapping,403);
    await req('POST',posApi+'/mapping',hq,mapping,201);
    const csv='event_id,receipt,line,sku,date,kind,qty,amount_krw,original_event\nE1,SALE-01,1,EXT-1,'+pos.date+',SALE,2,100000,\nE2,RETURN-01,1,EXT-1,'+pos.date+',RETURN,1,50000,E1';
    const importBody={provider:'EXTERNAL',type:'sales',csv};
    assert.equal((await req('POST',posApi+'/preview',store,importBody)).d.newRows,2);
    assert.equal((await req('GET',posApi,store)).d.activity.length,0);
    assert.equal((await req('POST',posApi+'/import',store,importBody,201)).d.newRows,2);
    assert.equal((await req('POST',posApi+'/import',store,importBody,201)).d.duplicate,true);
    assert.equal((await req('GET',posApi,store)).d.links.find(x=>x.id===linked.id).state,'일부 반품');
    await req('POST',posApi+'/import',store,{...importBody,csv:csv.split('\n')[0]+'\nE3,RETURN-02,1,EXT-1,'+pos.date+',RETURN,2,50000,E1'},409);
    await req('POST',posApi+'/import',store,{provider:'EXTERNAL',type:'stock',csv:'sku,date,count\nEXT-1,'+pos.date+',4'},201);
    assert.equal((await req('GET',posApi,store)).d.stock[0].external_count,4);
    assert.equal((await req('GET',posApi,other)).d.activity.length,0);
    assert.equal((await pg.query('SELECT count(*)::int n FROM sales')).rows[0].n,0);
    const identity='/api/identity';
    const staffInvite=(await req('POST',identity+'/staff/invite',hq,{username:'pilot-operator',role:'store',permission:'operations',store:'성수점'},201)).d;
    const accountPass='generated-test-'+randomUUID();
    await req('POST',identity+'/activate',null,{username:staffInvite.username,code:staffInvite.code,password:accountPass});
    await req('POST',identity+'/activate',null,{username:staffInvite.username,code:staffInvite.code,password:accountPass},401);
    const operator=await login(staffInvite.username,accountPass);
    await req('GET',posApi,operator);
    await req('GET','/api/customers',operator,undefined,403);
    await req('GET',pairPath,operator,undefined,403);
    await req('POST',identity+'/staff/action',hq,{username:staffInvite.username,action:'disable'});
    await req('GET',posApi,operator,undefined,401);
    const customerInvite=(await req('POST',identity+'/invite-customer',store,{customerId:cid},201)).d;
    await req('POST',identity+'/invite-customer',other,{customerId:cid},403);
    await req('POST',identity+'/activate',null,{username:customerInvite.username,code:customerInvite.code,password:accountPass});
    const customerCookie=(await req('POST',identity+'/customer/login',null,{username:customerInvite.username,password:accountPass})).r.headers.get('set-cookie').split(';')[0];
    const self=(await req('GET',identity+'/customer/me',customerCookie)).d;
    assert.equal(self.pairs.length,2);
    await req('GET','/api/customers',customerCookie,undefined,401);
    const P=require('../public/assets/previsit-core'),B3=require('../public/assets/basic-exam-core'),BF=require('./fixtures/basic-exam');
    const pf={format:P.format,age:40,use:'far',glasses:false,symptoms:['near-blur'],risk:[],riskStatus:'answered'};
    const pv={requestId:randomUUID(),form:pf};
    await req('POST',identity+'/customer/previsit',store,pv,401);
    const pre=(await req('POST',identity+'/customer/previsit',customerCookie,pv,201)).d;
    assert.equal((await req('POST',identity+'/customer/previsit',customerCookie,pv,201)).d.id,pre.id);
    await req('POST',identity+'/customer/previsit',customerCookie,{...pv,form:{...pf,age:41}},409);
    await req('POST',identity+'/customer/previsit',customerCookie,{...pv,customerId:999},400);
    const latest=(await req('GET',visit,store)).d.previsit;assert.equal(latest.id,pre.id);assert.deepEqual(latest.form,pf);assert.ok(latest.fresh);
    await req('GET',visit,other,undefined,403);
    const S=require('../public/assets/self-evidence-core'),face={format:S.format,kind:'face',method:'device',pdMm:63.5,faceWidthMm:null},ev={requestId:randomUUID(),evidence:face};
    await req('POST',identity+'/customer/self-evidence',store,ev,401);
    await req('POST',identity+'/customer/self-evidence',customerCookie,{...ev,customerId:999},400);
    const eid=(await req('POST',identity+'/customer/self-evidence',customerCookie,ev,201)).d.id;
    assert.equal((await req('POST',identity+'/customer/self-evidence',customerCookie,ev,201)).d.id,eid);
    await req('POST',identity+'/customer/self-evidence',customerCookie,{...ev,evidence:{...face,pdMm:64}},409);
    assert.deepEqual((await req('GET',identity+'/customer/me',customerCookie)).d.selfEvidence[0].evidence,face);
    assert.equal((await req('GET',visit,store)).d.selfEvidence[0].id,eid);
    const run={format:'BV-CHART-1',strategy:'BV-CHART-DEMO-1',id:randomUUID(),step:'unaided-R',type:'E',calibration:{widthMm:52,heightMm:52,distanceCm:400,dpr:1,luminance:null},trials:[{n:1,level:5,direction:'right',response:'unsure',elapsedMs:100}],ended:'operator-stop'};
    const chartRecord={format:S.format,kind:'chart',run};
    const chartId=(await req('POST',identity+'/customer/self-evidence',customerCookie,{requestId:randomUUID(),evidence:chartRecord},201)).d.id;
    assert.deepEqual((await req('GET',visit,store)).d.selfEvidence[1].evidence,chartRecord);
    const v3=B3.normalize({...BF.fixture(),intakeRef:pre.id,selfRefs:[eid,chartId]});
    await req('POST',visit,store,{requestId:randomUUID(),consentId:consent,reviewed:true,record:BF.record(v3)},409);
    const reviewed=B3.normalize({...v3,near:{...v3.near,review:'not-indicated'}});
    const rv={requestId:randomUUID(),consentId:consent,reviewed:true,record:BF.record(reviewed)};
    await req('POST',visit,store,{...rv,record:BF.record({...reviewed,selfRefs:[2147483647]})},409);
    const rs=(await req('POST',visit,store,rv,201)).d;assert.deepEqual(rs.visits[0].record.basic,reviewed);assert.ok(rs.previsit.consumed);
    assert.deepEqual((await req('POST',visit,store,rv,201)).d.receipt,rs.receipt);
    await req('POST',visit,store,{...rv,requestId:randomUUID()},409);
    assert.ok((await req('GET',identity+'/customer/me',customerCookie)).d.previsit.consumed);
    const feedback={pair:self.pairs[0].id,issue:'흘러내림',requestId:randomUUID()};
    await req('POST',identity+'/customer/feedback',customerCookie,{...feedback,pair:999},403);
    const submitted=(await req('POST',identity+'/customer/feedback',customerCookie,feedback,201)).d.id;
    assert.equal((await req('GET',identity+'/feedback',other)).d.items.length,0);
    assert.equal((await req('GET',identity+'/feedback',store)).d.items[0].id,submitted);
    await req('POST',identity+'/feedback/seen',store,{id:submitted});
    assert.ok((await req('GET',identity+'/customer/me',customerCookie)).d.feedback[0].seen_at);
    await req('POST',client+'/void-pos',other,{consentId:consent,id:linked.id,reason:'test correction'},403);
    await req('POST',client+'/void-pos',store,{consentId:consent,id:linked.id,reason:'test correction'},201);
    assert.ok((await req('GET',client,store)).d.pos[0].void_at);
    assert.equal((await req('GET',fm,hq)).d.posCounts[0].detached,1);
    await req('POST','/api/consent',store,{customer_id:cid,required:false},201);
    await req('GET',pairPath,store,undefined,409);
    await req('GET',client,store,undefined,409);
    await req('GET',identity+'/customer/me',customerCookie,undefined,409);
    await req('POST',identity+'/customer/self-evidence',customerCookie,{...ev,requestId:randomUUID()},409);
    await req('POST',visit,store,examCode,409);
    // Guided-exam protocol and HQ privacy threshold: use independent synthetic customers.
    const g=require('./fixtures/guided-exam'),qualityPath='/api/optical-visits/exam-quality';
    await req('GET',qualityPath,store,undefined,403);
    const guidedIds=[];let totalAttempts=0;const E=require('../public/assets/exam-core'),Q=require('../public/assets/exam-evidence'),D=require('../public/assets/exam-device-core'),J=require('../public/assets/exam-decision'),I=require('../public/assets/instrument-core'),R=require('../public/assets/exam-route');
    for(let i=0;i<5;i++){
      const id=(await req('POST','/api/customers',store,{name:'Synthetic guided '+i},201)).d.id;
      const c=(await req('POST','/api/consent',store,{customer_id:id,required:true},201)).d.consent.id;
      const path='/api/optical-visits/'+id;
      const env=record=>({requestId:randomUUID(),consentId:c,reviewed:true,record});
      const partial=g.protocol();partial.events=partial.events.slice(0,1);
      if(i===0)Object.assign(partial,{format:E.format3,policy:Q.policy,review:[],chartRuns:[{format:'BV-CHART-1',strategy:'BV-CHART-DEMO-1',id:randomUUID(),step:'unaided-R',type:'E',calibration:{widthMm:52,heightMm:52,distanceCm:400,dpr:1,luminance:null},trials:[{n:1,level:5,direction:'right',response:'unsure',elapsedMs:100}],ended:'completed'}]});
      if(i===1){const fullInit=g.protocol(),idx=fullInit.events.findIndex(e=>e.step==='sphere-R');partial.events=fullInit.events.slice(0,idx+1);partial.events[idx]={...partial.events[idx],a:g.base,b:{S:-1.25,C:0,A:null},response:'first'};Object.assign(partial,{format:E.format4,policy:Q.policy,review:[],chartRuns:[],decision:{policy:J.policy,contexts:[{ref:idx+1,method:'mpmva',instrument:'phoropter',target:'line',distanceCm:400,acuityA:0.8,acuityB:0.8}],functional:[{id:randomUUID(),kind:'npc',eye:'B',method:'target',status:'observed',distanceCm:40,correction:'trial',values:{breakCm:8,recoveryCm:null},response:null,reason:null}]}})}
      if(i===2){const general=g.protocol({glasses:true});partial.config=general.config;const lm=E.steps(partial.config).find(x=>x.id==='lensmeter-R');const raw=g.event(lm,0,{method:'instrument',state:'continue',capture:{adapter:I.adapter,batch:randomUUID(),row:1,reading:1,kind:'lensmeter',source:'ocr'}});partial.events=[raw,{...raw,elapsedMs:1,state:'confirmed'}];Object.assign(partial,{format:E.format5,policy:Q.policy,review:[],chartRuns:[],decision:J.empty()})}
      if(i===3)Object.assign(partial,{format:E.format6,policy:Q.policy,review:[],chartRuns:[],decision:J.empty(),route:R.declineNear(partial)});
      const partialBody=env(g.record(partial));
      await req('POST',path,other,partialBody,403);
      const first=(await req('POST',path,store,partialBody,201)).d.receipt;
      assert.equal(first.exam_id,null);
      assert.equal((await req('POST',path,store,partialBody,201)).d.receipt.id,first.id);
      await req('POST',path,store,env({...g.record(partial),final:rx,ADD:0}),400);
      const full={...g.protocol(i===2?{glasses:true}:{}),resumeFrom:first.id,format:E.format2,policy:Q.policy,review:[]};
      if(i===0)Object.assign(full,{format:E.format3,chartRuns:partial.chartRuns});
      if(i===1)Object.assign(full,{format:E.format4,chartRuns:[],decision:structuredClone(partial.decision)});
      if(i===2)Object.assign(full,{format:E.format5,chartRuns:[],decision:J.empty(),events:[...partial.events,...full.events.filter(e=>e.step!=='lensmeter-R').map((e,j)=>({...e,elapsedMs:2+j}))]});
      const sphere=E.steps(full.config).find(s=>s.id==='sphere-R'),otherRx={S:-1.25,C:0,A:null};
      full.events=full.events.map(o=>o.step===sphere.id?{...o,a:g.base,b:otherRx,response:'first'}:o);
      full.events.push(g.event(sphere,100,{a:otherRx,b:g.base,response:'first'}));
      if(i===0){
       const objective=E.steps(full.config).find(s=>s.id==='objective-R'),batch=randomUUID(),capture={adapter:D.adapter,batch,row:1,reading:1};
       const observed=g.event(objective,101,{method:'csv',state:'continue',capture});
       full.events.push(observed,{...observed,elapsedMs:102,state:'confirmed'});
       const forged=structuredClone(full);forged.events.at(-1).a=otherRx;
       await req('POST',path,store,env(g.record(forged)),400);
      }
      if(i===2){const batch=randomUUID();for(const [n,eye] of ['R','L'].entries()){const st=E.steps(full.config).find(s=>s.id==='objective-'+eye);const raw=g.event(st,103+n*2,{method:'instrument',state:'continue',capture:{adapter:I.adapter,batch,row:n+1,reading:1,kind:'autoref',source:'serial'}});full.events.push(raw,{...raw,elapsedMs:104+n*2,state:'confirmed'})};assert.equal(E.source(full),'instrument');}
      if(i===3){Object.assign(full,{format:E.format6,chartRuns:[],decision:J.empty(),route:R.addNear({...full,events:partial.events,route:partial.route},'operator')});for(const [j,st] of E.plan(full).filter(x=>x.id.startsWith('near-')).entries())full.events.push(g.event(st,110+j,{value:st.type==='add'?1:0.8,distanceCm:40}));}
      await req('POST',path,store,env(g.record(full,rx)),400);
      full.review=E.report(full).analysis.open.map(x=>({id:x.id,reason:'repeat-reviewed'}));
      if(i===0){const changed=structuredClone(full);changed.chartRuns[0].trials[0].response='left';await req('POST',path,store,env(g.record(changed,rx)),409);const downgrade={...full,format:E.format2};delete downgrade.chartRuns;await req('POST',path,store,env(g.record(downgrade,rx)),409);}
      if(i===1){const changed=structuredClone(full);changed.decision.contexts[0].distanceCm=300;await req('POST',path,store,env(g.record(changed,rx)),409);changed.decision.contexts[0].distanceCm=400;changed.decision.functional[0].values.breakCm=9;await req('POST',path,store,env(g.record(changed,rx)),409);const downgraded={...full,format:E.format3};delete downgraded.decision;await req('POST',path,store,env(g.record(downgraded,rx)),409);}
      if(i===2){const changed=structuredClone(full);changed.events[0].capture.source=changed.events[1].capture.source='clipboard';await req('POST',path,store,env(g.record(changed,rx)),409);const downgrade={...full,format:E.format4};await req('POST',path,store,env(g.record(downgrade,rx)),400);}
      if(i===3){const changed=structuredClone(full);changed.route.changes[0].atEvent=0;await req('POST',path,store,env(g.record(changed,rx)),409);}
      totalAttempts+=full.events.length;
      const finalBody=env(g.record(full,rx));
      const result=(await req('POST',path,store,finalBody,201)).d;
      assert.ok(result.receipt.exam_id);assert.deepEqual(result.visits[0].record.protocol,full);
      if(i!==2)await req('POST',path,store,env(g.record({...full,events:full.events.map((o,j)=>j===0?{...o,value:0.6}:o)},rx)),409);
      await req('POST',path,store,env(g.record(full,rx)),409);
      assert.deepEqual(result.previousFinal.pair,rx);
      assert.equal((await req('POST',path,store,finalBody,201)).d.receipt.id,result.receipt.id);
      await req('GET',path,operator,undefined,401);
      guidedIds.push(id);
    }
    const metrics=(await req('GET',qualityPath,hq)).d.items;
    assert.equal(metrics.length,1);assert.equal(metrics[0].visits,10);assert.equal(metrics[0].finalized,5);assert.equal(metrics[0].exam_only,5);assert.equal(metrics[0].attempts,totalAttempts);assert.equal(metrics[0].evidence_records,9);assert.equal(metrics[0].reviewed_records,5);
    await req('POST','/api/consent',store,{customer_id:guidedIds[0],required:false},201);
    assert.deepEqual((await req('GET',qualityPath,hq)).d.items,[]);

    // Existing wizard: one atomic reviewed final, instrument trace, same customer workorder.
    const basic=require('./fixtures/basic-exam'), B=require('../public/assets/basic-exam-core');
    const basicId=(await req('POST','/api/customers',store,{name:'Synthetic existing wizard'},201)).d.id;
    const basicPath='/api/optical-visits/'+basicId;
    const bc=(await req('POST','/api/consent',store,{customer_id:basicId,required:true,marketing:false},201)).d.consent.id;
    assert.equal((await req('GET','/api/optical-visits',store)).d.basicExamFormat,B.format);
    const b=basic.fixture();b.imports=[{kind:'autoref',source:'file',readings:[{row:1,reading:1,eye:'R',rx:basic.rx.R},{row:2,reading:1,eye:'L',rx:basic.rx.L}],selected:{R:1,L:2}}];
    b.chartRuns=[{format:'BV-CHART-1',strategy:'BV-CHART-DEMO-1',id:randomUUID(),step:'unaided-R',type:'E',calibration:{widthMm:52,heightMm:52,distanceCm:400,dpr:1,luminance:null},trials:[{n:1,level:5,direction:'right',response:'unsure',elapsedMs:100}],ended:'operator-stop'}];
    const BD=require('../public/assets/basic-detail-core');
    const tr={id:randomUUID(),kind:'sphere',eye:'R',a:basic.rx.R,b:{...basic.rx.R,S:-1.25},response:'first',method:'mpmva',instrument:'phoropter',target:'line',distanceCm:400,acuityA:null,acuityB:null};
    b.detail=BD.normalize({...BD.empty(),trials:[tr],functional:[{id:randomUUID(),kind:'npc',eye:'B',method:'target',status:'observed',distanceCm:40,correction:'trial',values:{breakCm:12,recoveryCm:14},response:null,reason:null}]});
    const conflict=BD.append(b.detail,{...tr,id:randomUUID(),response:'second'});
    await req('POST',basicPath,store,{requestId:randomUUID(),consentId:bc,reviewed:true,record:basic.record({...b,detail:conflict})},400);
    const nr=B.normalize(b),pack={requestId:randomUUID(),consentId:bc,reviewed:true,record:basic.record(nr)};
    const badChart=structuredClone(pack);badChart.requestId=randomUUID();badChart.record.basic.chartRuns[0].step='habitual-R';
    await req('POST',basicPath,store,badChart,400);
    await req('POST',basicPath,other,pack,403);
    const incomplete=structuredClone(pack);incomplete.requestId=randomUUID();incomplete.record.basic.corrected.B=null;
    await req('POST',basicPath,store,incomplete,400);
    await req('POST',basicPath,store,{...pack,requestId:randomUUID(),record:basic.record({...nr,selfRefs:[eid]})},409);
    const saved=(await req('POST',basicPath,store,pack,201)).d;
    assert.ok(saved.receipt.exam_id);assert.deepEqual(saved.visits[0].record.basic,nr);
    const tampered=structuredClone(pack);tampered.record.basic.chartRuns[0].trials[0].response='up';await req('POST',basicPath,store,tampered,409);
    const old=structuredClone(nr);old.format=B.format1;delete old.chartRuns;delete old.intakeRef;delete old.intakeRiskReviewed;delete old.detail;delete old.selfRefs;
    const legacy=(await req('POST',basicPath,store,{requestId:randomUUID(),consentId:bc,reviewed:true,record:basic.record(old,null)},201)).d;
    assert.equal(legacy.receipt.exam_id,null);assert.deepEqual(legacy.visits[0].record.basic,old);
    assert.deepEqual((await req('POST',basicPath,store,pack,201)).d.receipt,saved.receipt);
    const seen=(await req('GET','/api/customers/'+basicId+'/vision',store)).d;assert.equal(seen.members.find(m=>m.member==='본인').exams.length,1);

  }finally{
    if(child){child.kill();await new Promise(r=>{if(child.exitCode!==null||child.signalCode!==null)r();else child.once('exit',r)})}
    await pg.end();
  }
});
