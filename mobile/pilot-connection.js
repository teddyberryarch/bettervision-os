'use strict';
// Prevent accidental access to a different server/DB, not authentication.
// React Native's partial URL implementation is not the WHATWG browser URL API.
// The build uses Node's URL to canonicalize; runtime validates the canonical
// HTTPS origin and exact allowlisted route strings without any URL getters.
const contract='BV-MOBILE-PILOT-1';
const forbiddenHost='bettervision-os-production.up.railway.app';
const errorMessages={
 P01:'pilot configuration invalid',
 P02:'pilot network request failed',
 P03:'pilot unavailable',
 P04:'pilot response origin mismatch',
 P05:'pilot response contract invalid',
 P06:'pilot identity mismatch',
 P07:'pilot check timeout',
 P08:'pilot check cancelled'
};
class PilotConnectionError extends Error{
 constructor(code){super(errorMessages[code]||'pilot check failed');this.name='PilotConnectionError';this.code=code}
}
function isPilotOrigin(origin){
 if(typeof origin!=='string'||/[\x00-\x20\x7f]/.test(origin))return false;
 const m=/^https:\/\/([a-z0-9.-]+)(?::([1-9][0-9]{0,4}))?$/.exec(origin);
 if(!m||m[1]===forbiddenHost||m[1].length>253||m[1].split('.').some(label=>!(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))))return false;
 return !m[2]||(Number(m[2])<=65535&&m[2]!=='443');
}
function pilotPath(origin,url){
 if(!isPilotOrigin(origin)||typeof url!=='string'||/[\\\x00-\x20\x7f]/.test(url)||!url.startsWith(origin+'/'))return null;
 const path=url.slice(origin.length).split(/[?#]/,1)[0];
 return /^\/[a-zA-Z0-9._/-]*$/.test(path)&&!path.split('/').some(segment=>segment==='.'||segment==='..')?path:null;
}
function pilotErrorCode(error){
 return error instanceof PilotConnectionError&&Object.prototype.hasOwnProperty.call(errorMessages,error.code)?error.code:'P00';
}
function validatePilotProof(fingerprint,v){
 if(!v||v.ok!==true||v.contract!==contract||Object.keys(v).sort().join(',')!=='contract,instanceFingerprint,ok')throw new PilotConnectionError('P05');
 if(v.instanceFingerprint!==fingerprint)throw new PilotConnectionError('P06');
 return true;
}
async function verifyPilotConnection(origin,fingerprint,{fetcher=fetch,signal,timeoutMs=8000}={}){
 if(!isPilotOrigin(origin)||!/^[a-f0-9]{64}$/.test(fingerprint||''))throw new PilotConnectionError('P01');
 const target=origin+'/api/mobile/pilot-status';
 const controller=new AbortController();
 let timer,rejectAbort;
 const aborted=new Promise((_,reject)=>{rejectAbort=reject});
 const abort=()=>{controller.abort();rejectAbort(new PilotConnectionError('P08'))};
 if(signal?.aborted)throw new PilotConnectionError('P08');
 signal?.addEventListener('abort',abort,{once:true});
 try{
  const verify=async()=>{
   let r;
   try{r=await fetcher(target,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal,headers:{Accept:'application/json'}})}
   catch{throw new PilotConnectionError('P02')}
   if(!r||!r.ok||r.status!==200)throw new PilotConnectionError('P03');
   // Do not relax URL equality or accept a redirect on native clients.
   if(r.url!==target||r.redirected)throw new PilotConnectionError('P04');
   let v;
   try{v=await r.json()}catch{throw new PilotConnectionError('P05')}
   return validatePilotProof(fingerprint,v);
  };
  return await Promise.race([verify(),aborted,new Promise((_,reject)=>{timer=setTimeout(()=>{reject(new PilotConnectionError('P07'));controller.abort()},timeoutMs)})]);
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
}
module.exports={verifyPilotConnection,isPilotOrigin,pilotPath,pilotErrorCode,PilotConnectionError,validatePilotProof};
