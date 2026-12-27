'use strict';
// Configuration-only check. Does not connect to a DB, print secrets, modify settings,
// or assert that a database is isolated. Run in the intended pilot environment.
function check(env){
 if(env.PILOT_MODE==='true'){
  let valid=false;try{require('../pilot-env').config(env);valid=true}catch{}
  const checks=[{id:'PILOT_CONFIG',pass:valid,message:'Explicit isolated pilot configuration required'},{id:'BOOTSTRAP',pass:typeof env.PILOT_ADMIN_USER==='string'&&/^[a-z][a-z0-9._-]{2,39}$/.test(env.PILOT_ADMIN_USER)&&typeof env.PILOT_ADMIN_PASS==='string'&&env.PILOT_ADMIN_PASS.length>=12&&env.PILOT_ADMIN_PASS.length<=128,message:'Initial personal HQ bootstrap credential required (existing active administrator may omit)'},{id:'BACKUP_KEY',pass:Buffer.from(env.PILOT_BACKUP_KEY||'','base64').length===32,message:'Backup key must be configured for backup/restore'}];
  return {ok:checks.every(x=>x.pass),checks,manual:['Run pilot-db.js verify against intended isolated DB','Rehearse encrypted restore into a separate empty target','Verify real provider data and real optical equipment; no production data before approval']};
 }
 const checks=[
  {id:'AUTH',pass:env.AUTH_ON==='true',message:'AUTH_ON must explicitly be true'},
  {id:'DEMO',pass:env.DEMO_SEED==='off',message:'DEMO_SEED must explicitly be off'},
  {id:'DB',pass:(()=>{try{const u=new URL(env.DATABASE_URL);return ['postgres:','postgresql:'].includes(u.protocol)&&Boolean(u.hostname)&&Boolean(u.pathname&&u.pathname!=='/')}catch{return false}})(),message:'A PostgreSQL DATABASE_URL is required'},
  {id:'HQ_CREDENTIAL',pass:typeof env.HQ_PASS==='string'&&env.HQ_PASS.length>=12,message:'HQ credential must be configured (at least 12 characters)'},
  {id:'STORE_CREDENTIAL',pass:typeof env.STORE_PASS==='string'&&env.STORE_PASS.length>=12,message:'Store credential must be configured (at least 12 characters)'},
  {id:'SEPARATE_CREDENTIALS',pass:!!env.HQ_PASS&&!!env.STORE_PASS&&env.HQ_PASS!==env.STORE_PASS,message:'HQ and store credentials must be distinct'}
 ];
 return {ok:checks.every(x=>x.pass),checks,manual:['Confirm the database is isolated from production and demo datasets','Verify store/HQ role isolation, consent and revocation using synthetic records','Verify backup/restore and intended database TLS/network configuration','Confirm actual device measurements and optician review before using real records']};
}
if(require.main===module){
 const r=check(process.env);console.log(JSON.stringify(r,null,2));if(!r.ok)process.exitCode=1
}
module.exports=check;
