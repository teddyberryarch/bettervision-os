'use strict';
// One-time founder walkthrough provisioning. Only the already enrolled isolated
// pilot may run this. The demo account passwords are supplied through the private
// Railway service variables; no password, activation token or session is logged.
const {randomUUID}=require('node:crypto');
const {TARGET,guard,verifyProof}=require('./pilot-live-smoke');
const PRO_USER='bv-founder-demo-pro';
const DEMO_NAME='[SYNTHETIC BV DEMO] 대표 시연 고객';
const I='/api/identity';
const must=(ok,label)=>{if(!ok)throw Error(label)};
function guardDemo(env,args){
 must(args.length===1&&args[0]==='--provision-founder-demo','explicit demo provisioning flag required');
 guard(env,['--execute-isolated-pilot']);
 must(env.PILOT_DEMO_PROVISION==='true','demo provisioning disabled');
 const p=env.PILOT_DEMO_PRO_PASS,c=env.PILOT_DEMO_CUSTOMER_PASS;
 must(typeof p==='string'&&typeof c==='string'&&p.length>=24&&p.length<=128&&c.length>=24&&c.length<=128&&p!==c&&p!==env.PILOT_ADMIN_PASS&&c!==env.PILOT_ADMIN_PASS,'distinct generated demo passwords required');
}
function pristineForDemo(customers,staff){
 // Previous one-time smoke leaves one revoked, clearly named synthetic record.
 // Never provision automatically into a database that contains user/real data.
 return Array.isArray(customers)&&customers.every(c=>typeof c.name==='string'&&/^\[SYNTHETIC BV SMOKE\] [a-f0-9]{12}$/.test(c.name))&&
  Array.isArray(staff)&&!staff.some(s=>s.username===PRO_USER)&&staff.filter(s=>s.role==='store').every(s=>s.enabled===false&&/^bv-smoke-[ab]-[a-f0-9]{12}$/.test(s.username));
}
async function run(env,args,fetcher=fetch,report=console.log){
 guardDemo(env,args);await verifyProof(env,fetcher);
 let phase='preflight',cid,booking,customerName,proInviteAttempted=false,complete=false;
 const admin={},staff={},customer={};const cleanupErrors=[];
 async function call(ctx,path,body,expected=200){
  const headers={'content-type':'application/json','x-bv-identity':'1','x-bv-visit':'1','x-bv-master':'1','x-bv-pos':'1',...(ctx.cookie?{cookie:ctx.cookie}:{})};
  const r=await fetcher(TARGET.origin+path,{method:body===undefined?'GET':'POST',headers,...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(20000),cache:'no-store'});
  must((Array.isArray(expected)?expected:[expected]).includes(r.status),'unexpected HTTP status');
  const set=r.headers.get('set-cookie');if(set){const m=set.match(/^(bv_token|bv_customer)=[^;]*/);if(m)ctx.cookie=m[0]}
  return r.json();
 }
 const get=(ctx,p,s)=>call(ctx,p,undefined,s),post=(ctx,p,b,s)=>call(ctx,p,b,s);
 const login=async(ctx,username,pass)=>{await post(ctx,'/api/login',{username,pass});must(ctx.cookie?.startsWith('bv_token='),'missing staff session')};
 const activate=(inv,password)=>post({},I+'/activate',{username:inv.username,code:inv.code,password});
 async function cleanup(label,fn){try{await fn()}catch{cleanupErrors.push(label)}}
 try{
  await login(admin,env.PILOT_ADMIN_USER,env.PILOT_ADMIN_PASS);
  const me=await get(admin,'/api/me');must(me.authOn===true&&me.user?.role==='hq','HQ scope required');
  const {customers}=await get(admin,'/api/customers'),{accounts}=await get(admin,I+'/staff');
  must(pristineForDemo(customers,accounts),'non-demo records present or already provisioned');
  phase='create-pro';proInviteAttempted=true;
  const inv=await post(admin,I+'/staff/invite',{username:PRO_USER,role:'store',permission:'optical',store:'성수점'},201);
  await activate(inv,env.PILOT_DEMO_PRO_PASS);await login(staff,PRO_USER,env.PILOT_DEMO_PRO_PASS);
  const sm=await get(staff,'/api/me');must(sm.user?.role==='store'&&sm.user.store==='성수점'&&sm.user.permission==='optical','PRO scope mismatch');
  phase='create-customer';
  cid=(await post(staff,'/api/customers',{name:DEMO_NAME,phone:'00000000000'},201)).id;must(Number.isInteger(cid)&&cid>0,'missing customer id');
  await post(staff,'/api/consent',{customer_id:cid,required:true,marketing:false},201);
  const ci=await post(staff,I+'/invite-customer',{customerId:cid},201);must(/^customer-[a-f0-9]{18}$/.test(ci.username),'unexpected customer username');customerName=ci.username;
  await activate(ci,env.PILOT_DEMO_CUSTOMER_PASS);await post(customer,I+'/customer/login',{username:customerName,password:env.PILOT_DEMO_CUSTOMER_PASS});must(customer.cookie?.startsWith('bv_customer='),'missing customer session');
  phase='seed-walkthrough';
  const form={format:'BV-INTAKE-1',age:32,use:'vdt',glasses:true,symptoms:['screen-fatigue','fit'],risk:[],riskStatus:'answered'};
  const intake=await post(customer,I+'/customer/previsit',{requestId:randomUUID(),form},201);
  const self=await post(customer,I+'/customer/self-evidence',{requestId:randomUUID(),evidence:{format:'BV-SELF-1',kind:'face',method:'known',pdMm:63.5,faceWidthMm:140}},201);
  // Demonstration booking only, today/tomorrow in Korea; never send notifications.
  const date=new Date(Date.now()+9*3600000+86400000).toISOString().slice(0,10),time='14:00';
  const avail=await get(customer,I+'/customer/reservations/availability?date='+date+'&time='+time);must(avail.remaining>0,'no demo slot available');
  booking=(await post(customer,I+'/customer/reservations',{requestId:randomUUID(),date,time,purpose:'신규 안경'},201)).booking.id;
  phase='verify-walkthrough';
  const profile=await get(customer,I+'/customer/me');must(profile.customer?.name===DEMO_NAME&&profile.customer.store==='성수점'&&profile.previsit?.id===intake.id&&profile.selfEvidence?.some(x=>x.id===self.id)&&profile.bookings?.some(x=>x.id===booking),'consumer demo incomplete');
  const visit=await get(staff,'/api/optical-visits/'+cid);must(visit.previsit?.id===intake.id&&visit.selfEvidence?.some(x=>x.id===self.id)&&visit.visits?.length===0,'PRO demo incomplete or unexpectedly has clinical visit');
  const bookings=await get(staff,I+'/reservations?date='+date);must(bookings.bookings.some(x=>x.id===booking&&x.customer_id===cid&&x.name===DEMO_NAME),'PRO reservation absent');
  await get(customer,'/api/customers',401);await get(customer,I+'/pro/entry?kind=booking&id='+booking+'&customerId='+cid,401);
  phase='logout';await post(customer,I+'/customer/logout',{});customer.cookie=null;await post(staff,'/api/logout',{});staff.cookie=null;
  complete=true;
 }catch{report('BV_FOUNDER_DEMO_FAIL phase='+phase)}
 finally{
  if(!complete){
   if(booking&&customer.cookie)await cleanup('demo booking cancellation',()=>post(customer,I+'/customer/reservations/cancel',{id:booking}));
   if(cid&&staff.cookie)await cleanup('demo consent revocation',()=>post(staff,'/api/consent',{customer_id:cid,required:false,marketing:false},201));
   if(customer.cookie)await cleanup('customer logout',()=>post(customer,I+'/customer/logout',{}));
   if(proInviteAttempted)await cleanup('disable incomplete PRO account',()=>post(admin,I+'/staff/action',{username:PRO_USER,action:'disable'},[200,404]));
  }
  if(admin.cookie)await cleanup('HQ logout',()=>post(admin,'/api/logout',{}));
 }
 if(cleanupErrors.length)report('BV_FOUNDER_DEMO_CLEANUP_FAIL '+cleanupErrors.join(', '));
 must(complete&&!cleanupErrors.length,'demo provisioning incomplete');
 // Usernames are non-secret identifiers for this synthetic pilot, unlike credentials.
 report('BV_FOUNDER_DEMO_READY PRO_USER='+PRO_USER+' CUSTOMER_USER='+customerName);
}
if(require.main===module)run(process.env,process.argv.slice(2)).catch(()=>{console.error('BV_FOUNDER_DEMO_ABORTED');process.exitCode=1});
module.exports={PRO_USER,DEMO_NAME,guardDemo,pristineForDemo,run};
