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
// Reviewed, local import. The only outbound operation is the existing staff save action.
function readMobileVisit(raw){
 if(typeof raw!=='string'||raw.length>8192)throw Error('size');
 const data=JSON.parse(raw);
 const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
 const ratings=(v,hasKey)=>exact(v,hasKey?['key',...fields]:fields)&&fields.every(k=>labels[k].includes(v[k]));
 if(!exact(data,['source','choices','favorite','after'])||data.source!=='manual'||!Array.isArray(data.choices)||!data.choices.length||data.choices.length>9)throw Error('schema');
 const set=new Set();
 for(const row of data.choices){
  if(!ratings(row,true)||typeof row.key!=='string'||!/^[SML]{2}$/.test(row.key)||set.has(row.key))throw Error('row');
  set.add(row.key);
 }
 if(!set.has(data.favorite)||(data.after!==null&&!ratings(data.after,false)))throw Error('selection');
 return data
}
if(typeof document!=='undefined'&&document.getElementById('desk')?.insertAdjacentElement){
 const wrap=elem('div',''),link=elem('a','모바일 피팅 데모 열기 ↗'),note=elem('p','사진과 도수 없이 선택한 조합과 착용감만 읽습니다.');
 link.href='https://bettervision-mobile-lab.flowingchipmunk32.chatgpt.site';link.target='_blank';link.rel='noopener noreferrer';
 const pickFile=elem('input','');pickFile.type='file';pickFile.accept='.json,application/json';pickFile.hidden=true;
 const loadMobile=button('모바일 기록 읽기',()=>pickFile.click());
 wrap.className='line';wrap.append(link,loadMobile,pickFile,note);
 $('customerBar').insertAdjacentElement('afterend',wrap);
 const empty=()=>!records.size&&!sample&&!picked&&!favorite&&!$('code').value.trim()&&!$('code').readOnly;
 pickFile.onchange=async e=>{
  const file=e.target.files[0];pickFile.value='';if(!file)return;
  if(!empty()){note.textContent='새 상담에서만 읽을 수 있습니다.';return}
  try{
   if(file.size>8192)throw Error();
   const r=readMobileVisit(await file.text());
   if(!empty()||document.hidden)return;
   if(!window.confirm('현재 상담자의 기록이 맞습니까? 고객 식별 정보가 없는 파일입니다. '+r.choices.length+'개 조합, 선호 '+nameOf(r.favorite)+'를 불러옵니다.'))return;
   for(const {key,...rating} of r.choices)records.set(key,rating);
   favorite=r.favorite;selectPair(favorite);
   if(r.after){after=r.after;for(const k of fields)$('after_'+k).value=after[k];showReview()}
   note.textContent='가져왔습니다. 고객과 동의를 확인한 뒤 별도로 저장하세요.';
  }catch{note.textContent='모바일 결과에서 받은 착용감 JSON 파일을 확인하세요.'}
 };
}
