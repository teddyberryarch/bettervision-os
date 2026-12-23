// One measurement per connection, never attach a face code to the CRM form.
(()=>{
 if(window.BVDepthInstalled)return;
 window.BVDepthInstalled=true;
 const el=id=>document.getElementById(id);
 const kind=el('code')?'shape':'pd', field=el(kind==='shape'?'code':'codes');
 const target=el('depthMessage'),start=el('depthStart'),end=el('depthCancel'),approve=el('depthApprove');
 const blocked=()=>field.readOnly||!!field.value.trim()||
     (kind==='shape'?(sample||records.size>0):!!el('ref').value);
 function receive(p){
   if(blocked()||!p||p.kind!==kind||!Array.isArray(p.codes))return false;
   const c=p.codes;
   if(!c.every(x=>typeof x==='string'&&x.length<=32))return false;
   if(kind==='shape'?(c.length!==1||!decodeProfile(c[0])):(c.length!==3||!c.every(decode)))return false;
   field.value=c.join('\n');
   field.oninput();
   return true;
 }
 if(location.protocol==='file:'){
   start.hidden=true;
   if(window.BVNativeResult){
    for(const a of document.querySelectorAll('a'))a.hidden=true;
    const packet=window.BVNativeResult;
    delete window.BVNativeResult;
    target.textContent=receive(packet)?'이 아이폰에서 측정한 결과입니다. 서버에 보내지 않았습니다.':'결과를 확인할 수 없습니다. 측정 화면으로 돌아가세요.';
   }else target.textContent='파일 모드 · PC 연결은 매장 서버에서 사용할 수 있습니다.';
   return;
 }
 const raw=new URLSearchParams(location.search).get('customer');
 const customer=raw===null?null:Number(raw);
 let session=null, timer=null, serial=0, match=null, expires=null;
 async function call(action,data,keepalive=false){
   const response=await fetch('/api/depth/'+action,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(data),keepalive});
   const r=await response.json();
   if(!response.ok||!r.ok)throw Error(r.error||'연결을 확인하세요.');
   return r;
 }
 function stop(msg='',notify=true){
   const old=session;
   serial++;session=null;match=null;
   clearTimeout(timer);clearTimeout(expires);
   start.disabled=false;end.hidden=true;approve.hidden=true;target.textContent=msg;
   if(notify&&old)call('cancel',{id:old,customer},true).catch(()=>{});
 }
 async function poll(version,action='poll'){
   if(!session||version!==serial)return;
   try{
    const id=session;
    const r=await call(action,{id,customer,match});
    if(version!==serial)return;
    if(blocked()){stop('입력 내용이 바뀌어 연결을 종료했습니다.');return}
    if(r.state==='ready'){
      stop(receive(r)?'아이폰에서 결과를 받았습니다. 이 연결은 종료됐습니다.':'기존 입력을 유지했습니다. 결과와 모드를 확인하세요.',false);
      return;
    }
    if(r.state==='paired'){
      match=r.match;approve.hidden=false;
      target.textContent='확인번호 '+match+' · 직원과 아이폰의 번호가 같을 때만 승인하세요.';
    }else if(r.state==='approved'){
      approve.hidden=true;
      target.textContent='연결됨 · 지금 아이폰에서 측정하세요. 완료되면 이 화면에 표시됩니다.';
    }
    timer=setTimeout(()=>poll(version),1600);
   }catch(e){if(version===serial)stop(e.message)}
 }
 start.onclick=async()=>{
   if(blocked()){target.textContent='새 상담 또는 빈 측정 화면에서 연결하세요.';return}
   const version=++serial;
   start.disabled=true;end.hidden=false;
   target.textContent='연결번호를 발급하고 있습니다.';
   try{
     const r=await call('open',{kind,customer});
     if(version!==serial){call('cancel',{id:r.id,customer},true).catch(()=>{});return}
     session=r.id;
     expires=setTimeout(()=>stop('연결 시간이 지났습니다.'),r.ttl*1000);
     target.textContent='연결번호 '+r.pin.match(/.{4}/g).join(' ')+' · 5분 안에 BVDepth의 매장 PC 연결에 입력하세요.';
     timer=setTimeout(()=>poll(version),1200);
   }catch(e){if(version===serial)stop(e.message)}
 };
 end.onclick=()=>stop('연결을 취소했습니다.');
 approve.onclick=()=>{
   if(!session||!match)return;
   clearTimeout(timer);approve.hidden=true;
   // Invalidate an in-flight pre-approval poll.
   poll(++serial,'approve');
 };
 for(const id of ['clear','remove','demo','example']){
   const b=el(id);if(b)b.addEventListener('click',()=>stop(),true);
 }
 field.addEventListener('input',()=>stop());
 window.addEventListener('pagehide',()=>stop());
})();
