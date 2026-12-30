'use strict';
// Prevent accidental use of a different server or database; not an authentication mechanism.
const contract='BV-MOBILE-PILOT-1';
async function verifyPilotConnection(origin,fingerprint,{fetcher=fetch,signal,timeoutMs=8000}={}){
  const u=new URL(origin);
  if(u.protocol!=='https:'||u.origin!==origin||u.username||u.password||u.hostname==='bettervision-os-production.up.railway.app'||!/^[a-f0-9]{64}$/.test(fingerprint||''))throw Error('pilot configuration invalid');
  const target=origin+'/api/mobile/pilot-status';
  const controller=new AbortController();
  let timer, rejectAbort;
  const aborted=new Promise((_,reject)=>{rejectAbort=reject});
  const abort=()=>{controller.abort();rejectAbort(Error('pilot check cancelled'))};
  if(signal?.aborted)throw Error('pilot check cancelled');
  signal?.addEventListener('abort',abort,{once:true});
  try{
    const verify=async()=>{
      const r=await fetcher(target,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal,headers:{Accept:'application/json'}});
      if(!r.ok||r.status!==200||r.url!==target||r.redirected)throw Error('pilot unavailable');
      const v=await r.json();
      if(!v||v.ok!==true||v.contract!==contract||v.instanceFingerprint!==fingerprint||Object.keys(v).sort().join(',')!=='contract,instanceFingerprint,ok')throw Error('pilot identity mismatch');
      return true;
    };
    return await Promise.race([verify(),aborted,new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('pilot check timeout'))},timeoutMs)})]);
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
}
module.exports={verifyPilotConnection};
