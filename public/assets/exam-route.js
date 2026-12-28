// BV-ROUTE-1: operator-led scope and transparent prompts, not a diagnostic algorithm.
'use strict';
const BVRoute=(()=>{
 const policy='BV-ROUTE-1',reasons={reported:'고객이 근거리 사용/불편을 보고함',operator:'검사자가 근용 검사 필요를 판단함'};
 const empty=()=>({policy,changes:[]});
 const check=(b,m='검사 범위 변경 이력을 확인하세요.')=>{if(!b)throw Error(m)};
 function normalize(v,config,eventCount){
  check(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===2&&v.policy===policy&&Array.isArray(v.changes)&&v.changes.length<=2);
  const changes=v.changes.map(x=>{check(x&&Object.keys(x).length===3&&['add-near','near-not-indicated'].includes(x.type)&&!config.near&&Object.hasOwn(reasons,x.reason)&&(x.type!=='near-not-indicated'||x.reason==='operator')&&Number.isInteger(x.atEvent)&&x.atEvent>=0&&x.atEvent<=eventCount);return {type:x.type,reason:x.reason,atEvent:x.atEvent}});
  check(new Set(changes.map(x=>x.type)).size===changes.length&&changes.every((x,i)=>i===0||changes[i-1].type==='near-not-indicated'&&x.type==='add-near'&&x.atEvent>=changes[i-1].atEvent));
  return {policy,changes}
 }
 function hasNear(v){return v.config.near||!!v.route?.changes?.some(x=>x.type==='add-near')}
 function needsNear(v){return ['near','screen','mixed'].includes(v.config.use)||v.config.complaints.includes('near')}
 function nearReviewed(v){return !!v.route?.changes?.some(x=>x.type==='near-not-indicated')}
 function addNear(v,reason){check(!hasNear(v)&&Object.hasOwn(reasons,reason));return normalize({policy,changes:[...(v.route?.changes||[]),{type:'add-near',reason,atEvent:v.events.length}]},v.config,v.events.length)}
 function declineNear(v){check(!hasNear(v)&&!nearReviewed(v));return normalize({policy,changes:[{type:'near-not-indicated',reason:'operator',atEvent:v.events.length}]},v.config,v.events.length)}
 const family=s=>s.slice(0,-2);
 function inspect(v,report){
  const items=report.items,missing=items.filter(x=>x.status==='missing'),resolved=x=>x&&['confirmed','excluded'].includes(x.status);
  const last=id=>v.events.filter(x=>x.step===id&&x.state!=='deferred').at(-1);
  const nearPrompt=!hasNear(v)&&!nearReviewed(v)&&needsNear(v);
  const prompts=[];
  for(const item of items.filter(x=>x.optional)){
   const f=family(item.id),eye=item.eye,refs=[],notes=[];
   const objective=last('objective-'+eye),lens=last('lensmeter-'+eye),sphere=last('sphere-'+eye);
   if(['jcc-axis','jcc-power'].includes(f)){
    if(objective?.a?.C!==undefined&&objective.a.C!==0){refs.push(v.events.indexOf(objective)+1);notes.push('타각 기록에 원주도수가 있음')}
    if(lens?.a?.C!==undefined&&lens.a.C!==0){refs.push(v.events.indexOf(lens)+1);notes.push('현용 렌즈 기록에 원주도수가 있음')}
   }
   if(f==='duochrome'&&(sphere?.response==='unsure'||report.analysis?.open.some(x=>x.step==='sphere-'+eye))){if(sphere)refs.push(v.events.indexOf(sphere)+1);notes.push('구면 검사 응답 또는 반복 근거 재확인 항목이 있음')}
   if(['balance','phoria-far','phoria-near'].includes(f)&&v.config.complaints.includes('fatigue'))notes.push('문진에서 피로감 선택');
   if(['balance','phoria-near'].includes(f)&&v.config.complaints.includes('near'))notes.push('문진에서 근거리 불편 선택');
   if(notes.length)prompts.push({step:item.id,label:item.label,eye,status:item.status,refs:[...new Set(refs)],notes})
  }
  const open=report.analysis?.open||[];
  const review=items.find(i=>i.status==='blocked'||i.status==='review')||items.find(i=>open.some(x=>x.step===i.id));
  const base={policy,nearPrompt,prompts,optionalMissing:missing.filter(x=>x.optional).map(x=>x.id),counts:{required:items.filter(x=>!x.optional).length,requiredResolved:items.filter(x=>!x.optional&&resolved(x)).length,optional:items.filter(x=>x.optional).length,optionalResolved:items.filter(x=>x.optional&&resolved(x)).length}};
  const next=(kind,step,why)=>({...base,next:{kind,step,why}});
  if(v.config.hold)return next('hold',review?.id||null,'검사자 보류 상태입니다. 자동 진행/처방 대신 추가 평가 계획을 확인하세요.');
  if(review)return next('review',review.id,'보류·미확인 시도 또는 반복 검토 원본을 먼저 확인합니다.');
  // Work through basic acquisition before scope decisions; clinical order remains operator-controlled.
  const first=missing.find(x=>['lensmeter','unaided','habitual','objective','sphere'].includes(family(x.id)));
  if(first)return next('basic',first.id,'기초 및 단안 구면 기록을 확인합니다.');
  // Review optional stages preceding a required confirmation: do not silently skip.
  const firstMissing=missing[0];
  if(firstMissing?.optional){const p=prompts.find(x=>x.step===firstMissing.id);return next(p?'consider':'scope',firstMissing.id,p?'기록된 근거가 있어 실시 여부를 검사자가 검토하세요.':'선택검사입니다. 실시 또는 해당 없음 판단을 직접 기록하세요.')}
  if(nearPrompt)return next('near-review',null,'근거리 사용/불편 문진이 있습니다. 근용 검사 추가 여부를 검사자가 판단하세요.');
  if(firstMissing)return next('basic',firstMissing.id,'남은 기본 검사 및 확인값을 기록합니다.');
  return next(report.ready?'ready':'review',null,report.ready?'기록 상태상 최종 검토 가능. 실제 임상 완료를 뜻하지 않습니다.':'확정 조건을 확인하세요.')
 }
 return {policy,reasons,empty,normalize,hasNear,needsNear,nearReviewed,addNear,declineNear,inspect}
})();
if(typeof module!=='undefined')module.exports=BVRoute;
