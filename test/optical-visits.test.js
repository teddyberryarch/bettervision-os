'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const core=require('../public/assets/refraction-core.js');
const {api,access}=require('../optical-visits.js');
const {Readable}=require('node:stream');
const csv='EYE,SPH,CYL,AXIS\nL,0,0,\nR,-1.25,-0.75,180';
const fit={format:'BV-FIT-1',samples:12,gapMM:64,rangeMM:1,distanceMM:389,width8MM:144,width14MM:142,relief8MM:8,relief14MM:9};
const staff={role:'store',store:'A',username:'test'};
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
async function submit(user,db,active,body=input(),site='same-origin'){
 const req=Readable.from([JSON.stringify(body)]);req.method='POST';req.headers={'content-type':'application/json','x-bv-visit':'1','sec-fetch-site':site};
 const res={writeHead(code,headers){this.code=code;assert.match(headers['Cache-Control'],/no-store/)},end(data){this.data=JSON.parse(data)}};
 await api(req,res,new URL('https://example.test/api/optical-visits/1'),user,db,active);return res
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
  await consent(false);assert.equal((await submit(staff,pool,true,input())).code,409);
 }finally{await pool.end()}
});
