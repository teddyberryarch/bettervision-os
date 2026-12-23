// Opened from a customer profile or the desk. No face data goes to this API.
(()=>{
 if(location.protocol==='file:'){$('desk').hidden=true;return}
 const id=new URLSearchParams(location.search).get('customer');
 if(!id||!/^\d+$/.test(id))return;
 const cid=Number(id);
 let allowed=false,busy=false,stored='',ended=false;
 const action=$('attach'),note=$('commitNote');
 $('identity').textContent='손님과 동의 상태를 확인하고 있습니다.';
 $('demo').hidden=true;
 $('clear').onclick=()=>{
  if(busy||(!sample&&records.size&&!window.confirm('비교를 끝내고 손님 선택 화면으로 돌아갈까요?')))return;
  location.replace('counter.html');
 };
 $('clear').textContent='상담 종료';
 function payload(){return JSON.stringify({...snapshot(),customer_id:cid})}
 syncVisit=()=>{
  action.disabled=!allowed||busy||sample||!favorite||hasPending()||stored===payload();
  note.textContent=busy?'저장 중입니다.':!allowed?'저장하려면 소속 매장에서 기록 동의를 확인하세요.':
    sample?'가상 예시는 저장할 수 없습니다.':!favorite?'선호 조합을 선택하면 저장할 수 있습니다.':
    hasPending()?'조정 후 착용감을 확인하거나 지워 주세요.':stored===payload()?'저장한 상담입니다.':'착용감과 선택만 저장합니다. 단면 코드와 영상은 보내지 않습니다.';
 };
 window.addEventListener('pagehide',()=>{ended=true;allowed=false;$('identity').textContent='';$('lastVisit').textContent='';$('nextLinks').hidden=true;action.hidden=true});
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 action.onclick=async()=>{
  if(action.disabled||!allowed||busy||sample||!favorite||hasPending()||ended)return;
  const body=payload();
  busy=true;syncVisit();
  try{
   const result=await fetch('/api/try-on',{method:'POST',headers:{'Content-Type':'application/json'},body});
   const data=await result.json();
   if(ended)return;
   if(!result.ok||!data.ok)throw Error(data.error||'저장 실패');
   stored=body;
   $('lastVisit').textContent='상담 #'+data.id+' 저장 · '+data.summary;
   busy=false;syncVisit();
  }catch(e){busy=false;syncVisit();note.textContent='저장을 확인할 수 없습니다. 이력과 동의 상태를 확인하세요.'}
 };
 fetch('/api/try-on?customer_id='+cid,{cache:'no-store'}).then(r=>r.json()).then(d=>{
  if(ended)return;
  if(!d.ok||d.customer.id!==cid)throw Error();
  $('identity').textContent=d.customer.store+' / '+d.customer.name+' 님 · 손님 #'+cid;
  $('timeline').href='profile.html?id='+cid;
  $('goFit').href='fit.html?customer='+cid;
  $('nextLinks').hidden=false;
  allowed=d.consent===true;
  action.hidden=false;
  if(d.visits[0])$('lastVisit').textContent='최근 상담 #'+d.visits[0].id+' · '+d.visits[0].summary;
  syncVisit();
 }).catch(()=>{if(!ended)$('identity').textContent='손님을 연결할 수 없어 비교만 가능합니다. 접객 데스크에서 다시 선택하세요.'});
})();
