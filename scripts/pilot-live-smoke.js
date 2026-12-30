'use strict';
// One-time, operator-invoked test of the already running isolated Railway pilot.
// Never run in the normal startup path. No real customer information or secrets
// are printed. Failed test data stays visibly synthetic; no database deletes.
const {createHash,randomUUID,randomBytes}=require('node:crypto');
const TARGET=Object.freeze({project:'8d4a8449-bb54-4c32-8c03-5fe24ccd4772',environment:'f568578d-bcd3-47ed-840a-4ec51c1d337b',service:'f824c658-59a5-422e-8994-f2d1a23aee80',origin:'https://bettervision-mobile-api-pilot.up.railway.app'});
const must=(ok,label)=>{if(!ok)throw Error(label)};
const fingerprint=id=>createHash('sha256').update(id).digest('hex');
function guard(env,args){
 must(args.length===1&&args[0]==='--execute-isolated-pilot','explicit pilot execution required');
 must(env.RAILWAY_PROJECT_ID===TARGET.project&&env.RAILWAY_ENVIRONMENT_ID===TARGET.environment&&env.RAILWAY_SERVICE_ID===TARGET.service,'wrong Railway scope');
 must(env.PILOT_MODE==='true'&&env.AUTH_ON==='true'&&env.DEMO_SEED==='off'&&!env.PILOT_ENROLL_CONFIRM,'unverified pilot configuration');
 must(typeof env.PILOT_INSTANCE_ID==='string'&&/^[0-9a-f-]{36}$/i.test(env.PILOT_INSTANCE_ID),'missing pilot marker');
 must(typeof env.PILOT_ADMIN_USER==='string'&&typeof env.PILOT_ADMIN_PASS==='string'&&env.PILOT_ADMIN_PASS.length>=12,'missing pilot admin credentials');
}
async function verifyProof(env,fetcher){
 const r=await fetcher(TARGET.origin+'/api/mobile/pilot-status',{redirect:'error',signal:AbortSignal.timeout(15000),cache:'no-store'});
 must(r.status===200,'pilot proof unavailable');const value=await r.json();
 must(value.ok===true&&value.contract==='BV-MOBILE-PILOT-1'&&value.instanceFingerprint===fingerprint(env.PILOT_INSTANCE_ID),'pilot identity mismatch');
}
async function run(env,args,fetcher=fetch,report=console.log){
 guard(env,args);await verifyProof(env,fetcher);
 const suffix=randomBytes(6).toString('hex'),name='[SYNTHETIC BV SMOKE] '+suffix,pass='synthetic-'+randomUUID();
 const mainName='bv-smoke-a-'+suffix,otherName='bv-smoke-b-'+suffix;
 const admin={},staff={},other={},consumer={},anonymous={};
 let cid,booking,staffInvited=false,otherInvited=false,revoked=false,failed=false,phase='initial';const cleanupErrors=[];
 const I='/api/identity';
 async function call(ctx,path,body,expected=200){
  const headers={'content-type':'application/json','x-bv-identity':'1','x-bv-visit':'1','x-bv-master':'1','x-bv-pos':'1',...(ctx.cookie?{cookie:ctx.cookie}:{})};
  let r;try{r=await fetcher(TARGET.origin+path,{method:body===undefined?'GET':'POST',headers,...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(20000),cache:'no-store'});}catch{throw Error('HTTP transport failed: '+path.split('?')[0])}
  must((Array.isArray(expected)?expected:[expected]).includes(r.status),'HTTP '+r.status+' at '+path.split('?')[0]);
  const set=r.headers.get('set-cookie');if(set){const match=set.match(/^(bv_token|bv_customer)=[^;]*/);if(match)ctx.cookie=match[0]}
  return r.json();
 }
 const get=(ctx,p,status)=>call(ctx,p,undefined,status),post=(ctx,p,b,status)=>call(ctx,p,b,status);
 const log=(label)=>report('BV_PILOT_SMOKE_PASS '+label);
 const login=async(ctx,username,password)=>{await post(ctx,'/api/login',{username,pass:password});must(ctx.cookie?.startsWith('bv_token='),'staff cookie absent')};
 const activate=async(inv)=>post({},I+'/activate',{username:inv.username,code:inv.code,password:pass});
 async function cleanup(label,fn){try{await fn()}catch{cleanupErrors.push(label)}}
 try{
  await get(anonymous,I+'/customer/me',401);await get(anonymous,'/api/customers',401);
  await login(admin,env.PILOT_ADMIN_USER,env.PILOT_ADMIN_PASS);
  const me=await get(admin,'/api/me');must(me.authOn===true&&me.user?.role==='hq','pilot admin scope');
  // This one-time test is intentionally limited to a fresh customer database.
  const all=await get(admin,'/api/customers');must(Array.isArray(all.customers)&&all.customers.length===0,'pilot not empty; no synthetic writes allowed');
  log('proof-and-auth');phase='accounts';
  staffInvited=true;const si=await post(admin,I+'/staff/invite',{username:mainName,role:'store',permission:'optical',store:'성수점'},201);
  otherInvited=true;const oi=await post(admin,I+'/staff/invite',{username:otherName,role:'store',permission:'optical',store:'홍대점'},201);
  await activate(si);await activate(oi);await login(staff,mainName,pass);await login(other,otherName,pass);
  const created=await post(staff,'/api/customers',{name,phone:'00000000000'},201);cid=created.id;must(Number.isInteger(cid)&&cid>0,'synthetic customer id absent');
  await post(staff,'/api/consent',{customer_id:cid,required:true,marketing:false},201);
  const invite=await post(staff,I+'/invite-customer',{customerId:cid},201);await activate(invite);
  await post(consumer,I+'/customer/login',{username:invite.username,password:pass});must(consumer.cookie?.startsWith('bv_customer='),'customer cookie absent');
  const cm=await get(consumer,I+'/customer/me');must(cm.customer?.name===name&&cm.customer?.store==='성수점','customer scope mismatch');
  await get(consumer,'/api/customers',401);await get(other,'/api/optical-visits/'+cid,403);log('individual-accounts-and-store-isolation');phase='intake';
  const intake={requestId:randomUUID(),form:{format:'BV-INTAKE-1',age:28,use:'far',glasses:false,symptoms:['none'],risk:[],riskStatus:'answered'}};
  const a=await post(consumer,I+'/customer/previsit',intake,201),again=await post(consumer,I+'/customer/previsit',intake,201);must(a.id===again.id,'intake replay mismatch');
  const e=await post(consumer,I+'/customer/self-evidence',{requestId:randomUUID(),evidence:{format:'BV-SELF-1',kind:'face',method:'known',pdMm:63.5,faceWidthMm:140}},201);
  const visit=await get(staff,'/api/optical-visits/'+cid);must(visit.previsit?.id===a.id&&visit.previsit.form.age===28&&visit.selfEvidence?.some(x=>x.id===e.id&&x.evidence.pdMm===63.5&&x.evidence.method==='known')&&visit.visits?.length===0,'intake/evidence transfer or separation failed');
  log('consumer-intake-and-unverified-measurement-to-pro');phase='reservation';
  const date=new Date(Date.now()+2*86400000).toISOString().slice(0,10),time='14:00',availability=I+'/customer/reservations/availability?date='+date+'&time='+time;
  const before=await get(consumer,availability);must(before.remaining>0,'no synthetic reservation capacity');
  const b=await post(consumer,I+'/customer/reservations',{requestId:randomUUID(),date,time,purpose:'신규 안경'},201);booking=b.booking.id;
  must((await get(consumer,availability)).remaining===before.remaining-1,'reservation capacity mismatch');
  must((await get(staff,I+'/reservations?date='+date)).bookings.some(x=>x.id===booking&&x.customer_id===cid),'reservation missing in PRO');
  must(!(await get(other,I+'/reservations?date='+date)).bookings.some(x=>x.id===booking),'other store reservation leak');
  const entry=I+'/pro/entry?kind=booking&id='+booking+'&customerId='+cid;
  must((await get(staff,entry)).record.id===booking,'PRO linked entry mismatch');await get(other,entry,403);await get(consumer,entry,401);
  await post(consumer,I+'/customer/reservations/cancel',{id:booking});must((await get(consumer,availability)).remaining===before.remaining,'slot not released');booking=null;
  log('reservation-to-pro-and-cancellation');phase='consent';
  await post(staff,'/api/consent',{customer_id:cid,required:false,marketing:false},201);revoked=true;
  await get(consumer,I+'/customer/me',409);await get(staff,'/api/optical-visits/'+cid,409);log('consent-revocation');
 }catch{failed=true;report('BV_PILOT_SMOKE_FAIL phase='+phase)}
 finally{
  if(booking&&consumer.cookie)await cleanup('cancel synthetic booking',()=>post(consumer,I+'/customer/reservations/cancel',{id:booking}));
  if(cid&&staff.cookie&&!revoked)await cleanup('revoke synthetic consent',()=>post(staff,'/api/consent',{customer_id:cid,required:false,marketing:false},201));
  if(consumer.cookie)await cleanup('customer logout',()=>post(consumer,I+'/customer/logout',{}));
  if(staffInvited)await cleanup('disable synthetic store A',()=>post(admin,I+'/staff/action',{username:mainName,action:'disable'},[200,404]));
  if(otherInvited)await cleanup('disable synthetic store B',()=>post(admin,I+'/staff/action',{username:otherName,action:'disable'},[200,404]));
  if(staff.cookie)await cleanup('disabled staff session rejected',()=>get(staff,I+'/reservations',401));
  if(admin.cookie)await cleanup('admin logout',()=>post(admin,'/api/logout',{}));
 }
 if(cleanupErrors.length)report('BV_PILOT_SMOKE_CLEANUP_FAIL '+cleanupErrors.join(', '));
 must(!failed&&!cleanupErrors.length,'live pilot checks or cleanup failed');
 report('BV_PILOT_SMOKE_COMPLETE synthetic-only, cancelled, consent revoked, staff disabled');
}
if(require.main===module)run(process.env,process.argv.slice(2)).catch(()=>{console.error('BV_PILOT_SMOKE_ABORTED');process.exitCode=1});
module.exports={TARGET,guard,verifyProof,run};
