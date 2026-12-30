'use strict';
// Independent standards-based verification when native Fetch cannot prove
// its response URL. The WebView never loads the user app until this succeeds.
const {isPilotOrigin,PilotConnectionError,validatePilotProof}=require('./pilot-connection');
function proofTarget(origin){
 if(!isPilotOrigin(origin))throw new PilotConnectionError('P01');
 return origin+'/api/mobile/pilot-status';
}
function browserProofScript(target,nonce){
 return `(function(){
  var target=${JSON.stringify(target)},nonce=${JSON.stringify(nonce)};
  function send(value){window.ReactNativeWebView.postMessage(JSON.stringify({nonce:nonce,...value}));}
  if(window.location.href!==target){send({code:'P04'});return;}
  if(window.__bvProofNonce===nonce)return;
  window.__bvProofNonce=nonce;
  var controller=new AbortController();
  var timer=setTimeout(function(){controller.abort();send({code:'P07'});},8000);
  fetch(target,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal,headers:{Accept:'application/json'}})
   .then(async function(r){
    var packet={ok:r.ok,status:r.status,url:r.url,redirected:r.redirected,proof:null};
    if(r.ok&&r.status===200&&r.url===target&&r.redirected===false){
      try{packet.proof=await r.json();}catch(_){}
    }
    send({packet:packet});
   }).catch(function(){send({code:'P02'});}).finally(function(){clearTimeout(timer);});
 })();true;`;
}
function acceptBrowserProof(origin,fingerprint,nonce,event){
 const target=proofTarget(origin);
 if(!/^[a-f0-9]{64}$/.test(fingerprint||''))throw new PilotConnectionError('P01');
 if(!event||event.url!==target)throw new PilotConnectionError('P04');
 if(typeof event.data!=='string'||event.data.length>4096)throw new PilotConnectionError('P05');
 let msg;try{msg=JSON.parse(event.data)}catch{throw new PilotConnectionError('P05')}
 if(!msg||msg.nonce!==nonce)throw new PilotConnectionError('P05');
 if(msg.code){
  if(!['P02','P04','P07'].includes(msg.code))throw new PilotConnectionError('P05');
  throw new PilotConnectionError(msg.code);
 }
 const r=msg.packet;
 if(!r||r.ok!==true||r.status!==200)throw new PilotConnectionError('P03');
 if(r.url!==target||r.redirected!==false)throw new PilotConnectionError('P04');
 return validatePilotProof(fingerprint,r.proof);
}
module.exports={proofTarget,browserProofScript,acceptBrowserProof};
