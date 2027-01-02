'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),M=require('../public/assets/mobile-core');
const P=require('../public/assets/previsit-core'),S=require('../public/assets/self-evidence-core'),C=require('../public/assets/chart-core');
const vm=require('node:vm'),{nativeHomePath,nativeAllowedPath,nativeHomeScript}=require('../mobile/native-nav');
test('PRO fabrication queue uses explicit work states and not inferred fit or delivery',async()=>{
 const d=M.demo({ordersSample:true});await d.request(M.paths.staffLogin,{});const x=(await d.request(M.paths.workorders)).items[0];
 assert.equal(M.orderStage(x),'issued');assert.equal(M.orderNext(x),'가공 중');assert.equal(M.orderStage({...x,progress:'피팅 기록'}),'fitted');assert.equal(M.orderNext({...x,progress:'인도 완료'}),null);assert.equal(M.orderStage({...x,status:'가공 완료'}),'made');
 const body={customerId:x.customer_id,orderId:x.id,from:x.status,to:'가공 중',confirmed:true};await d.request(M.paths.workorderProgress,body);assert.equal(M.orderStage((await d.request(M.paths.workorders)).items[0]),'making');
 await assert.rejects(d.request(M.paths.workorderProgress,{...body,customerId:999}));await d.request(M.paths.workorderProgress,{...body,from:'가공 중',to:'가공 완료'});
 assert.equal(M.orderStage((await d.request(M.paths.workorders)).items[0]),'made');assert.equal((await d.request(M.paths.workorders)).items[0].progress,'가공 지시서 발행');
});
test('PRO candidate lookup is staff and customer scoped and never advances the workflow',async()=>{
 const d=M.demo({seed:true}),v={customerId:101,face:142,temple:143,pd:63.5};await assert.rejects(d.request(M.paths.proFrameMatch,v));await d.request(M.paths.staffLogin,{});const before=(await d.request(M.visitPath(101))).demoStage,r=await d.request(M.paths.proFrameMatch,v);assert.equal(r.customerId,101);assert.equal(r.reference,true);assert.ok(r.items.some(x=>x.sku==='CL-M'));assert.equal((await d.request(M.visitPath(101))).demoStage,before);await assert.rejects(d.request(M.paths.proFrameMatch,{...v,customerId:999}));await assert.rejects(d.request(M.paths.proFrameMatch,{...v,temple:0}));
});
test('EXAM discovery shows only valid same-day registered customer rows in Seoul time',()=>{
 const rows=[{id:1,name:'old',created_at:'2027-01-01T14:59:59Z'},{id:2,name:'new',created_at:'2027-01-01T15:00:00Z'},{id:3,name:'later',created_at:'2027-01-02T12:00:00Z'},{id:4,name:'bad',created_at:'invalid'}];
 assert.deepEqual(M.stationNewCustomers(rows,'2027-01-02').map(r=>r.id),[3,2]);assert.deepEqual(M.stationNewCustomers(rows,'bad'),[]);
});
test('PRO walk-in registration requires staff scope and current explicit consent; duplicate never inserts',async()=>{
 const R=require('../mobile-registration'),policy={version:'pilot-review',requiredText:'record',marketingText:'optional'},staff={role:'store',permission:'optical',store:'test',username:'test-staff'},v={name:'  가상 고객  ',phone:'010-0000-1234',required:true,marketing:false,version:policy.version};
 const logged=[];const q=async(sql,params)=>{logged.push({sql,params});if(sql.startsWith('SELECT id FROM customers'))return [];if(sql.startsWith('INSERT INTO customers'))return [{id:22}];if(sql.startsWith('INSERT INTO consents'))return [{id:33}];return []};
 assert.deepEqual(await R.register(q,staff,v,policy),{ok:true,customerId:22,consentId:33,store:'test'});
 assert.deepEqual(logged[2].params,['가상 고객','01000001234','test']);assert.deepEqual(logged[3].params,[22,false,'pilot-review','test-staff']);
 const never=()=>{throw Error('unexpected query')};
 for(const body of [{...v,required:false},{...v,marketing:'false'},{...v,version:'old'},{...v,store:'other'},{...v,phone:'123'},{...v,name:' '}])await assert.rejects(R.register(never,staff,body,policy),e=>[400,409].includes(e.status));
 await assert.rejects(R.register(never,{...staff,permission:'operations'},v,policy),e=>e.status===403);
 await assert.rejects(R.register(never,{...staff,role:'hq'},v,policy),e=>e.status===403);
 await assert.rejects(R.register(async sql=>{if(sql.startsWith('SELECT id FROM customers'))return [{id:9}];assert.ok(!sql.startsWith('INSERT'));return []},staff,v,policy),e=>e.status===409);
});
test('PRO walk-in synthetic registration gets a new distinct customer and empty clinical history',async()=>{
 const mock=M.demo({seed:true}),p=M.paths;await assert.rejects(mock.request(p.proRegister),/로그인/);await mock.request(p.staffLogin,{});
 const policy=await mock.request(p.proRegister),body={name:'가상 신규고객',phone:'010-0000-1111',required:true,marketing:false,version:policy.version};
 const r=await mock.request(p.proRegister,body);assert.notEqual(r.customerId,101);assert.equal(r.store,policy.store);
 const list=await mock.request(p.staffCustomerList);assert.ok(list.customers.some(x=>x.id===r.customerId&&x.tail==='1111'));
 const d=await mock.request(M.visitPath(r.customerId));assert.equal(d.customer.name,body.name);assert.equal(d.customer.id,r.customerId);assert.equal(d.demoStage,0);assert.equal(d.previsit,null);assert.deepEqual(d.selfEvidence,[]);assert.deepEqual(d.visits,[]);
 await assert.rejects(mock.request(p.proRegister,body),/등록 이력/);
 mock.advance(0,{confirmed:true},r.customerId);assert.equal((await mock.request(M.visitPath(r.customerId))).demoStage,1);assert.equal((await mock.request(M.visitPath(101))).demoStage,0);
});
test('completed showcase follows the synthetic seven-stage journey without authenticating anyone',async()=>{
 const mock=M.demo({completed:true}),p=M.paths;
 await assert.rejects(mock.request(p.me),/로그인/);await assert.rejects(mock.request(p.staffCustomerList),/로그인/);
 await mock.request(p.login,{});const customer=await mock.request(p.me);
 assert.equal(customer.previsit.consumed,true);assert.equal(customer.demoOrder.status,'인도 완료');
 assert.ok(customer.pairs.some(x=>x.order_id===customer.demoOrder.id));
 assert.equal(customer.demoBookings[0].status,'방문 완료');assert.equal(customer.demoCases[0].status,'방문 안내');
 await mock.request(p.staffLogin,{});const pro=await mock.request(M.visitPath(101));
 assert.equal(pro.demoStage,7);assert.equal(pro.demoOrder.id,customer.demoOrder.id);assert.equal(pro.demoProfessional.length,2);
 const clean=M.demo();await clean.request(p.staffLogin,{});assert.equal((await clean.request(M.visitPath(101))).demoStage,0);
});
test('automatic camera landmarks require every original quality-control point before reporting a reference value',()=>{
 const O=require('../public/assets/scan/measure');
 const landmarks=[];
 for(const [i,x,y] of [[469,148,180],[471,164,180],[474,234,180],[476,250,180],[234,104,180],[454,296,180],[1,200,200],[159,156,174],[145,156,186],[386,242,174],[374,242,186]])landmarks[i]={x:x/400,y:y/400};
 const good=O.read([landmarks],400,400);
 assert.ok(Math.abs(good.pd-62.8875)<1e-8);assert.ok(Math.abs(good.fw-140.4)<1e-8);
 for(const n of [469,471,474,476,234,454,1,159,145,386,374]){
  const missing=landmarks.slice();delete missing[n];assert.throws(()=>O.read([missing],400,400),/얼굴 기준점이 충분하지 않습니다/);
  const outside=landmarks.slice();outside[n]={x:1.01,y:.5};assert.throws(()=>O.read([outside],400,400),/얼굴 기준점이 충분하지 않습니다/);
 }
 assert.throws(()=>O.read([landmarks],0,400),/사진 크기/);
 assert.throws(()=>O.read([landmarks],400,Infinity),/사진 크기/);
 assert.throws(()=>O.read([landmarks,landmarks],400,400),/한 명만/);
 assert.throws(()=>O.read([],400,400),/얼굴을 찾지 못했습니다/);
 const closed=landmarks.slice();closed[159]={x:156/400,y:179/400};closed[145]={x:156/400,y:180/400};
 assert.throws(()=>O.read([closed],400,400),/눈을 뜬 상태/);
});
test('EXAM today arrivals use only current same-store consent-listed customers and explicit arrived booking IDs',()=>{
 const day='2027-01-01',store='성수점',customers=[{id:1,name:'Consent synthetic'},{id:2,name:'Another synthetic'}];
 const row=(id,customer_id,more={})=>({id,customer_id,store,date:day,time:'10:00',purpose:'검안 상담',status:'매장 방문',name:'wrong booking label',...more});
 const data=[row(5,1,{time:'11:00'}),row(4,2),row(1,1),row(6,1,{date:'2026-12-31'}),row(7,1,{store:'홍대점'}),row(8,3),row(9,null),row(10,2,{status:'예약 접수'}),row(11,2,{status:'방문 완료'}),row(12,1,{status:'예약 취소'}),row(13,1,{time:'25:00'}),row(14,'1'),row(15,2,{date:'2027-01-02'})];
 const result=M.stationArrivals(data,customers,day,store);
 assert.deepEqual(result.map(x=>[x.bookingId,x.customerId,x.name]),[[1,1,'Consent synthetic'],[4,2,'Another synthetic'],[5,1,'Consent synthetic']]);
 assert.deepEqual(M.stationArrivals(data,[],day,store),[]);
 assert.deepEqual(M.stationArrivals(data,customers,'',store),[]);
 assert.deepEqual(M.stationArrivals(data,customers,day,'홍대점').map(x=>x.bookingId),[7]);
});
test('PRO today exam projection preserves exact original status, KST day, store and record identity',async()=>{
 const store='성수점',date='2027-01-02',one={id:4,customer_id:7,name:'Synthetic',created_at:'2027-01-01T15:00:00.000Z',exam_id:null,record:{private:'omit'}},two={id:5,customer_id:7,name:'Synthetic',created_at:'2027-01-02T14:59:59.000Z',exam_id:9};
 const p={ok:true,store,date,items:[two,one],truncated:false};
 assert.deepEqual(M.examTodayRows(p,date,store).map(x=>[x.id,x.customerId,x.confirmed]),[[5,7,true],[4,7,false]]);
 assert.equal(M.examTodayRows(p,date,store)[1].record,undefined);
 for(const invalid of [{...p,store:'홍대점'},{...p,date:'2027-01-01'},{...p,truncated:null},{...p,items:[one,one]},{...p,items:[{...one,created_at:'2027-01-01T14:59:59Z'}]},{...p,items:[{...one,created_at:'2027-01-02T15:00:00Z'}]},{...p,items:[{...one,exam_id:'9'}]},{...p,items:[{...one,customer_id:0}]}])assert.equal(M.examTodayRows(invalid,date,store),null);
 const hint=M.makeResume({scope:'staff',page:'workflow',customer:7,order:'new',followup:{kind:'exam',id:4}},100);assert.deepEqual(M.readResume(JSON.stringify(hint),'staff',101).followup,{kind:'exam',id:4});
 const mock=M.demo({completed:true});await mock.request(M.paths.staffLogin,{});assert.deepEqual((await mock.request(M.paths.proExamToday)).items,[]);
});
test('chart profiles distinguish local and remote display geometry and reject invalid measured settings',()=>{
 const P=require('../public/assets/chart-profile-core');
 const d={mode:'local',width:1280,height:720,dpr:1.25,screenWidth:1920,screenHeight:1080,x:-1920,y:0,viewportWidth:1280,viewportHeight:720,scale:1,fullscreen:false};
 const c={widthMm:52.9,heightMm:53.1,distanceCm:400,dpr:1.25,luminance:120};
 const p=P.setting({name:'검안실 A 원거리',display:d,calibration:c});assert.deepEqual(p.calibration,c);assert.ok(P.matches(d,{...d}));
 for(const v of [{mode:'separate-window'},{scale:1.1},{x:0},{width:1281},{dpr:1},{fullscreen:true}])assert.equal(P.matches(d,{...d,...v}),false);
 for(const invalid of [{...c,dpr:2},{...c,widthMm:0},{...c,luminance:-1},{...c,distanceCm:1001}])assert.throws(()=>P.setting({name:'room',display:d,calibration:invalid}));
 assert.throws(()=>P.setting({name:'',display:d,calibration:c}));assert.throws(()=>P.setting({name:'x'.repeat(61),display:d,calibration:c}));assert.throws(()=>P.device('not-a-device'));assert.equal(P.device('12345678-1234-1234-1234-123456789ABC'),'12345678-1234-1234-1234-123456789abc');
 assert.equal(P.setting({name:'근용',display:d,calibration:{...c,distanceCm:40,luminance:null}}).calibration.distanceCm,40);
});
test('native role entry and exact allowlist keep customer, PRO and EXAM scopes distinct',()=>{
 const origin='https://pilot.example.test',{pilotPath}=require('../mobile/pilot-connection');
 assert.equal(nativeHomePath('customer'),'/apps/customer/');assert.equal(nativeHomePath('store'),'/apps/store/');
 assert.throws(()=>nativeHomePath('exam'));
 for(const p of ['/apps/customer/','/apps/customer/scan.html','/customer-chart.html'])assert.equal(nativeAllowedPath('customer',pilotPath(origin,origin+p)),true);
 for(const p of ['/apps/store/','/apps/store/scan.html','/apps/exam/','/apps/exam/scan.html','/apps/exam/exam.html','/apps/exam/chart.html','/apps/exam/chart-display.html','/exam.html']){assert.equal(nativeAllowedPath('store',pilotPath(origin,origin+p)),true);assert.equal(nativeAllowedPath('customer',p),false)}
 for(const p of ['/apps/customer/','/apps/customer/scan.html','/apps/store/unknown','/api/mobile/pilot-status',null])assert.equal(nativeAllowedPath('store',p),false);
 for(const url of ['https://another.example/apps/store/',origin+'/apps/store/../customer/',origin+'/apps/store/%2e%2e/customer/'])assert.equal(nativeAllowedPath('store',pilotPath(origin,url)),false);
});
test('native Home preserves own workflow and offline demo, returns from EXAM to PRO, honors active task refusal',()=>{
 const entry='https://pilot.example.test/apps/store/',role='store';let homes=0,urls=[],busy=false;
 const ctx={window:{BVNativeHome:()=>{homes++;return !busy}},location:{pathname:'/apps/store/',replace:v=>urls.push(v)}};
 for(const demo of [true,false])assert.equal(vm.runInNewContext(nativeHomeScript({demo,entry,role}),ctx),true);
 assert.equal(homes,2);assert.deepEqual(urls,[]);
 ctx.location.pathname='/apps/exam/';busy=true;vm.runInNewContext(nativeHomeScript({demo:false,entry,role,resume:true}),ctx);assert.deepEqual(urls,[]);
 busy=false;vm.runInNewContext(nativeHomeScript({demo:false,entry,role,resume:true}),ctx);assert.deepEqual(urls,[entry+'?resume=1']);
 delete ctx.window.BVNativeHome;vm.runInNewContext(nativeHomeScript({demo:true,entry,role}),ctx);assert.equal(urls.length,1);
 vm.runInNewContext(nativeHomeScript({demo:false,entry,role}),ctx);assert.deepEqual(urls,[entry+'?resume=1',entry]);
});
test('PRO and EXAM each have their own one-time resume key, preserving existing PRO compatibility',()=>{
 assert.equal(M.resumeKeyFor(false),M.resumeKey);
 assert.notEqual(M.resumeKeyFor(true),M.resumeKeyFor(false));
 const storage=new Map(),scope='same-optical-user',pro=M.makeResume({scope,page:'workflow',customer:31,order:9,followup:{kind:'booking',id:1}}),exam=M.makeResume({scope,page:'workflow',customer:31,order:'new'});
 storage.set(M.resumeKeyFor(false),JSON.stringify(pro));
 storage.set(M.resumeKeyFor(true),JSON.stringify(exam));
 assert.deepEqual(M.readResume(storage.get(M.resumeKeyFor(true)),scope),exam);
 storage.delete(M.resumeKeyFor(true));assert.deepEqual(M.readResume(storage.get(M.resumeKeyFor(false)),scope),pro);
 assert.equal(M.readResume(storage.get(M.resumeKeyFor(false)),'different-optical-user'),null);
});
test('one-time staff return hint has only navigation IDs, expires, and is scoped to the verified staff',()=>{
 const scope='staff-A',now=100000000,raw=JSON.stringify(M.makeResume({scope,page:'workflow',customer:31,order:9,followup:{kind:'pair',id:20},privateData:'not saved'},now));
 assert.deepEqual(M.readResume(raw,scope,now+1000),{v:1,scope,page:'workflow',customer:31,order:9,followup:{kind:'pair',id:20},at:now});
 assert.ok(!raw.includes('privateData'));assert.equal(M.readResume(raw,'staff-B',now+1000),null);
 assert.equal(M.readResume(raw,scope,now+7200001),null);assert.equal(M.readResume(raw,scope,now-1),null);
 assert.equal(M.makeResume({scope,page:'workflow',customer:'31'},now),null);
 assert.equal(M.makeResume({scope,page:'https://somewhere.example'},now),null);
 assert.equal(M.makeResume({scope,page:'care',customer:31,order:9},now).customer,null);
 assert.equal(M.readResume('bad JSON',scope,now),null);
});
test('partial consumer drafts stay in memory, allowlist only fields and clear on account changes',()=>{
 const d=M.formDrafts();assert.equal(d.capture('intake',[['age','28']]),false);d.setScope('cust-A');
 assert.equal(d.capture('intake',[['age','28'],['symptoms','fit'],['symptoms','eye-fatigue'],['password','private'],['risk','r_dm']]),true);
 assert.deepEqual(d.get('intake'),{age:['28'],use:[],glasses:[],symptoms:['fit','eye-fatigue'],risk:['r_dm'],riskStatus:[]});
 d.get('intake').age[0]='99';assert.deepEqual(d.get('intake').age,['28']);d.setScope('cust-A');assert.ok(d.get('intake'));d.setScope('cust-B');assert.equal(d.get('intake'),null);
 assert.equal(d.capture('login',[['password','secret']]),false);d.capture('face',[['pdMm','63.5']]);d.clear('face');assert.equal(d.get('face'),null);
 d.capture('booking',[['date','2027-01-03']]);d.setScope(null);assert.equal(d.get('booking'),null);
});
test('size recommendation reuses explicit in-range PD and face width only, never invents temple length',()=>{
 const p={measurement:{pd:'64.0',face_width:140,ear_depth:110},selfEvidence:[{id:8,evidence:{format:S.format,kind:'face',method:'known',pdMm:63.5,faceWidthMm:140}}]};
 assert.deepEqual(M.matchPrefill(p,'store'),{source:'매장 실측',face:140,pd:64});assert.deepEqual(M.matchPrefill(p,'self'),{source:'자가측정 참고',face:140,pd:63.5});
 assert.deepEqual(M.matchPrefill({measurement:{pd:64,face_width:200}},'store'),{source:'매장 실측',face:null,pd:64});
 assert.equal(M.matchPrefill({measurement:{pd:null,face_width:null}},'store'),null);assert.equal(M.matchPrefill(p,'other'),null);
});
const form={format:P.format,age:39,use:'vdt',glasses:true,symptoms:['screen-fatigue','fit'],risk:[],riskStatus:'answered'};
const face={format:S.format,kind:'face',method:'device',pdMm:64.1,faceWidthMm:140};
test('consumer and staff share exact BV-INTAKE-1 and BV-SELF-1 contracts',async()=>{
 const mock=M.demo(),api=M.transport({mock}),p=M.paths;
 await assert.rejects(api(p.me),{status:401});
 await api(p.login,{username:'demo',password:'demo'});
 const payload=M.intake(form,M.uuid()),f=await api(p.intake,payload);
 assert.equal((await api(p.intake,payload)).id,f.id);
 await assert.rejects(api(p.intake,{...payload,form:{...form,age:42}}),/다른 요청/);
 const e=await api(p.evidence,M.evidence(face,M.uuid()));
 const consumer=await api(p.me);
 assert.equal(consumer.previsit.id,f.id);assert.equal(consumer.selfEvidence[0].id,e.id);
 await api(p.staffLogin,{username:'demo',pass:'demo'});
 const staff=await api(M.visitPath(101));const review=M.review(staff.previsit,staff.selfEvidence);
 assert.equal(review.pre.id,f.id);assert.equal(review.pre.available,true);
 assert.equal(review.self[0].id,e.id);assert.match(review.self[0].description,/기기 추정값/);
 assert.deepEqual(staff.visits,[]);assert.equal(staff.previousFinal,null);
 await assert.rejects(api(M.visitPath(999)),/지원됩니다/);
});
test('wear feedback is linked to delivered pair, not professional fitting result',async()=>{
 const api=M.transport({mock:M.demo()}),p=M.paths;
 await api(p.login,{});
 const payload=M.feedback(201,'코 눌림',M.uuid());
 const saved=await api(p.feedback,payload);
 assert.equal((await api(p.feedback,payload)).id,saved.id);
 await assert.rejects(api(p.feedback,M.feedback(999,'편함',M.uuid())),/본인 안경/);
 await api(p.staffLogin,{});
 assert.equal((await api(p.inbox)).items[0].issue,'코 눌림');
 await api(p.seen,{id:saved.id});
 assert.ok((await api(p.me)).feedback[0].seen_at);
 await api(p.logout,{});
 await assert.rejects(api(p.me),{status:401});
});
test('existing validation prevents false/contradictory intake and measurement values',()=>{
 assert.throws(()=>M.intake({...form,symptoms:['none','fit']},M.uuid()));
 assert.throws(()=>M.evidence({...face,pdMm:200},M.uuid()));
 assert.throws(()=>M.evidence({...face,pdMm:null,faceWidthMm:null},M.uuid()));
 assert.equal(M.evidence(face,M.uuid()).evidence.method,'device');
});
test('existing BVDepth data stays reference: no implicit PD or optical result',()=>{
 const v={format:'BV-FIT-2',samples:12,gapMM:64,distanceMM:400,rangeMM:1,width8MM:138,width14MM:142,relief8MM:12,relief14MM:10,landmarks:{temples:140}};
 const r=M.depthReview(v);assert.equal(r.values.gapMM,64);assert.equal(r.pdMm,undefined);
 assert.throws(()=>M.depthReview({...v,samples:1}));
 const minimized=M.depthReview({...v,name:'synthetic private',pdMm:99,landmarks:{temples:140,unknown:123}});assert.equal(minimized.name,undefined);assert.equal(minimized.pdMm,undefined);assert.deepEqual(minimized.landmarks,[['temples',140]]);
});
test('legacy BVDepth JSON import validates original format without converting or sending it',()=>{
 const v={format:'BV-FIT-1',samples:12,gapMM:64,distanceMM:400,rangeMM:1,width8MM:138,width14MM:142,relief8MM:12,relief14MM:10};
 const result=M.depthReviewText('\uFEFF'+JSON.stringify(v));assert.equal(result.values.gapMM,64);assert.equal(result.pdMm,undefined);
 assert.throws(()=>M.depthReviewText('{bad'),/JSON 형식/);
 assert.throws(()=>M.depthReviewText(' '.repeat(M.depthInputMax+1)),/256KB/);
 assert.throws(()=>M.depthReviewText(JSON.stringify({...v,samples:1})),/12회/);
 assert.throws(()=>M.depthReviewText(' '),/입력/);
});
test('BVDepth 0.7 original BV1 sample, checksum and 3-run distance rules',()=>{
 const sample='BV1-640-400-000-62\nBV1-643-396-009-53\nBV1-638-402-007-83';
 const r=M.depthReviewText(sample);
 assert.equal(r.format,'BV1');assert.equal(r.values.medianGapMM,64);assert.equal(r.values.gapRangeMM,.5);assert.equal(r.values.distanceRangeMM,6);assert.equal(r.values.observations.length,3);assert.equal(r.duplicate,false);
 assert.equal(r.pdMm,undefined);assert.equal(r.values.pdMm,undefined);assert.ok(!JSON.stringify(r).includes('BV1-640'));
 assert.throws(()=>M.depthReviewText(sample.split('\n')[0]),/3개/);
 assert.throws(()=>M.depthReviewText(sample.replace('000-62','000-63')),/검증값/);
 const code=(g,d,w)=>'BV1-'+[g,d,w].map(x=>String(x).padStart(3,'0')).join('-')+'-'+String((31*g+17*d+7*w)%97).padStart(2,'0');
 assert.throws(()=>M.depthReviewText([code(640,400,0),code(640,420,0),code(640,401,0)].join('\n')),/촬영 거리 차이/);
 assert.throws(()=>M.depthReviewText([code(640,400,21),code(640,401,0),code(640,402,0)].join('\n')),/검증값/);
 assert.equal(M.depthReviewText(Array(3).fill(code(640,400,0)).join('\n')).duplicate,true);
});
test('BVDepth 0.7 original BF1 shape sample remains section geometry',()=>{
 const r=M.depthReviewText('BF1-1400-1400-300-300-29');
 assert.equal(r.format,'BF1');assert.deepEqual(r.values,{width8MM:140,width14MM:140,relief8MM:10,relief14MM:10});
 assert.equal(r.faceWidthMm,undefined);assert.equal(r.values.faceWidthMm,undefined);
 assert.throws(()=>M.depthReviewText('BF1-1400-1400-300-300-28'),/검증값/);
 assert.throws(()=>M.depthReviewText('BF1-1400-1400-300-300-29 BV1-640-400-000-62'),/하나만/);
});
test('experimental chart run uses existing schema, not acuity or prescription',()=>{
 const calibration={widthMm:60,heightMm:60,distanceCm:40,dpr:3,luminance:null};
 const run={format:C.format,strategy:C.strategy,id:M.uuid(),step:'unaided-R',type:'E',calibration,trials:[{n:1,level:10,direction:'up',response:'up',elapsedMs:1000}],ended:'completed'};
 const a=M.evidence({format:S.format,kind:'chart',run},M.uuid());assert.equal(a.evidence.run.step,'unaided-R');assert.equal(a.evidence.acuity,undefined);
 assert.throws(()=>M.evidence({format:S.format,kind:'chart',run:{...run,step:'corrected-R'}},M.uuid()));
});
test('same-origin real transport uses exact routes, cookie session and rejects server errors',async()=>{
 const log=[],fetcher=async(path,options)=>{log.push({path,options});return {ok:true,status:201,json:async()=>({ok:true,id:123})}};
 const api=M.transport({fetcher}),payload=M.intake(form,M.uuid());
 await api(M.paths.intake,payload);assert.equal(log[0].path,'/api/identity/customer/previsit');assert.equal(log[0].options.credentials,'same-origin');assert.equal(log[0].options.headers['X-BV-Identity'],'1');
 assert.deepEqual(JSON.parse(log[0].options.body),payload);assert.equal(JSON.parse(log[0].options.body).customerId,undefined);
 await assert.rejects(api('https://evil.invalid/api'),/API 경로/);
 const failing=M.transport({fetcher:async()=>({ok:false,status:409,json:async()=>({ok:false,error:'동의 필요'})})});
 await assert.rejects(failing(M.paths.me),{status:409,message:'동의 필요'});
});
test('live transport bounds stalled requests and distinguishes unknown write result',async()=>{
 const stalled=(_,opts)=>new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));
 const api=M.transport({fetcher:stalled,timeoutMs:10});
 await assert.rejects(api(M.paths.me),{code:'BV_TIMEOUT',outcome:'read-failed',status:0});
 await assert.rejects(api(M.paths.intake,{form}),{code:'BV_TIMEOUT',outcome:'unknown',status:0});
 const down=M.transport({fetcher:async()=>{throw Error('network')}});await assert.rejects(down(M.paths.intake,{form}),{code:'BV_NETWORK',outcome:'unknown'});
 const bodyStalled=M.transport({timeoutMs:10,fetcher:async(_,opts)=>({ok:true,status:200,json:()=>new Promise((_,reject)=>opts.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}))})});
 await assert.rejects(bodyStalled(M.paths.me),{code:'BV_TIMEOUT',outcome:'read-failed'});
});
test('retry of uncertain submitted intake reconciles the same ID before changed drafts',async()=>{
 const mock=M.demo(),api=M.transport({mock}),p=M.paths;await api(p.login,{username:'demo',password:'demo'});
 const calls=[];let drop=true;const tx=M.submissionManager(async(path,payload)=>{
  calls.push(payload.requestId);const result=await api(path,payload);if(drop){drop=false;throw Error('lost response')}return result;
 });
 await assert.rejects(tx.send('intake',{form},p.intake),/lost response/);
 await assert.rejects(tx.send('intake',{form:{...form,age:42}},p.intake),/응답 미확인/);
 assert.equal(calls.length,1);
 const original=await tx.send('intake',{form},p.intake);
 assert.equal(calls[0],calls[1]);assert.equal((await api(p.me)).previsit.id,original.id);
 const fresh=await tx.send('intake',{form:{...form,age:42}},p.intake);assert.notEqual(calls[1],calls[2]);assert.notEqual(fresh.id,original.id);
 let reject=true;const corrected=M.submissionManager(async()=>{if(reject){reject=false;throw Object.assign(Error('invalid'),{status:400})}return {ok:true}});
 await assert.rejects(corrected.send('intake',{form},p.intake),{status:400});
 assert.deepEqual(await corrected.send('intake',{form:{...form,age:40}},p.intake),{ok:true});
 tx.clear();
});
test('staff workflow uses explicit customer and order IDs, not copied prescription',()=>{
 assert.deepEqual(M.staffLinks(101,12,22).map(x=>x[1]).slice(2,6),['/exam.html?customer=101','/master-order.html?customer=101&visit=12&order=22','/fit.html?customer=101&order=22','/eyewear.html?customer=101&order=22']);
 assert.throws(()=>M.staffLinks('101 OR 1=1'));
});
test('staff demo contains visibly synthetic example records',async()=>{
 const api=M.transport({mock:M.demo({seed:true})});await api(M.paths.staffLogin,{});
 const d=await api(M.visitPath(101));assert.equal(d.customer.name,'가상 고객');assert.ok(d.previsit.fresh);assert.equal(d.visits.length,0);
});
test('complete synthetic customer -> staff -> delivered pair -> customer feedback flow',async()=>{
 const mock=M.demo(),api=M.transport({mock}),p=M.paths;
 await api(p.login,{});const intake=await api(p.intake,M.intake(form,M.uuid()));await api(p.evidence,M.evidence(face,M.uuid()));
 assert.deepEqual(mock.favorite('DEMO-02'),['DEMO-02']);const booking=await api(p.booking,{store:'테스트점',date:'2027-01-02',time:'14:00',name:'가상 고객',phone:'00000000000',purpose:'신규 안경'});
 assert.throws(()=>mock.advance(0,{confirmed:true}),/직원 로그인/);
 await api(p.staffLogin,{});mock.checkin(booking.booking.id);
 assert.throws(()=>mock.advance(3,{}),/순서/);mock.advance(0,{confirmed:true});mock.advance(1,{pd:'65',width:'145'});mock.advance(2,{confirmed:true});
 const first=await api(M.visitPath(101));assert.equal(first.previsit.id,intake.id);assert.equal(first.previsit.consumed,true);assert.equal(first.selfEvidence[0].evidence.pdMm,64.1);assert.equal(first.demoProfessional[0].pd,65);assert.deepEqual(first.visits,[]);
 assert.throws(()=>mock.advance(3,{sku:'DEMO-02',size:'S',lens:'단초점'}),/선택/);mock.advance(3,{sku:'DEMO-02',size:'M',lens:'단초점'});
 assert.equal((await api(p.me)).demoOrder.status,'가공 진행');assert.equal(mock.advance(4,{fit:'추가 조정 필요'}).stage,4);assert.equal((await api(p.me)).demoOrder.status,'피팅 조정 중');
 mock.advance(4,{fit:'피팅 완료'});mock.advance(5,{confirmed:true});mock.advance(6,{confirmed:true});
 const c=await api(p.me);assert.equal(c.demoOrder.status,'인도 완료');assert.equal(c.demoBookings[0].status,'방문 완료');const pair=c.pairs.find(x=>x.order_id===c.demoOrder.id);assert.ok(pair);
 const feedback=await api(p.feedback,M.feedback(pair.id,'귀 눌림',M.uuid()));await api(p.seen,{id:feedback.id});assert.ok((await api(p.me)).feedback.find(x=>x.id===feedback.id).seen_at);
 const final=await api(M.visitPath(101));assert.equal(final.demoHistory.length,7);assert.equal(final.demoStage,7);assert.equal(final.previousFinal,null);
});
test('demo reservations cancel without resurrection; CRM and stock stay staff scoped',async()=>{
 const mock=M.demo(),api=M.transport({mock}),p=M.paths;await api(p.login,{});
 const b=await api(p.booking,{store:'테스트점',date:'2027-01-03',time:'14:00',name:'가상 고객'});mock.cancelBooking(b.booking.id);
 assert.equal((await api(p.me)).demoBookings[0].status,'예약 취소');assert.throws(()=>mock.stock(),/직원 로그인/);assert.throws(()=>mock.crmUpdate('신규','방문 안내'),/직원 로그인/);
 await api(p.staffLogin,{});assert.throws(()=>mock.checkin(b.booking.id),/접수/);mock.advance(0,{confirmed:true});assert.equal((await api(p.me)).demoBookings[0].status,'예약 취소');
 const count=mock.stock().items.find(x=>x.sku==='DEMO-01'&&x.size==='M').count;
 mock.adjustStock('DEMO-01','M',1,'가상 입고');mock.advance(1,{pd:'65',width:'145'});mock.advance(2,{confirmed:true});mock.advance(3,{sku:'DEMO-01',size:'M',lens:'단초점'});
 assert.equal(mock.stock().items.find(x=>x.sku==='DEMO-01'&&x.size==='M').count,count);assert.equal(mock.stock().log.at(-1).delta,-1);
 mock.crmUpdate('상담 중','재피팅 안내');assert.equal((await api(M.visitPath(101))).demoCRM.next,'재피팅 안내');
});
test('pair-specific aftercare moves from customer to staff to customer, with independent preferences',async()=>{
 const mock=M.demo(),api=M.transport({mock}),p=M.paths;assert.throws(()=>mock.createCase(201,'피팅 조정'),/고객 로그인/);await api(p.login,{});
 assert.throws(()=>mock.createCase(999,'피팅 조정'),/본인/);const x=mock.createCase(201,'피팅 조정');assert.equal((await api(p.me)).demoCases[0].status,'접수');
 mock.settings({reminder:false,productNews:true});assert.deepEqual((await api(p.me)).demoPrefs,{reminder:false,productNews:true});
 assert.throws(()=>mock.nextCase(x.id),/직원 로그인/);await api(p.staffLogin,{});for(const expected of ['확인','방문 안내','완료'])assert.equal(mock.nextCase(x.id).status,expected);
 assert.equal(mock.operations().caseCount,0);assert.equal((await api(p.me)).demoCases[0].status,'완료');assert.throws(()=>mock.nextCase(x.id),/진행 가능한/);
});
test('account-bound reservation schema rejects identity spoofing and invalid slots',()=>{
 const R=require('../mobile-reservations'),v={requestId:M.uuid(),date:'2027-01-02',time:'14:00',purpose:'신규 안경'};
 assert.deepEqual(R.validate(v),v);assert.throws(()=>R.validate({...v,customerId:101}));assert.throws(()=>R.validate({...v,store:'다른 지점'}));assert.throws(()=>R.validate({...v,date:'2027-02-30'}));assert.throws(()=>R.validate({...v,time:'14:15'}));
});
test('account-bound reservation availability exposes capacity only and uses selected store/date/time',async()=>{
 const R=require('../mobile-reservations'),c={id:7,store:'성수점'},date='2027-01-02',time='14:00';
 const q=async(sql,args)=>{assert.match(sql,/status<>'예약 취소'/);assert.deepEqual(args,[c.store,date,time]);return [{n:1}]};
 assert.deepEqual(await R.availability(q,c,date,time),{ok:true,date,time,cap:2,remaining:1});
 assert.equal((await R.availability(async()=>[{n:4}],c,date,time)).remaining,0);
 await assert.rejects(R.availability(q,c,'2027-02-30',time),e=>e.status===400);
 await assert.rejects(R.availability(q,c,date,'14:15'),e=>e.status===400);
 const mock=M.demo(),api=M.transport({mock}),p=M.paths;
 await assert.rejects(api(p.availability+'?date='+date+'&time='+time),e=>e.status===401);
 await api(p.login,{});assert.equal((await api(p.availability+'?date='+date+'&time='+time)).remaining,2);
 const b=await api(p.booking,{store:'테스트점',date,time,name:'가상 고객'});
 assert.equal((await api(p.availability+'?date='+date+'&time='+time)).remaining,1);
 mock.cancelBooking(b.booking.id);assert.equal((await api(p.availability+'?date='+date+'&time='+time)).remaining,2);
});
// Validate mobile-specific boundary checks without a database.
test('mobile care rejects unknown products, spoofed A/S and invalid follow-up responses',async()=>{
 const Care=require('../mobile-care'),c={id:1,store:'test'},never=async()=>{throw Error('unexpected SQL')};
 await assert.rejects(Care.favorite(never,c,{sku:'missing',saved:true},[{sku:'known'}]),e=>e.status===400);
 await assert.rejects(Care.openCase(never,c,{requestId:'invalid',pair:4,reason:'피팅 조정'}),e=>e.status===400);
 await assert.rejects(Care.openCase(async()=>[],c,{requestId:'85a0e0a0-a000-4000-8000-a00000000000',pair:4,reason:'피팅 조정'}),e=>e.status===403);
 await assert.rejects(Care.respond(never,c,{id:1,comfort:'편함',issues:['흘러내림']},['흘러내림']),e=>e.status===400);
});
test('mobile A/S cannot skip required visit guidance or close without a cause and action',async()=>{
 const Care=require('../mobile-care'),c={id:1,store:'test'},q=async()=>[{id:2,status:'열림',mobile_stage:'접수'}];
 await assert.rejects(Care.progress(q,c,{id:2,stage:'완료',cause:'피팅',action:'조정'},['피팅']),e=>e.status===409);
 await assert.rejects(Care.progress(q,c,{id:2,stage:'완료',cause:'',action:''},['피팅']),e=>e.status===400);
});
test('consumer 0.6 catalogue, dimensions, estimates and account-scoped pickup demo',async()=>{
 const Q=require('../public/assets/consumer-catalog'),M=require('../public/assets/mobile-core'),shop=require('../mobile-shop');
 assert.equal(Q.size(142,143),'F2 × T2');
 const catalog=Q.sampleCatalog(),estimate=Q.estimate(catalog,[{sku:'CL-M',qty:1},{sku:'X1',qty:1}]);
 assert.equal(estimate.reduce((n,x)=>n+x.total,0),309000);
 const id='a9f482ae-0ba8-44e7-8683-030be992077c',req={requestId:id,date:'2027-01-02',items:[{sku:'CL-M',qty:1}],pair:null};
 assert.equal(shop.normalize(req,catalog).items[0].sku,'CL-M');
 assert.throws(()=>shop.normalize({...req,customerId:9},catalog));
 assert.throws(()=>shop.normalize({...req,items:[{sku:'CL-M',qty:6}]},catalog));
 assert.throws(()=>shop.normalize({...req,items:[{sku:'CL-M',qty:1},{sku:'CL-M',qty:1}]},catalog));
 const mock=M.demo();await mock.request(M.paths.login,{});
 const products=(await mock.request(M.paths.catalog)).catalog;
 assert.ok(products.length>30);
 assert.ok((await mock.request(M.paths.frameMatch,{face:142,temple:143,pd:63.5})).items.length);
 const a=await mock.request(M.paths.pickups,req),b=await mock.request(M.paths.pickups,req);
 assert.equal(a.pickup.id,b.pickup.id);
 await assert.rejects(mock.request(M.paths.staffPickups));
 await mock.request(M.paths.staffLogin,{});
 assert.equal((await mock.request(M.paths.staffPickups)).pickups[0].id,a.pickup.id);
 await mock.request(M.paths.cancelPickup,{id:a.pickup.id});
 assert.equal((await mock.request(M.paths.me)).pickups[0].status,'취소');
});
test('PRO consultation transitions are distinct from workorders and overview is store scoped',async()=>{
 const shop=require('../mobile-shop'),pro=require('../mobile-pro'),mock=M.demo();
 assert.equal(shop.nextConsultation('상담 접수','상담 확인'),'상담 확인');
 assert.equal(shop.nextConsultation('상담 확인','상담 완료'),'상담 완료');
 assert.throws(()=>shop.nextConsultation('상담 접수','상담 완료'));
 assert.throws(()=>shop.nextConsultation('상담 확인','가공 중'));
 assert.throws(()=>shop.nextConsultation('취소','상담 확인'));
 assert.deepEqual(pro.dates('2027-01-02'),{date:'2027-01-02',from:'2027-01-01'});
 assert.throws(()=>pro.dates('2027-02-30'));
 await mock.request(M.paths.login,{});
 const a=await mock.request(M.paths.pickups,{requestId:M.uuid(),date:'2027-01-02',items:[{sku:'CL-M',qty:1}],pair:null});
 assert.equal(a.pickup.status,'상담 접수');
 await assert.rejects(mock.request(M.paths.proOverview));
 await mock.request(M.paths.staffLogin,{});
 let o=await mock.request(M.paths.proOverview+'?date=2027-01-02');assert.ok(o.sales.total>=0);assert.equal(o.pickups[0].id,a.pickup.id);
 await assert.rejects(mock.request(M.paths.progressPickup,{id:a.pickup.id,status:'상담 완료'}));
 await mock.request(M.paths.progressPickup,{id:a.pickup.id,status:'상담 확인'});
 await mock.request(M.paths.progressPickup,{id:a.pickup.id,status:'상담 완료'});
 assert.equal((await mock.request(M.paths.me)).pickups[0].status,'상담 완료');
 assert.equal(mock.operations().order,null);
 await assert.rejects(mock.request(M.paths.cancelPickup,{id:a.pickup.id}));
 const scopes=[];
 const q=async(sql,params)=>{scopes.push(params[0]);return []};
 const db={salesSummary:async(store)=>{scopes.push(store);return {total:0,byCat:{}}},restockSuggest:async(store)=>{scopes.push(store);return []},listNotices:async(store)=>{scopes.push(store);return []}};
 o=await pro.overview(q,'성수점','2027-01-02',db);assert.ok(scopes.length===7&&scopes.every(x=>x==='성수점'));assert.equal(o.monthNet,0);
});

test('desk entry resolver rejects mismatched source and never looks up a recent order',async()=>{
 const pro=require('../mobile-pro'),c={id:17,store:'test'},calls=[];
 const q=async(sql,params)=>{calls.push({sql,params});return [{id:3,mobile_pair_id:12}]};
 for(const kind of ['booking','pickup','quote']){
  const v=await pro.entry(q,c,kind,3);assert.equal(v.kind,kind);assert.equal(v.customerId,17);assert.deepEqual(calls.at(-1).params,[3,17,'test']);assert.match(calls.at(-1).sql,/customer_id=\$2 AND store=\$3/);assert.ok(!calls.at(-1).sql.includes('workorders'));
  const hint=M.makeResume({scope:'staff',page:'workflow',customer:17,order:'new',followup:{kind,id:3}},1000);assert.deepEqual(M.readResume(JSON.stringify(hint),'staff',2000).followup,{kind,id:3});
 }
 await assert.rejects(pro.entry(async()=>[],c,'booking',3),e=>e.status===403);
 await assert.rejects(pro.entry(q,c,'constructor',3),e=>e.status===400);
 await assert.rejects(pro.entry(q,c,'booking',0),e=>e.status===400);
});
test('customer and staff use exactly the same persisted order progress projection',async()=>{
 const R=require('../mobile-reservations'),pro=require('../mobile-pro'),calls=[];
 const q=async(sql,params)=>{calls.push({sql,params});return []};
 await R.listOrders(q,{id:7,store:'성수점'});await pro.workorders(q,'성수점');
 assert.ok(calls[0].sql.includes(R.orderProgressSQL+' AS status'));
 assert.ok(calls[1].sql.includes(R.orderProgressSQL+' AS progress'));
 assert.deepEqual(calls[0].params,[7,'성수점']);assert.deepEqual(calls[1].params,['성수점']);
 assert.match(calls[1].sql,/c\.store=w\.store/);assert.match(calls[1].sql,/v\.required/);
 assert.match(R.orderProgressSQL,/b\.customer_id=w\.customer_id AND b\.store=w\.store AND b\.order_id=w\.id AND b\.pair_id IS NULL/);
 assert.match(R.orderProgressSQL,/f\.customer_id=w\.customer_id AND f\.store=w\.store AND f\.workorder_id=w\.id/);
});
test('quote reverse selection and customer progress use persisted explicit references only',async()=>{
 const R=require('../mobile-reservations'),J=require('../public/assets/customer-journey'),ref={id:7,no:'Q-SYN',reviewed:true},orders=[{id:1,calc:{master:{sourceQuote:ref}}},{id:2,calc:{master:{sourceQuote:{...ref,id:8}}}},{id:3,calc:{master:{sourceQuote:{...ref,reviewed:false}}}},{id:4}];
 assert.deepEqual(J.quoteOrders({orders},7).map(x=>x.id),[1]);assert.deepEqual(J.quoteOrders({orders},9),[]);assert.deepEqual(J.quoteOrders(null,7),[]);
 assert.equal(R.customerOrderDisplay('가공 지시서 발행','검토용'),'상품·가공 검토 중');assert.equal(R.customerOrderDisplay('가공 지시서 발행','가공 중'),'가공 중');assert.equal(R.customerOrderDisplay('가공 지시서 발행','가공 완료'),'가공 완료 · 피팅 대기');assert.equal(R.customerOrderDisplay('피팅 기록','가공 중'),'피팅 기록');assert.equal(R.customerOrderDisplay('인도 완료','검토용'),'인도 완료');assert.equal(R.customerOrderDisplay('가공 지시서 발행','constructor'),'진행 확인 필요');
 const result=await R.listOrders(async(sql,params)=>{assert.deepEqual(params,[17,'test']);assert.match(sql,/mo\.customer_id=w\.customer_id AND mo\.store=w\.store/);assert.match(sql,/src\.customer_id=w\.customer_id AND src\.store=w\.store/);return [{id:1,status:'가공 지시서 발행',work_status:'검토용',quoteRef:{id:7,no:'Q-SYN'}}]}, {id:17,store:'test'});assert.deepEqual(result,[{id:1,status:'가공 지시서 발행',displayStatus:'상품·가공 검토 중',quoteRef:{id:7,no:'Q-SYN'}}]);
});
test('mobile quote projection exposes only the customer-owned original quote identifier when requested',async()=>{
 const db=require('../db'),q=async(sql,params)=>{assert.deepEqual(params,[17]);return [{id:123,no:'Q-SYN',store:'test',created_at:'2027-01-02',status:'발행',items:'[]',created_by:'internal'}]};
 const legacy=await db.quotesForCustomer(17,q),mobile=await db.quotesForCustomer(17,q,true);assert.equal(Object.hasOwn(legacy[0],'id'),false);assert.equal(mobile[0].id,123);assert.equal(Object.hasOwn(mobile[0],'created_by'),false);
});
test('visit completion requires arrival and never creates an order or payment',async()=>{
 const R=require('../mobile-reservations'),c={id:11,store:'성수점'},calls=[];
 let status='예약 접수';const q=async(sql,params)=>{calls.push({sql,params});if(sql.startsWith('UPDATE'))status='방문 완료';return [{id:7,status}]};
 await assert.rejects(R.completeVisit(q,c,{id:7}),e=>e.status===409);assert.equal(calls.length,1);
 assert.deepEqual(calls[0].params,[7,11,'성수점']);status='매장 방문';
 assert.equal((await R.completeVisit(q,c,{id:7})).booking.status,'방문 완료');
 const updates=()=>calls.filter(x=>x.sql.startsWith('UPDATE')).length;assert.equal(updates(),1);
 assert.equal((await R.completeVisit(q,c,{id:7})).booking.status,'방문 완료');assert.equal(updates(),1);
 assert.ok(calls.every(x=>!(/workorders|sales|fit_results/.test(x.sql))));
 await assert.rejects(R.completeVisit(async()=>[],c,{id:7}),e=>e.status===403);
 const mock=M.demo(),api=M.transport({mock}),p=M.paths;
 await api(p.login,{});const b=await api(p.booking,{store:'테스트점',date:'2027-01-02',time:'14:00',name:'가상 고객'});
 assert.throws(()=>mock.finishBooking(b.booking.id));await api(p.staffLogin,{});assert.throws(()=>mock.finishBooking(b.booking.id));mock.checkin(b.booking.id);mock.finishBooking(b.booking.id);assert.equal((await api(p.me)).demoBookings[0].status,'방문 완료');
});


test('native pilot connection requires a matching isolated database proof',async()=>{
 const {verifyPilotConnection}=require('../mobile/pilot-connection'),origin='https://pilot.example.test',fingerprint='a'.repeat(64);
 const target=origin+'/api/mobile/pilot-status',proof={ok:true,contract:'BV-MOBILE-PILOT-1',instanceFingerprint:fingerprint};
 const r=(changes={})=>({status:200,ok:true,url:target,redirected:false,json:async()=>proof,...changes});
 assert.equal(await verifyPilotConnection(origin,fingerprint,{fetcher:async(url,options)=>{
  assert.equal(url,target);assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');return r();
 }}),true);
 for(const fake of [r({status:404,ok:false}),r({url:'https://wrong.example.test/api/mobile/pilot-status'}),r({redirected:true}),r({json:async()=>({...proof,instanceFingerprint:'b'.repeat(64)})}),r({json:async()=>({...proof,contract:'old'})}),r({json:async()=>({...proof,extra:'unexpected'})})]){
  await assert.rejects(verifyPilotConnection(origin,fingerprint,{fetcher:async()=>fake}));
 }
 for(const bad of ['http://pilot.example.test','https://bettervision-os-production.up.railway.app','https://pilot.example.test/path','https://user@pilot.example.test']){
  await assert.rejects(verifyPilotConnection(bad,fingerprint,{fetcher:()=>assert.fail('invalid origin contacted')}));
 }
 await assert.rejects(verifyPilotConnection(origin,'',{fetcher:()=>assert.fail('unconfigured instance contacted')}));
 await assert.rejects(verifyPilotConnection(origin,fingerprint,{timeoutMs:5,fetcher:()=>new Promise(()=>{})}),/timeout/);
 const controller=new AbortController();const pending=verifyPilotConnection(origin,fingerprint,{signal:controller.signal,fetcher:()=>new Promise(()=>{})});controller.abort();
 await assert.rejects(pending,/cancelled/);
});

test('PRO customer projection is store-scoped and uses only the latest required consent',async()=>{
 const pro=require('../mobile-pro'),row={id:7,name:'Synthetic',tail:'0000'},calls=[];
 const result=await pro.customers(async(sql,args)=>{calls.push({sql,args});return [row]},'test-store');
 assert.deepEqual(result,{ok:true,store:'test-store',customers:[row]});
 assert.equal(calls.length,1);assert.deepEqual(calls[0].args,['test-store']);
 assert.match(calls[0].sql,/SELECT c\.id,c\.name,right\(/);
 assert.match(calls[0].sql,/customer_id=c\.id ORDER BY id DESC LIMIT 1\) v ON v\.required/);
 assert.match(calls[0].sql,/WHERE c\.store=\$1/);
});

test('native build pins the intended instance only in isolated live mode',()=>{
 const {spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
 const run=(url,id,role='customer')=>spawnSync(process.execPath,['-e',"console.log(JSON.stringify(require('./mobile/app.config.js').expo.extra))"],{cwd:require('node:path').resolve(__dirname,'..'),encoding:'utf8',env:{...process.env,BV_ROLE:role,BV_PILOT_URL:url,BV_PILOT_INSTANCE_ID:id}});
 const id='12345678-1234-1234-1234-123456789abc';
 let a=run('','','store');assert.equal(a.status,0,a.stderr);assert.deepEqual(JSON.parse(a.stdout),{role:'store',pilot:'',pilotFingerprint:'',mode:'demo'});
 a=run('https://pilot.example.test',id);assert.equal(a.status,0,a.stderr);assert.deepEqual(JSON.parse(a.stdout),{role:'customer',pilot:'https://pilot.example.test',pilotFingerprint:createHash('sha256').update(id).digest('hex'),mode:'pilot'});assert.ok(!a.stdout.includes(id));
 assert.notEqual(run('https://pilot.example.test','').status,0);
 assert.notEqual(run('https://bettervision-os-production.up.railway.app',id).status,0);
});


test('explicit native build mode fails closed rather than silently falling back to demo',()=>{
 const {spawnSync}=require('node:child_process');
 const id='12345678-1234-1234-1234-123456789abc';
 const run=(mode,url,marker)=>spawnSync(process.execPath,['-e',"console.log(JSON.stringify(require('./mobile/app.config.js').expo))"],{cwd:require('node:path').resolve(__dirname,'..'),encoding:'utf8',env:{...process.env,BV_ROLE:'customer',BV_BUILD_MODE:mode,BV_PILOT_URL:url,BV_PILOT_INSTANCE_ID:marker}});
 for(const args of [['pilot','',''],['pilot','https://pilot.example.test',''],['demo','https://pilot.example.test',id],['demo','',id],['','',id],['unknown','','']])assert.notEqual(run(...args).status,0,args.join(','));
 const demo=run('demo','','');assert.equal(demo.status,0,demo.stderr);assert.equal(JSON.parse(demo.stdout).extra.mode,'demo');
 const pilot=run('pilot','https://pilot.example.test',id);assert.equal(pilot.status,0,pilot.stderr);
 const cfg=JSON.parse(pilot.stdout);assert.equal(cfg.extra.mode,'pilot');assert.equal(cfg.version,'0.50.0');assert.ok(!pilot.stdout.includes(id));
});
test('explicit pinned pilot release uses the public fingerprint and refuses override or demo use',()=>{
 const {spawnSync}=require('node:child_process'),release=require('../mobile/pilot-release.json'),cwd=require('node:path').resolve(__dirname,'..');
 const run=(mode,flag,url='',id='',role='store')=>spawnSync(process.execPath,['-e',"console.log(JSON.stringify(require('./mobile/app.config.js').expo))"],{cwd,encoding:'utf8',env:{...process.env,BV_ROLE:role,BV_BUILD_MODE:mode,BV_PILOT_RELEASE:flag,BV_PILOT_URL:url,BV_PILOT_INSTANCE_ID:id}});
 for(const role of ['customer','store']){
  const a=run('pilot','1','','',role);assert.equal(a.status,0,a.stderr);
  const e=JSON.parse(a.stdout);assert.equal(e.version,release.version);assert.deepEqual(e.extra,{role,pilot:release.origin,pilotFingerprint:release.instanceFingerprint,mode:'pilot'});assert.equal(e.ios.bundleIdentifier,role==='store'?'com.bettervision.pro':'com.bettervision.customer');
 }
 for(const a of [run('demo','1'),run('','1'),run('pilot','1','https://other.example.test'),run('pilot','1','','11111111-1111-4111-8111-111111111111'),run('pilot','true')])assert.notEqual(a.status,0);
 const d=run('demo','0');assert.equal(d.status,0,d.stderr);assert.equal(JSON.parse(d.stdout).extra.pilot,'');
});
test('native build preflight checks both role identity and live pilot proof before compiling',async()=>{
 const {verifyBuild}=require('../mobile/scripts/verify-build.cjs');
 const origin='https://isolated.example.test',fingerprint='c'.repeat(64);
 for(const role of ['customer','store']){
  const bundleId=role==='store'?'com.bettervision.pro':'com.bettervision.customer';
  const cfg={version:'0.50.0',ios:{bundleIdentifier:bundleId},android:{package:bundleId},extra:{role,mode:'demo',pilot:'',pilotFingerprint:''}};
  assert.deepEqual(await verifyBuild(cfg,{fetcher:()=>assert.fail('demo made network request')}),{role,mode:'demo',version:'0.50.0',bundleId});
  await assert.rejects(verifyBuild({...cfg,extra:{...cfg.extra,pilot:origin}}),/Demo contains/);
  await assert.rejects(verifyBuild({...cfg,android:{package:'wrong'}}),/bundle identity/);
  const live={...cfg,extra:{...cfg.extra,mode:'pilot',pilot:origin,pilotFingerprint:fingerprint}};
  const fake=(marker)=>async url=>({ok:true,status:200,url,redirected:false,json:async()=>({ok:true,contract:'BV-MOBILE-PILOT-1',instanceFingerprint:marker})});
  assert.equal((await verifyBuild(live,{fetcher:fake(fingerprint)})).mode,'pilot');
  await assert.rejects(verifyBuild(live,{fetcher:fake('b'.repeat(64))}),/mismatch/);
  await assert.rejects(verifyBuild({...cfg,extra:{...cfg.extra,mode:'pilot'}}));
 }
});

test('native pilot gate works when the runtime has no browser URL getters',async()=>{
 const {verifyPilotConnection,isPilotOrigin,pilotPath,pilotErrorCode}=require('../mobile/pilot-connection');
 const origin='https://pilot.example.test',fingerprint='a'.repeat(64),target=origin+'/api/mobile/pilot-status';
 const proof={ok:true,contract:'BV-MOBILE-PILOT-1',instanceFingerprint:fingerprint};
 const response=(overrides={})=>({status:200,ok:true,url:target,redirected:false,json:async()=>proof,...overrides});
 assert.equal(isPilotOrigin(origin),true);
 for(const bad of ['https://pilot.example.test/','https://pilot.example.test:443','https://pilot.example.test:99999','https://pilot.example.test.','https://pilot.example.test@evil.example','https://bettervision-os-production.up.railway.app:8443','https://pilot.example.test\\n','https://PILOT.example.test','https://pilot..example.test'])assert.equal(isPilotOrigin(bad),false,bad);
 assert.equal(isPilotOrigin('https://pilot.example.test:8443'),true);
 assert.equal(pilotPath(origin,origin+'/mobile.html?role=customer#home'),'/mobile.html');
 for(const bad of [origin+'.evil.test/mobile.html',origin+'@evil.test/mobile.html',origin+'\\\\evil.test/mobile.html','https://bettervision-os-production.up.railway.app/mobile.html',origin+'/%2fmobile.html',origin+'/../mobile.html',origin+'/mobile.html\\n','javascript:alert(1)'])assert.equal(pilotPath(origin,bad),null,bad);
 const previous=global.URL;
 global.URL=class {constructor(){throw Error('partial native URL implementation')}};
 try{assert.equal(await verifyPilotConnection(origin,fingerprint,{fetcher:async()=>response()}),true)}
 finally{global.URL=previous}
 for(const [code,fetcher] of [
 ['P02',async()=>{throw Error('network')}],['P03',async()=>response({ok:false,status:503})],
 ['P04',async()=>response({url:''})],['P04',async()=>response({redirected:true})],
 ['P05',async()=>response({json:async()=>({ok:true})})],['P06',async()=>response({json:async()=>({...proof,instanceFingerprint:'b'.repeat(64)})})]
 ])await assert.rejects(verifyPilotConnection(origin,fingerprint,{fetcher}),e=>pilotErrorCode(e)===code);
 assert.equal(pilotErrorCode(Error('arbitrary detail')),'P00');
});

test('independent browser verifier preserves exact status URL, no redirect, nonce and fingerprint',()=>{
 const {proofTarget,acceptBrowserProof,browserProofScript}=require('../mobile/pilot-browser-proof');
 const {pilotErrorCode}=require('../mobile/pilot-connection');
 const origin='https://pilot.example.test',fingerprint='a'.repeat(64),nonce='test-nonce',target=proofTarget(origin);
 const proof={ok:true,contract:'BV-MOBILE-PILOT-1',instanceFingerprint:fingerprint};
 const packet={ok:true,status:200,url:target,redirected:false,proof};
 const ev=(p=packet,n=nonce,url=target)=>({url,data:JSON.stringify({nonce:n,packet:p})});
 assert.equal(acceptBrowserProof(origin,fingerprint,nonce,ev()),true);
 for(const [code,event] of [['P04',ev(packet,nonce,'https://wrong.example.test')],['P05',ev(packet,'stale')],['P04',ev({...packet,url:''})],['P04',ev({...packet,redirected:true})],['P04',ev({...packet,redirected:undefined})],['P03',ev({...packet,status:503})],['P06',ev({...packet,proof:{...proof,instanceFingerprint:'b'.repeat(64)}})],['P05',ev({...packet,proof:{...proof,extra:true}})]])
  assert.throws(()=>acceptBrowserProof(origin,fingerprint,nonce,event),e=>pilotErrorCode(e)===code);
 assert.throws(()=>proofTarget('https://bettervision-os-production.up.railway.app'),e=>pilotErrorCode(e)==='P01');
 assert.match(browserProofScript(target,nonce),/redirect:'error'/);
 assert.match(browserProofScript(target,nonce),/credentials:'omit'/);
});
test('browser proof script uses independent standard fetch and sends exact response metadata',async()=>{
 const {browserProofScript,acceptBrowserProof}=require('../mobile/pilot-browser-proof');
 const origin='https://pilot.example.test',fingerprint='a'.repeat(64),target=origin+'/api/mobile/pilot-status',nonce='fixture';
 const proof={ok:true,contract:'BV-MOBILE-PILOT-1',instanceFingerprint:fingerprint};
 const sent=[];
 const ctx={window:{location:{href:target},ReactNativeWebView:{postMessage:data=>sent.push(data)}},AbortController,setTimeout,clearTimeout,
  fetch:async(url,opts)=>{assert.equal(url,target);assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');return {status:200,ok:true,url:target,redirected:false,json:async()=>proof}}};
 vm.runInNewContext(browserProofScript(target,nonce),ctx);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(sent.length,1);
 assert.equal(acceptBrowserProof(origin,fingerprint,nonce,{url:target,data:sent[0]}),true);
 vm.runInNewContext(browserProofScript(target,nonce),ctx);await new Promise(resolve=>setImmediate(resolve));assert.equal(sent.length,1);
 ctx.window.location.href='https://wrong.example.test';vm.runInNewContext(browserProofScript(target,'other'),ctx);
 assert.equal(JSON.parse(sent[1]).code,'P04');
});

test('compact chart range respects native pixel density and viewport at measured distance',()=>{
 const c={widthMm:52.9,heightMm:52.9,distanceCm:200,dpr:1,luminance:null};
 const levels=C.renderableLevels(c,600,400);
 assert.ok(levels.includes(5));assert.ok(!levels.includes(0));
 assert.ok(C.renderableLevels({...c,dpr:2},600,400).includes(0));
 assert.ok(C.renderableLevels({...c,distanceCm:150},600,400)[0]>=levels[0]);
 assert.ok(C.renderableLevels(c,100,100).length<levels.length);
});



test('guest front candidates use only actual registered modular frames; no PD or temple input',()=>{
 const Q=require('../public/assets/consumer-catalog');const list=Q.sampleCatalog();
 assert.deepEqual(Q.frontCandidates(142,list,Q.specs).items.map(x=>x.sku),['CL-M','WD-M','SL-M','RD-M']);
 assert.equal(Q.frontCandidates(134,list,Q.specs).front,'F1');assert.equal(Q.frontCandidates(144.1,list,Q.specs).front,'F3');
 assert.equal(Q.frontCandidates(142,list,{}).items.length,0);assert.throws(()=>Q.frontCandidates(119,list,Q.specs));
});

test('staff photo reference is numeric-only, explicitly marked as nonclinical',()=>{
 const r={format:'BV-FACE-REF-1',widthMm:141.2,method:'ruler',basis:'marked',pdMm:null,leftMm:null,rightMm:null};
 assert.deepEqual(M.normalizeFaceRef(r),r);
 for(const bad of [{...r,widthMm:0},{...r,widthMm:141.234},{...r,pdMm:'63'},{...r,leftMm:Infinity},{...r,raw:'data:image/png'},{...r,format:'BV-FIT-1'}])assert.throws(()=>M.normalizeFaceRef(bad));
});

test('shared photo v2 keeps optional image-side and nose values numeric and never treats them as clinical',()=>{
 const r={format:'BV-FACE-REF-2',widthMm:141.2,method:'ruler',basis:'marked',pdMm:null,leftMm:82.4,rightMm:88.2,imageLeftMm:69.1,imageRightMm:72.1,noseWidthMm:23.5};
 assert.deepEqual(M.normalizeFaceRef(r),r);
 assert.deepEqual(M.normalizeFaceRef({...r,imageLeftMm:null,imageRightMm:null}),{...r,imageLeftMm:null,imageRightMm:null});
 for(const bad of [{...r,method:'iris'},{...r,imageRightMm:null},{...r,imageLeftMm:10,imageRightMm:131.2},{...r,imageLeftMm:70.7},{...r,noseWidthMm:66},{...r,imageLeftMm:null,imageRightMm:null,noseWidthMm:null},{...r,templeMm:145},{...r,noseWidthMm:'23.5'}])assert.throws(()=>M.normalizeFaceRef(bad));
 const Q=require('../public/assets/consumer-catalog');assert.deepEqual(Q.frontGroup(141.2),{face:141.2,front:'F2',size:'M'});assert.equal(Q.frontGroup(134).size,'S');assert.equal(Q.frontGroup(144.1).size,'L');assert.throws(()=>Q.frontGroup(155.1));
});
