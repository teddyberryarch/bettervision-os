'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const core=require('../public/assets/refraction-core.js');
const {api,access}=require('../optical-visits.js');
const {Readable}=require('node:stream');
const csv='EYE,SPH,CYL,AXIS\nL,0,0,\nR,-1.25,-0.75,180';
const fit={format:'BV-FIT-1',samples:12,gapMM:64,rangeMM:1,distanceMM:389,width8MM:144,width14MM:142,relief8MM:8,relief14MM:9};
const staff={role:'store',store:'A',username:'test'};
const pairCore=require('../public/assets/eyewear-core');
const blank=keys=>Object.fromEntries(keys.map(k=>[k,null]));
const measure=(v={})=>({...blank(pairCore.measureFields),...v});
const geometry=(v={})=>({...blank(pairCore.frameFields),...v});
function input(){return {requestId:crypto.randomUUID(),consentId:1,reviewed:true,record:{depth:fit,objective:core.csv(csv),source:'csv',subjective:null,final:null,ADD:null}}}
test('CSV order, zero sphere, empty cylinder axis and malformed fields',()=>{
 assert.deepEqual(core.csv('\uFEFF'+csv),{L:{S:0,C:0,A:null},R:{S:-1.25,C:-.75,A:180}});
 for(const s of [csv+',name',csv.replace('L,','R,'),csv.replace('180','181'),csv.replace('180',''),csv.replace('180','5.5'),csv.replace('0,0,',',0,'),csv.replace('-1.25','1x'),csv.replace('-0.75','')])assert.throws(()=>core.csv(s))
});
test('Strict BV-FIT-1 envelope. No files, ID fields, fabricated defaults or unsigned final records',()=>{
 const r=input();assert.deepEqual(core.request(r),r);
 for(const d of [{...fit,photo:'file'},{...fit,samples:11},{...fit,distanceMM:123},{...fit,rangeMM:-1},{...fit,gapMM:'64'}])assert.throws(()=>core.depth(d));
 for(const v of [{...r,customer:9},{...r,reviewed:false},{...r,consentId:0},{...r,record:{...r.record,final:core.csv(csv)}}])assert.throws(()=>core.request(v))
});
async function submit(user,db,active,body=input(),site='same-origin',suffix=''){
 const req=Readable.from([JSON.stringify(body)]);req.method='POST';req.headers={'content-type':'application/json','x-bv-visit':'1','sec-fetch-site':site};
 const res={writeHead(code,headers){this.code=code;assert.match(headers['Cache-Control'],/no-store/)},end(data){this.data=JSON.parse(data)}};
 await api(req,res,new URL('https://example.test/api/optical-visits/1'+suffix),user,db,active);return res
}
test('Demo, missing auth, HQ, DB outage, cross-site and unexpected data fail closed',async()=>{
 for(const [code,...args] of [[503,staff,{},false],[401,null,{},true],[403,{role:'hq'},{},true],[503,staff,null,true],[403,staff,{},true,input(),'cross-site'],[400,staff,{},true,{...input(),file:1}]]){
   assert.equal((await submit(...args)).code,code);
 }
});
test('PostgreSQL: one transaction per visit, guarded updates and revocation',{skip:!process.env.BV_TEST_DATABASE},async()=>{
 const {Pool}=require('pg');
 const pool=new Pool({connectionString:process.env.BV_TEST_DATABASE,max:1});
 try{
  await pool.query(`CREATE TEMP TABLE customers(id SERIAL PRIMARY KEY,name text,store text,rx text);
  CREATE TEMP TABLE consents(id SERIAL PRIMARY KEY,customer_id int,required boolean,marketing boolean,version text,source text,created_by text,created_at timestamptz default now());
  CREATE TEMP TABLE vision_exams(id SERIAL PRIMARY KEY,customer_id int,member text,grp text,date text,rx text);
  INSERT INTO customers(name,store,rx) VALUES ('demo','A','unchanged');
  SET search_path=pg_temp`);
  const sql=require('fs').readFileSync(require.resolve('../db.js'),'utf8').match(/INSERT INTO consents[^']+RETURNING id,created_at/)[0];
  const consent=async v=>pool.query(sql,[1,v,false,'test','test','test']);
  await assert.rejects(()=>access(pool,staff,1),{visitStatus:409});await consent(true);
  const w=input();await assert.rejects(()=>access(pool,{...staff,store:'B'},1,w),{visitStatus:403});
  const partial=await submit(staff,pool,true,w);
  assert.equal(partial.code,201);assert.equal(partial.data.receipt.exam_id,null);
  assert.equal((await pool.query('SELECT rx FROM customers')).rows[0].rx,'unchanged');
  const full=input();full.record.final=core.csv(csv);full.record.ADD=0;
  const a=await submit(staff,pool,true,full),b=await submit(staff,pool,true,full);
  assert.equal(a.code,201);assert.equal(a.data.receipt.exam_id,1);assert.deepEqual(a.data.receipt,b.data.receipt);
  const old=await access(pool,staff,1);assert.equal(old.visits.length,2);assert.deepEqual(old.visits[0].record.depth,fit);
  const exams=await pool.query('SELECT rx FROM vision_exams');assert.equal(exams.rows.length,1);assert.equal(JSON.parse(exams.rows[0].rx).depth,undefined);
  full.record.ADD=2;assert.equal((await submit(staff,pool,true,full)).code,409);
  await pool.query('ALTER TABLE bv_optical_visits ADD CONSTRAINT bad CHECK(id < 3)');
  const failed={...full,requestId:crypto.randomUUID()};failed.record.final.R.S=3;
  assert.equal((await submit(staff,pool,true,failed)).code,503);
  assert.equal((await pool.query('SELECT rx FROM customers')).rows[0].rx,'OD -1.25 / OS 0.00');
  assert.equal((await pool.query('SELECT * FROM vision_exams')).rows.length,1);
  await pool.query(`CREATE TEMP TABLE workorders(id int primary key,customer_id int,store text,sku text,frame text,lens text,rx text,created_at timestamptz DEFAULT now());
  CREATE TEMP TABLE fit_results(id int primary key,customer_id int,store text,workorder_id int,frame text,actual text,created_at timestamptz DEFAULT now());
  CREATE TEMP TABLE sales(id int primary key,customer_id int,store text,date text,cat text,qty int,sku text);
  CREATE TEMP TABLE aftercare(id int primary key,customer_id int,store text,sale_date text,due_date text,status text,comfort text,issues text,judge text,done_at timestamptz);
  CREATE TEMP TABLE measurements(id int primary key,customer_id int,store text,provisional boolean,face_width real,ear_depth real,measured_at timestamptz);
  CREATE TEMP TABLE as_cases(id int primary key,customer_id int,store text,aftercare_id int,status text,cause text,action text);
  INSERT INTO workorders SELECT n,CASE WHEN n=3 THEN 2 ELSE 1 END,CASE WHEN n=4 THEN 'B' ELSE 'A' END,'CL-M','M','test',CASE WHEN n=5 THEN '{}' ELSE rx END,now() FROM vision_exams CROSS JOIN generate_series(1,5) n;
  INSERT INTO fit_results VALUES(1,1,'A',1,'M','{"gap":145}'),(2,1,'A',2,'M','{}');
  INSERT INTO sales VALUES (1,1,'A','2026-01-01','테',1,'CL-M');
  INSERT INTO aftercare VALUES(1,1,'A','2026-01-01','2026-01-08','완료','불편','흘러내림','다시 맞춤');
  INSERT INTO as_cases VALUES(1,1,'A',1,'열림',NULL,NULL);
  INSERT INTO measurements VALUES(1,1,'A',true,150,107,now()),(2,1,'A',false,149,107,now());`);
  await pool.query("ALTER TABLE workorders ADD COLUMN calc text");
  await pool.query("UPDATE workorders SET calc=$1 WHERE id=1",[JSON.stringify({spec:{a:53,B:41,dbl:18,temple:145},R:{ed:58.3,pd:31.5},L:{pd:31.5}})]);
  const post=r=>submit(staff,pool,true,r,'same-origin','/eyewear');
  const wrap=record=>({...input(),record});
  const rec={kind:'pair',visit:a.data.receipt.id,order:1,fitting:1,sale:1,care:1,front:'M',temple:'L',pdR:32.1,pdL:31,hR:null,hL:null};
  for(const mod of [{order:3},{order:4},{order:5},{fitting:2},{care:null},{visit:partial.data.receipt.id}]){
    assert.equal((await post(wrap({...rec,...mod}))).code,409);
  }
  const req=wrap(rec),h=await post(req);
  assert.equal(h.code,201);assert.equal(h.data.sizes.length,1);assert.equal(h.data.cases[0].aftercare_id,1);
  assert.equal(h.data.saved,(await post(req)).data.saved);
  assert.equal((await post(wrap(rec))).code,409);
  assert.equal(h.data.orders.find(o=>o.id===1).calc.spec.a,53);
  const previous={kind:'external',method:'manual',label:'기존 검정 뿔테',values:measure({pdR:31,pdL:32}),frame:geometry({A:52,B:40,DBL:18,ED:57})};
  const prevReq=wrap(previous),prev=await post(prevReq);
  assert.equal(prev.code,201);assert.equal(prev.data.pairs.length,1);
  assert.equal((await post(prevReq)).data.saved,prev.data.saved);
  assert.equal((await post({...prevReq,record:rec})).code,409);
  assert.equal((await submit({...staff,store:'B'},pool,true,prevReq,'same-origin','/eyewear')).code,403);
  assert.equal((await post(wrap({...previous,method:'camera'}))).code,400);
  const frame={kind:'frame',method:'manual',pair:h.data.saved,frame:geometry({A:54,B:41,DBL:18,ED:60,frontWidth:150,hingeGap:140,templeLength:150,faceWidth:146,templeWidth:139})};
  assert.equal((await post(wrap({...frame,pair:999}))).code,409);
  assert.equal((await post(wrap(frame))).code,201);
  const adjustment={kind:'adjustment',method:'manual',pair:h.data.saved,issue:'흘러내림',action:'코받침 조정',result:'해소',before:measure({vdR:14,vdL:14}),after:measure({vdR:12,vdL:12})};
  const adj=await post(wrap(adjustment));assert.equal(adj.code,201);
  assert.equal(adj.data.observations.length,3);
  assert.equal(adj.data.observations[0].record.after.vdR,12);
  assert.equal(adj.data.pairs[0].record.pdR,32.1);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM workorders')).rows[0].n,5);
  const check={kind:'check',pair:h.data.saved,stage:'30',issue:'흘러내림',action:'코받침 조정',result:'해소'};
  assert.equal((await post(wrap(check))).code,409);
  await pool.query("UPDATE bv_eyewear SET created_at=now()-interval '40 days'");
  const due=()=>require('../eyewear').due(pool,staff);
  assert.deepEqual((await due()).map(x=>x.stage),[30]);
  assert.equal((await post(wrap({...check,stage:'7'}))).code,409);
  const result=await post(wrap(check));assert.equal(result.code,201);
  assert.equal(result.data.pairs[0].checks[0].record.result,'해소');
  assert.equal((await post(wrap(check))).code,409);
  assert.equal((await due()).length,0);
  const ext=wrap({...rec,order:2,sale:null,fitting:null,care:null});
  assert.equal((await post(ext)).code,201);
  await pool.query("UPDATE bv_eyewear SET created_at=now()-interval '40 days'");
  assert.deepEqual((await due()).map(x=>x.stage),[7,30]);
  const outcomes=async(user,enabled=true,path='outcomes')=>{
    const res={writeHead(n){this.code=n},end(s){this.data=JSON.parse(s)}};
    await api({method:'GET'},res,new URL('https://demo.test/api/optical-visits/'+path),user,pool,enabled);return res
  };
  const hq={role:'hq',username:'hq'};
  assert.equal((await outcomes(staff)).code,403);
  assert.equal((await outcomes(null)).code,401);
  assert.equal((await outcomes(null,false)).data.demo,true);
  assert.deepEqual((await outcomes(hq)).data.items,[]);
  await pool.query(`INSERT INTO customers(name,store) SELECT 'fiction','A' FROM generate_series(2,5);
    INSERT INTO consents(customer_id,required) SELECT n,true FROM generate_series(2,5) n;
    INSERT INTO workorders(id,customer_id,store,sku,frame,lens,rx) SELECT 100+n,n,'A','CL-M','M','sample','{}' FROM generate_series(2,5) n;
    INSERT INTO bv_eyewear(request_id,customer_id,store,staff,consent_id,order_id,visit_id,record)
      SELECT md5('sim'||n)::uuid,n,'A','test',n,100+n,1,'{"front":"M","temple":"L"}' FROM generate_series(2,5) n;
    INSERT INTO bv_eyewear(request_id,customer_id,store,staff,consent_id,pair_id,stage,record)
      SELECT md5('test'||id)::uuid,customer_id,store,staff,consent_id,id,'30','{"issue":"편함","action":"조정 없음"}' FROM bv_eyewear WHERE order_id>100`);
  const report=await outcomes(hq);
  assert.equal(report.code,200);assert.deepEqual(report.data.items,[{sku:'CL-M',front:'M',temple:'L',delivered:6,responses:5,issues:1,adjustments:1,replies30:5,comfortable30:4}]);
  assert.equal((await outcomes(staff,true,'quality')).code,403);
  const quality=await outcomes(hq,true,'quality');
  assert.equal(quality.code,200);
  assert.deepEqual(quality.data.items,[{store:'A',delivered:6,fit_linked:1,frame_measured:1,due7:2,answered7:1,due30:2,answered30:1,measured_adjustments:1,resolved:null}]);
  await consent(false);assert.deepEqual((await outcomes(hq,true,'quality')).data.items,[]);
  assert.equal((await post(prevReq)).code,409);
  assert.deepEqual((await outcomes(hq)).data.items,[]);assert.equal((await due()).length,0);assert.equal((await post(req)).code,409);assert.equal((await submit(staff,pool,true,input())).code,409);
 }finally{await pool.end()}
});
test('Delivery requires separate sizes, bilateral manual measurements and structured reviews',()=>{
 const p=require('../public/assets/eyewear-core');
 const rec={kind:'pair',visit:1,order:1,fitting:null,sale:null,care:null,front:'S',temple:'L',pdR:32.1,pdL:31,hR:null,hL:null};
 const verify=record=>p.request({...input(),record});
 assert.equal(verify(rec).record.temple,'L');
 for(const patch of [{pdR:null},{front:'XL'},{hL:2},{face:'x'},{sale:-1}])assert.throws(()=>verify({...rec,...patch}));
 assert.throws(()=>verify({kind:'check',pair:1,stage:'7',issue:'편함',action:'귀 굽힘 조정',result:'해소'}));
 assert.equal(p.plus('2026-12-24',30),'2027-01-23')
});
test('TrueDepth two-point fields and export adapters',()=>{
 const d={...fit,format:'BV-FIT-2',landmarks:{leftEar:81,rightEar:79.2,temples:143,nose:18}};
 assert.deepEqual(core.depth(d),d);
 for(const landmarks of [{},{nose:null},{rightEar:999},{image:'blob'},{nose:0}])assert.throws(()=>core.depth({...d,landmarks}));
 for(const sep of [',',';','\t']){
  const s='축;구면;눈;원주\n180°;−1.25;OD;-0.75\n;0;OS;0'.replaceAll(';',sep);
  assert.deepEqual(core.csv(s),core.csv(csv))
 }
 assert.throws(()=>core.csv('EYE;SPH;CYL;AXIS\nR;0;0;\nOD;0;0;'))
});
test('Fitting fields and same-product prior comfort without cross-product fallback',()=>{
 const e=require('../public/assets/eyewear-core');
 const rec={kind:'pair',visit:1,order:1,fitting:null,sale:null,care:null,front:'S',temple:'L',pdR:32,pdL:31,hR:18,hL:19,optics:{vdR:12,vdL:12,panto:-5,wrap:7}};
 assert.equal(e.request({...input(),record:rec}).record.optics.wrap,7);
 for(const bad of [{vdL:null},{panto:'5'},{wrap:999},{auto:1}])assert.throws(()=>e.request({...input(),record:{...rec,optics:{...rec.optics,...bad}}}));
 const checks=[{day:'2026-12-01',record:{stage:'30',issue:'편함'}}];
 const order={id:1,sku:'CL-M'},data={cares:[],orders:[order],pairs:[{record:rec,checks}]};
 assert.match(e.shortlist(data,order,rec),/먼저 시착/);assert.equal(e.shortlist(data,{sku:'Y1'},rec),'');
 checks.unshift({day:'2026-12-04',record:{stage:'extra',issue:'코 눌림'}});
 assert.match(e.shortlist(data,order,rec),/코 눌림/);
});

test('Same-customer pair comparison: explicit selection, signed differences, missing values never inferred',()=>{
 const p=require('../public/assets/eyewear-core');
 const data={pairs:[
   {id:1,record:{pdR:31.5,pdL:32,hR:19,hL:null,optics:{vdR:13,vdL:12,panto:-3,wrap:5}}},
   {id:2,record:{pdR:32,pdL:32,hR:20,hL:21,optics:{vdR:12,vdL:null,panto:2,wrap:0}}},
   {id:3,record:{pdR:'32',pdL:null}}
 ]};
 const values=Object.fromEntries(p.comparePairs(data,1,2).map(v=>[v.key,v]));
 assert.equal(values.pdR.delta,.5);assert.equal(values.pdL.delta,0);
 assert.equal(values.hR.delta,1);assert.equal(values.hL.delta,null);
 assert.equal(values.vdR.delta,-1);assert.equal(values.vdL.delta,null);
 assert.equal(values.panto.delta,5);assert.equal(values.wrap.delta,-5);
 assert.equal(p.comparePairs(data,1,3)[0].after,null);
 assert.throws(()=>p.comparePairs(data,1,1));assert.throws(()=>p.comparePairs(data,1,99));
 assert.equal(p.comparePairs(data,2,1)[0].delta,-.5);
});

test('External eyewear and frame snapshots are explicit, bilateral and do not create a delivery',()=>{
 const e=pairCore,v=record=>e.request({...input(),record});
 const external={kind:'external',method:'manual',label:'검정 뿔테',values:measure({pdR:32,pdL:31}),frame:geometry({A:53,B:41,DBL:18,ED:60})};
 assert.deepEqual(v(external).record,external);
 for(const patch of [{label:''},{method:'estimated'},{values:measure({pdR:32})},{values:measure(),frame:geometry()},{frame:geometry({A:53,ED:50})},{patientId:5}])assert.throws(()=>v({...external,...patch}));
 const frame={kind:'frame',method:'manual',pair:1,frame:geometry({frontWidth:145,faceWidth:141,hingeGap:135,templeWidth:134,A:53,DBL:18})};
 assert.deepEqual(e.geometryReview(frame.frame),{framePD:71,frontFace:4,hingeTemple:1});
 assert.equal(e.geometryReview(geometry()).frontFace,null);
 e.validate({pairs:[{id:1}]},frame);assert.throws(()=>e.validate({pairs:[]},frame));
 const audit=e.orderCheck({calc:{spec:{a:52,dbl:18,temple:145},R:{ed:58,pd:32}}},frame.frame,external.values);
 assert.equal(audit.find(x=>x.key==='A').delta,1);assert.equal(audit.find(x=>x.key==='ED').delta,null);assert.equal(audit.find(x=>x.key==='pdR').delta,0);
 assert.equal(e.frameComparison(external.frame,frame.frame).find(x=>x.key==='A').delta,0);
});
test('Measured adjustment requires matching fields before/after and remains a short-term outcome',()=>{
 const e=pairCore,v=record=>e.request({...input(),record});
 const adjustment={kind:'adjustment',method:'manual',pair:1,issue:'흘러내림',action:'코받침 조정',result:'해소',before:measure({vdR:14,vdL:14}),after:measure({vdR:12,vdL:12})};
 assert.deepEqual(v(adjustment).record,adjustment);
 for(const patch of [{after:measure({pdR:32,pdL:32})},{action:'조정 없음'},{issue:'편함'},{result:'해당 없음'},{after:measure({vdR:12})}])assert.throws(()=>v({...adjustment,...patch}));
 assert.equal(e.compareValues(adjustment.before,adjustment.after).find(r=>r.key==='vdR').delta,-2);
 const d={orders:[{id:8,sku:'CL-M'}],cares:[],pairs:[{id:1,record:{order:8,front:'M',temple:'L'},checks:[{day:'2026-01-01',record:{stage:'30',issue:'편함'}}]}],observations:[{day:'2026-01-02',record:adjustment}]};
 assert.match(e.shortlist(d,d.orders[0],{front:'M',temple:'L'}),/장기 착용감은 다시 확인/);
 assert.equal(e.shortlist(d,{sku:'OTHER'},{front:'M',temple:'L'}),'');
});
test('Pilot configuration preflight fails closed without exposing credentials or connecting to the database',()=>{
 const check=require('../scripts/pilot-preflight');
 assert.equal(check({}).ok,false);
 const env={AUTH_ON:'true',DEMO_SEED:'off',DATABASE_URL:'postgres://demo:synthetic@localhost/pilot',HQ_PASS:'hq-test-secret',STORE_PASS:'store-test-secret'};
 const result=check(env);assert.equal(result.ok,true);assert.equal(result.manual.length,4);
 for(const secret of [env.DATABASE_URL,env.HQ_PASS,env.STORE_PASS])assert.ok(!JSON.stringify(result).includes(secret));
 assert.equal(check({...env,DEMO_SEED:'on'}).ok,false);assert.equal(check({...env,STORE_PASS:env.HQ_PASS}).ok,false);
 assert.equal(check({...env,DATABASE_URL:'http://localhost/database'}).ok,false);
});
