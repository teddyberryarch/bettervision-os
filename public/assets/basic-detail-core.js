// Shared detailed evidence from the existing guided examiner, mounted in the basic wizard.
// Records real presentations; never generates a lens change, clinical threshold, or prescription.
'use strict';
const BVBasicDetail=(()=>{
 const E=typeof module!=='undefined'?require('./exam-core'):BVExam;
 const J=typeof module!=='undefined'?require('./exam-decision'):BVDecision;
 const Q=typeof module!=='undefined'?require('./exam-evidence'):BVEvidence;
 const format='BV-BASIC-DETAIL-1',maxTrials=60;
 const kinds={sphere:'구면·운무 비교','jcc-axis':'JCC 축 비교','jcc-power':'JCC 도수 비교',duochrome:'적녹 반응',balance:'양안균형 비교'};
 const responses={first:'첫 번째',second:'두 번째',same:'같음',red:'적색',green:'녹색',balanced:'균형',unsure:'불확실'};
 const requiredCheck={sphere:'sphere','jcc-axis':'jcc','jcc-power':'jcc',duochrome:'color',balance:'balance'};
 const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
 const need=(b,msg='비교 조건과 실제 검사 응답을 확인하세요.')=>{if(!b)throw Error(msg)};
 const keys=(v,ks)=>need(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k)));
 function step(t){return {id:t.kind+'-'+t.eye,label:kinds[t.kind],eye:t.eye,type:t.kind==='duochrome'?'color':'compare'}}
 const event=t=>({step:step(t).id,elapsedMs:0,state:'continue',response:t.response,a:t.a,b:t.b,value:null,reason:null,method:'manual',distanceCm:null});
 const ctx=(t,ref)=>({ref,method:t.method,instrument:t.instrument,target:t.target,distanceCm:t.distanceCm,acuityA:t.acuityA,acuityB:t.acuityB});
 function trial(t){
  keys(t,['id','kind','eye','a','b','response','method','instrument','target','distanceCm','acuityA','acuityB']);
  need(typeof t.id==='string'&&uuid.test(t.id)&&Object.hasOwn(kinds,t.kind)&&(t.kind==='balance'?t.eye==='B':['R','L'].includes(t.eye)));
  const ev=E.observation(event(t),step(t)),c=J.context(ctx(t,1),[ev]);
  return {id:t.id.toLowerCase(),kind:t.kind,eye:t.eye,a:ev.a,b:ev.b,response:ev.response,method:c.method,instrument:c.instrument,target:c.target,distanceCm:c.distanceCm,acuityA:c.acuityA,acuityB:c.acuityB};
 }
 function groupKey(t){
  const lenses=[JSON.stringify(Q.canonical(t.a)),JSON.stringify(Q.canonical(t.b))];if(t.eye!=='B')lenses.sort();
  return JSON.stringify([t.kind,t.eye,t.method,t.instrument,t.target,t.distanceCm,...lenses])
 }
 function analyze(trials){
  const grouped=new Map();for(const t of trials){const k=groupKey(t);if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(t)}
  return [...grouped.values()].map(rows=>{
   const last=rows.at(-1),events=rows.map(event),decision=J.inspect({events,decision:{contexts:rows.map((r,i)=>ctx(r,i+1)),functional:[]}},step(last));
   const issue=['repeat-review','check-condition'].includes(decision.action);
   return {id:last.id,kind:last.kind,eye:last.eye,count:rows.length,decision,issue};
  })
 }
 function empty(){return {format,trials:[],functional:[],review:[]}}
 function normalize(v){
  keys(v,['format','trials','functional','review']);need(v.format===format&&Array.isArray(v.trials)&&v.trials.length<=maxTrials&&Array.isArray(v.functional)&&v.functional.length<=J.maxFunctional&&Array.isArray(v.review));
  const trials=v.trials.map(trial),functional=v.functional.map(J.functionalRecord),ids=[...trials,...functional].map(x=>x.id);need(new Set(ids).size===ids.length,'같은 원본을 중복 기록할 수 없습니다.');
  const issues=analyze(trials).filter(x=>x.issue),by=new Map();
  for(const r of v.review){keys(r,['id','reason']);need(issues.some(x=>x.id===r.id)&&Q.reasons.includes(r.reason)&&!by.has(r.id),'변경된 비교 근거는 다시 확인하세요.');by.set(r.id,r.reason)}
  return {format,trials,functional,review:issues.filter(x=>by.has(x.id)).map(x=>({id:x.id,reason:by.get(x.id)}))}
 }
 function append(v,t){
  const prior=normalize(v),trials=[...prior.trials,trial(t)],valid=new Set(analyze(trials).filter(x=>x.issue).map(x=>x.id));
  return normalize({...prior,trials,review:prior.review.filter(r=>valid.has(r.id))})
 }
 function pending(v,checks){
  const checked=new Set(v.review.map(x=>x.id)),out=analyze(v.trials).filter(x=>x.issue&&!checked.has(x.id)).map(x=>kinds[x.kind]+' '+E.sides[x.eye]+' 비교 조건·응답 검토');
  for(const k of new Set(v.trials.map(t=>requiredCheck[t.kind])))if(checks[k]!=='performed')out.push(({sphere:'구면',jcc:'난시',color:'적녹',balance:'양안균형'}[k])+' 기록된 검사 결과 확인');
  if(v.functional.some(o=>o.status==='deferred'&&o.reason!=='notindicated'))out.push('보류된 추가 기능검사 확인');
  return out
 }
 return {format,maxTrials,kinds,responses,requiredCheck,empty,trial,analyze,normalize,append,pending};
})();
if(typeof module!=='undefined')module.exports=BVBasicDetail;
