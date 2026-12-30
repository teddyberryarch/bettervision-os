'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {TARGET}=require('../scripts/pilot-live-smoke'),{guardDemo,pristineForDemo,run,PRO_USER}=require('../scripts/pilot-founder-demo');
const marker='00000000-0000-4000-8000-000000000001';
const env={RAILWAY_PROJECT_ID:TARGET.project,RAILWAY_ENVIRONMENT_ID:TARGET.environment,RAILWAY_SERVICE_ID:TARGET.service,PILOT_MODE:'true',AUTH_ON:'true',DEMO_SEED:'off',PILOT_ENROLL_CONFIRM:'',PILOT_INSTANCE_ID:marker,PILOT_ADMIN_USER:'synthetic-admin',PILOT_ADMIN_PASS:'synthetic-password',PILOT_DEMO_PROVISION:'true',PILOT_DEMO_PRO_PASS:'synthetic-pro-password-123456',PILOT_DEMO_CUSTOMER_PASS:'synthetic-customer-password-123456'};
const args=['--provision-founder-demo'];
const proof={ok:true,contract:'BV-MOBILE-PILOT-1',instanceFingerprint:createHash('sha256').update(marker).digest('hex')};
const response=(data,status=200,cookie)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json',...(cookie?{'set-cookie':cookie+'; HttpOnly; Secure'}:{})}});
test('demo refuses wrong scope, absent explicit flag, non-optical environment or reused credentials',async()=>{
 guardDemo(env,args);let called=0;const fetcher=async()=>{called++;return response(proof)};
 for(const bad of [{RAILWAY_PROJECT_ID:'prod'},{RAILWAY_SERVICE_ID:'other'},{RAILWAY_ENVIRONMENT_ID:'prod'},{PILOT_MODE:'false'},{AUTH_ON:'false'},{DEMO_SEED:'on'},{PILOT_ENROLL_CONFIRM:marker},{PILOT_DEMO_PROVISION:'false'},{PILOT_DEMO_CUSTOMER_PASS:env.PILOT_DEMO_PRO_PASS},{PILOT_DEMO_PRO_PASS:'short'}])await assert.rejects(run({...env,...bad},args,fetcher,()=>{}));
 await assert.rejects(run(env,[],fetcher,()=>{}));assert.equal(called,0);
});
test('existing smoke-only dataset accepted; real records or repeated provision denied',()=>{
 const c=[{name:'[SYNTHETIC BV SMOKE] 0123456789ab'}],s=[{username:'admin',role:'hq',enabled:true},{username:'bv-smoke-a-0123456789ab',role:'store',enabled:false}];
 assert.equal(pristineForDemo(c,s),true);
 assert.equal(pristineForDemo([...c,{name:'Customer'}],s),false);
 assert.equal(pristineForDemo(c,[...s,{username:PRO_USER,role:'store',enabled:false}]),false);
 assert.equal(pristineForDemo(c,[...s,{username:'bv-smoke-b-0123456789ab',role:'store',enabled:true}]),false);
});
test('wrong public proof refuses privileged requests',async()=>{
 const paths=[];await assert.rejects(run(env,args,async(url)=>{paths.push(url);return response({...proof,instanceFingerprint:'wrong'})},()=>{}),/identity mismatch/);assert.deepEqual(paths,[TARGET.origin+'/api/mobile/pilot-status']);
});
test('real or unidentified customer data refuses provisioning and logs out',async()=>{
 const posts=[];await assert.rejects(run(env,args,async(url,opts)=>{
  const p=new URL(url).pathname;if(opts.method==='POST')posts.push(p);
  if(p.endsWith('pilot-status'))return response(proof);
  if(p==='/api/login')return response({ok:true},200,'bv_token=synthetic');
  if(p==='/api/me')return response({authOn:true,user:{role:'hq'}});
  if(p==='/api/customers')return response({customers:[{name:'not-demo'}]});
  if(p==='/api/identity/staff')return response({accounts:[]});
  if(p==='/api/logout')return response({ok:true});
  throw Error('unexpected');
 },()=>{}),/demo provisioning incomplete/);assert.deepEqual(posts,['/api/login','/api/logout']);
});
test('failed PRO activation attempts to disable only its synthetic account and logs out',async()=>{
 const actions=[];const reports=[];await assert.rejects(run(env,args,async(url,opts)=>{
  const p=new URL(url).pathname;if(opts.method==='POST')actions.push([p,opts.body?JSON.parse(opts.body):null]);
  if(p.endsWith('pilot-status'))return response(proof);
  if(p==='/api/login')return response({ok:true},200,'bv_token=synthetic');
  if(p==='/api/me')return response({authOn:true,user:{role:'hq'}});
  if(p==='/api/customers')return response({customers:[]});
  if(p==='/api/identity/staff')return response({accounts:[]});
  if(p==='/api/identity/staff/invite')return response({username:PRO_USER,code:'fake-code'},201);
  if(p==='/api/identity/activate')return response({},500);
  if(p==='/api/identity/staff/action'||p==='/api/logout')return response({ok:true});
  throw Error('unexpected');
 },s=>reports.push(s)),/demo provisioning incomplete/);assert.deepEqual(actions.at(-2),['/api/identity/staff/action',{username:PRO_USER,action:'disable'}]);assert.equal(actions.at(-1)[0],'/api/logout');assert.ok(!reports.join(' ').includes(env.PILOT_DEMO_PRO_PASS));
});
