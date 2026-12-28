// Authored software demonstrations. Not patient records or clinical recommendations.
'use strict';
const BVExamDemo=(()=>{
 const E=typeof module!=='undefined'?require('./exam-core'):BVExam;
 const Q=typeof module!=='undefined'?require('./exam-evidence'):BVEvidence;
 const J=typeof module!=='undefined'?require('./exam-decision'):BVDecision;
 const R=typeof module!=='undefined'?require('./exam-route'):BVRoute;
 const labels={basic:'일반 검안 · 결과 기록',near:'근거리 불편 · 검사 범위 검토',conflict:'반복 응답 불일치 · 재확인'};
 const rx={R:{S:-1.25,C:-.5,A:90},L:{S:-1,C:0,A:null}};
 const plus={...rx.R,S:-1};
 function create(kind){
  if(!Object.hasOwn(labels,kind))throw Error('가상 검사 선택을 확인하세요.');
  const near=kind==='near',conflict=kind==='conflict';
  const c=E.config({use:near?'screen':'far',near:false,glasses:false,hold:false,complaints:near?['fatigue','near']:['blur'],objectiveMethod:'autoref',workingDistanceCm:near?60:null});
  const v={format:E.format6,config:c,events:[],resumeFrom:null,policy:Q.policy,review:[],chartRuns:[],decision:J.empty(),route:R.empty()};
  for(const s of E.steps(c)){
   const r=rx[s.eye]||rx.R;let e={step:s.id,elapsedMs:v.events.length*1000,state:'confirmed',response:'observed',a:null,b:null,value:null,reason:null,method:'manual',distanceCm:null};
   if(s.optional){e={...e,state:'deferred',response:null,reason:'not-indicated'}}
   else if(s.type==='rx')e.a={...r};
   else if(s.type==='acuity'){e.value=s.id.startsWith('unaided')?.5:1;e.distanceCm=400}
   else if(s.type==='compare'){e.a={...r};e.b={...r};e.response='same'}
   if(conflict&&s.id==='sphere-R'){
    e={...e,state:'continue',a:{...rx.R},b:{...plus},response:'first'};
    v.events.push(e,{...e,elapsedMs:e.elapsedMs+1000,a:{...plus},b:{...rx.R},response:'first'});
    break
   }
   if(near&&s.optional&&s.id==='balance-B')break;
   v.events.push(e)
  }
  return E.normalize(v);
 }
 return {labels,create}
})();
if(typeof module!=='undefined')module.exports=BVExamDemo;
