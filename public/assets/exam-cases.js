// Synthetic, non-patient QA fixture cases. Expected labels are software QA,
// not clinician-labelled data and not a measurement of clinical performance.
'use strict';
const BVExamCases=(()=>{
 const E=typeof module!=='undefined'?require('./exam-core'):BVExam;
 const Q=typeof module!=='undefined'?require('./exam-evidence'):BVEvidence;
 const a={S:-1,C:0,A:null}, b={S:-1.25,C:0,A:null};
 const plus={S:-2,C:1,A:90},minus={S:-1,C:-1,A:180};
 const config={use:'far',glasses:false,near:false,hold:false,complaints:[],objectiveMethod:'autoref',workingDistanceCm:null};
 const spec=id=>E.steps(config).find(k=>k.id===id);
 function trial(step,a,b,response,method='manual',state='continue'){return {step,elapsedMs:0,state,response,a,b,value:null,reason:null,method,distanceCm:null}}
 function create(id,title,desc,events,expected){
  const protocol=E.normalize({format:E.format2,config,events:events.map((e,i)=>({...e,elapsedMs:i})),resumeFrom:null,policy:Q.policy,review:[]});
  return {id,title,desc,protocol,expected}
 }
 const compare=(s,x,y,r)=>trial(s,x,y,r),color=(x,r)=>trial('duochrome-R',x,null,r),rx=(s,x,method,state)=>trial(s,x,null,'observed',method,state);
 const cases=[
  create('C01','순서를 바꿔도 같은 조건 선택','같은 도수 쌍을 반대 순서로 제시했지만 같은 렌즈 조건을 선택.',[compare('sphere-R',a,b,'first'),compare('sphere-R',b,a,'second')],[]),
  create('C02','반대 순서에서 선택 변화','같은 기록 조건에서 선택이 서로 달라짐.',[compare('sphere-R',a,b,'first'),compare('sphere-R',b,a,'first')],['response-variation:sphere-R:1.2']),
  create('C03','동일 도수의 표기 차이','두 원주 기호 표기가 같은 광학 도수를 뜻하지만 한 조건을 선택.',[compare('jcc-power-R',plus,minus,'first')],['equal-power-choice:jcc-power-R:1']),
  create('C04','동일 도수에서 같다고 응답','동일 도수 표기를 비교하고 차이 없다고 응답.',[compare('jcc-power-R',plus,minus,'same')],[]),
  create('C05','조건 변경은 직접 비교하지 않음','도수 쌍 자체가 달라진 두 시도.',[compare('sphere-R',a,b,'first'),compare('sphere-R',a,minus,'second')],[]),
  create('C06','좌우안 분리','우안과 좌안은 같은 도수라도 다른 비교 그룹.',[compare('sphere-R',a,b,'first'),compare('sphere-L',a,b,'second')],[]),
  create('C07','적녹 응답 변동','같은 기록 도수에서 적녹 응답 변화.',[color(a,'red'),color(a,'green')],['response-variation:duochrome-R:1.2']),
  create('C08','타각 도수의 표기 변환','동일 광학 도수의 다른 원주·축 표기.',[rx('objective-R',plus),rx('objective-R',minus)],[]),
  create('C09','타각 원본의 수치 변화','같은 단계의 서로 다른 두 원본 값.',[rx('objective-R',a),rx('objective-R',b)],['record-value-change:objective-R:1.2']),
  create('C10','CSV 대조 확인은 추가 실측이 아님','가져온 수치를 그대로 대조 확인함.',[rx('objective-R',a,'csv','continue'),rx('objective-R',a,'csv','confirmed')],[]),
  create('C11','양안균형은 좌·우 조건 고정','A/B는 우안·좌안이므로 같은 값이어도 단안 비교로 해석하지 않음.',[compare('balance-B',a,a,'first')],[]),
  create('C12','불확실 응답과 명시적 응답 구분','불확실 응답은 방향 선택에 포함하지 않음.',[compare('jcc-axis-R',a,b,'unsure'),compare('jcc-axis-R',a,b,'second')],[]),
  create('C13','두 유형의 검토 근거','동일 광학 도수 쌍의 선택 응답 변화.',[compare('jcc-power-L',plus,minus,'first'),compare('jcc-power-L',minus,plus,'second')],['response-variation:jcc-power-L:1.2','equal-power-choice:jcc-power-L:1.2']),
  create('C14','동일 난시 축 방향','0°와 180°는 같은 축 방향.',[rx('objective-L',{S:-1,C:-1,A:0}),rx('objective-L',minus)],[]),
  create('C15','서로 다른 날짜나 조건을 추정하지 않음','선택과 무관한 다른 검사 단계.',[compare('sphere-R',a,b,'first'),compare('jcc-axis-R',a,b,'second')],[]),
  create('C16','같음 응답과 선택 응답 변화','같은 기록 조건에서 같다는 응답과 선택 응답 기록.',[compare('sphere-L',a,b,'same'),compare('sphere-L',a,b,'first')],['response-variation:sphere-L:1.2'])
 ];
 function inputCases(){return cases.map(({id,protocol})=>({id,protocol}))}
 function enginePredictions(){return cases.map(c=>({id:c.id,issues:Q.analyze(c.protocol,E.steps(c.protocol.config)).issues.map(x=>x.id)}))}
 function score(predictions){
  if(!Array.isArray(predictions)||predictions.length!==cases.length)throw Error('모든 가상 사례의 결과를 입력하세요.');
  const seen=new Set(),by=new Map();
  for(const p of predictions){
   if(!p||Array.isArray(p)||typeof p!=='object'||Object.keys(p).length!==2||!Object.hasOwn(p,'id')||!Object.hasOwn(p,'issues')||!cases.some(c=>c.id===p.id)||seen.has(p.id)||!Array.isArray(p.issues)||p.issues.length>180||p.issues.some(x=>typeof x!=='string'||x.length>1000)||new Set(p.issues).size!==p.issues.length)throw Error('예측 자료 형식을 확인하세요.');
   by.set(p.id,p.issues);seen.add(p.id)
  }
  let tp=0,fp=0,fn=0,correct=0;
  const items=cases.map(c=>{const p=by.get(c.id),missing=c.expected.filter(x=>!p.includes(x)),extra=p.filter(x=>!c.expected.includes(x));tp+=c.expected.length-missing.length;fp+=extra.length;fn+=missing.length;if(!missing.length&&!extra.length)correct++;return {id:c.id,pass:!missing.length&&!extra.length,expected:c.expected,predicted:p,missing,extra}});
  return {dataset:'BV-SYNTHETIC-QA-1',cases:cases.length,correct,tp,fp,fn,precision:tp+fp?tp/(tp+fp):null,recall:tp+fn?tp/(tp+fn):null,items}
 }
 return {cases,inputCases,enginePredictions,score}
})();
if(typeof module!=='undefined')module.exports=BVExamCases;
