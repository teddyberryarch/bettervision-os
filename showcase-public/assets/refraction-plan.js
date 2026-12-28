// Explicit workflow prerequisites, never calculates a new spectacle Rx.
// Test order is an experimental record plan, not an approved clinical protocol.
'use strict';
const BVRefractionPlan=(()=>{
 const policy='BV-REFRACTION-PLAN-1';
 const titles={sphere:'구면도수', 'jcc-axis':'난시 축','jcc-power':'난시 도수',duochrome:'적녹',subjective:'단안 자각 확인',balance:'양안균형','phoria-far':'원거리 사위','phoria-near':'근거리 사위','near-add':'근용 가입도','near-va':'근용 교정시력',corrected:'교정시력'};
 function inspect(v,step,report){
  const family=step.id.slice(0,-2),eye=step.eye,item=id=>report.items.find(i=>i.id===id),has=id=>item(id)?.status==='confirmed'||item(id)?.status==='excluded';
  const todo=[];
  function require(ids){for(const id of ids){const p=item(id);if(p&&!has(id))todo.push({step:id,label:p.label+' · '+p.eye})}}
  if(family==='sphere')require(['unaided-'+eye,'objective-'+eye]);
  if(family==='jcc-axis')require(['sphere-'+eye]);
  if(family==='jcc-power')require(['sphere-'+eye,'jcc-axis-'+eye]);
  if(family==='duochrome')require(['sphere-'+eye,'jcc-axis-'+eye,'jcc-power-'+eye]);
  if(family==='subjective')require(['sphere-'+eye,'jcc-axis-'+eye,'jcc-power-'+eye,'duochrome-'+eye]);
  if(['balance','phoria-far','phoria-near','near-add','near-va'].includes(family))require(['subjective-R','subjective-L']);
  if(family==='near-va')require(['near-add-R','near-add-L']);
  if(family==='corrected')require(eye==='B'?['subjective-R','subjective-L']:['subjective-'+eye]);
  const open=(report.analysis?.open||[]).filter(f=>f.step===step.id);
  const attempts=v.events.filter(o=>o.step===step.id&&o.state!=='deferred');
  const last=attempts[attempts.length-1];
  const near=family.startsWith('near-');
  const context=near&&v.config.workingDistanceCm===null;
  const note=family==='sphere'?'타각 및 초기 시력 원본, 실제 제시 조건과 응답을 대조합니다.':family==='jcc-axis'||family==='jcc-power'?'검사자가 실제 제시한 렌즈 조건 A/B와 응답을 보존합니다. 축·도수의 자동 변경값은 제시하지 않습니다.':family==='balance'?'양안의 실제 확인값 및 우안/좌안 조건을 대조합니다.':near?'검사자가 확인한 용도·작업거리와 실제 검사거리, 근용 결과를 대조합니다.':'실제 실시한 검사 결과와 조건을 기록합니다.';
  // Candidate repeat uses existing recorded A/B values only; no new power.
  const repeat=open.length&&last?.a&&['compare','color'].includes(step.type)?{a:last.a,b:last.b}:null;
  const action=todo.length?'check-prerequisite':open.length?'review-evidence':last?.response==='unsure'?'recheck-response':context?'record-context':last?.state==='confirmed'?'operator-confirmed':'collect';
  return {policy,family,label:titles[family]||step.label,action,todo,open:open.map(f=>({id:f.id,refs:f.refs})),context,repeat,note};
 }
 return {policy,inspect}
})();
if(typeof module!=='undefined')module.exports=BVRefractionPlan;
