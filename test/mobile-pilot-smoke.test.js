'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {TARGET,guard,verifyProof,run}=require('../scripts/pilot-live-smoke');
const marker='00000000-0000-4000-8000-000000000001';
const env={RAILWAY_PROJECT_ID:TARGET.project,RAILWAY_ENVIRONMENT_ID:TARGET.environment,RAILWAY_SERVICE_ID:TARGET.service,PILOT_MODE:'true',AUTH_ON:'true',DEMO_SEED:'off',PILOT_ENROLL_CONFIRM:'',PILOT_INSTANCE_ID:marker,PILOT_ADMIN_USER:'synthetic-admin',PILOT_ADMIN_PASS:'synthetic-password'};
const args=['--execute-isolated-pilot'];
const proof={ok:true,contract:'BV-MOBILE-PILOT-1',instanceFingerprint:createHash('sha256').update(marker).digest('hex')};
const response=(data,status=200,cookie)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json',...(cookie?{'set-cookie':cookie+'; HttpOnly; Secure'}:{})}});
test('live smoke refuses missing explicit flag, wrong Railway scope or mode',async()=>{
 guard(env,args);let called=0;const fetcher=async()=>{called++;return response(proof)};
 for(const bad of [{RAILWAY_PROJECT_ID:'prod'},{RAILWAY_SERVICE_ID:'other'},{RAILWAY_ENVIRONMENT_ID:'prod'},{PILOT_MODE:'false'},{AUTH_ON:'false'},{DEMO_SEED:'on'},{PILOT_ENROLL_CONFIRM:marker}])await assert.rejects(run({...env,...bad},args,fetcher,()=>{}));
 await assert.rejects(run(env,[],fetcher,()=>{}));assert.equal(called,0);
});
test('proof mismatch blocks before any privileged request',async()=>{
 const paths=[];await assert.rejects(run(env,args,async(url)=>{paths.push(url);return response({...proof,instanceFingerprint:'wrong'})},()=>{}),/identity mismatch/);assert.deepEqual(paths,[TARGET.origin+'/api/mobile/pilot-status']);
});
test('existing customer blocks all test writes and logs out admin',async()=>{
 const posts=[];await assert.rejects(run(env,args,async(url,opts)=>{
  const p=new URL(url).pathname;if(opts.method==='POST')posts.push(p);
  if(p.endsWith('pilot-status'))return response(proof);
  if(p==='/api/login')return response({ok:true},200,'bv_token=synthetic');
  if(p==='/api/me')return response({authOn:true,user:{role:'hq'}});
  if(p==='/api/customers'&&opts.headers.cookie)return response({customers:[{id:1,name:'do-not-log'}]});
  if(p==='/api/logout')return response({ok:true});
  return response({},401);
 },()=>{}),/live pilot checks/);assert.deepEqual(posts,['/api/login','/api/logout']);
});
test('proof request prohibits redirects and does not send credentials',async()=>{
 await verifyProof(env,async(url,opts)=>{assert.equal(url,TARGET.origin+'/api/mobile/pilot-status');assert.equal(opts.redirect,'error');assert.equal(opts.headers,undefined);return response(proof)});
});
