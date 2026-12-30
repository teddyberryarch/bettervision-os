'use strict';
const {verifyPilotConnection}=require('../pilot-connection');
async function verifyBuild(expo,{fetcher,signal,timeoutMs}={}){
  const cfg=expo?.extra;
  if(!cfg||!['customer','store'].includes(cfg.role)||!['demo','pilot'].includes(cfg.mode))throw Error('Invalid build configuration');
  const role=cfg.role, mode=cfg.mode;
  const expected=role==='store'?'com.bettervision.pro':'com.bettervision.customer';
  if(expo.ios?.bundleIdentifier!==expected||expo.android?.package!==expected||!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(expo.version||''))throw Error('Invalid bundle identity');
  if(mode==='demo'){
    if(cfg.pilot||cfg.pilotFingerprint)throw Error('Demo contains pilot configuration');
  }else{
    await verifyPilotConnection(cfg.pilot,cfg.pilotFingerprint,{...(fetcher?{fetcher}:{}),signal,timeoutMs});
  }
  return {role,mode,version:expo.version,bundleId:expected};
}
if(require.main===module){
  Promise.resolve().then(()=>verifyBuild(require('../app.config.js').expo)).then(
    result=>console.log('Build configuration verified:',JSON.stringify(result)),
    ()=>{console.error('Build refused: check the role, explicit mode, HTTPS origin and matching pilot database.');process.exitCode=1}
  );
}
module.exports={verifyBuild};
