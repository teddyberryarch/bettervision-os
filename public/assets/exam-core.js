// BV-EXAM-1: observation and workflow contract, not a clinical protocol.
// No automatic lens changes, clinical thresholds, diagnosis or prescription.
'use strict';
const BVExam=(()=>{
 const format='BV-EXAM-1',format2='BV-EXAM-2',format3='BV-EXAM-3',format4='BV-EXAM-4',format5='BV-EXAM-5',format6='BV-EXAM-6';
 const route=()=>typeof module!=='undefined'?require('./exam-route'):BVRoute;
 const instrument=()=>typeof module!=='undefined'?require('./instrument-core'):BVInstrument;
 const decision=()=>typeof module!=='undefined'?require('./exam-decision'):BVDecision;
 const chart=()=>typeof module!=='undefined'?require('./chart-core'):BVChart;
 const evidence=()=>typeof module!=='undefined'?require('./exam-evidence'):BVEvidence;
 const device=()=>typeof module!=='undefined'?require('./exam-device-core'):BVExamDevice;
 const uses=['far','near','screen','mixed'];
 const complaints=['blur','fatigue','near','adaptation','other'];
 const decisions=['continue','confirmed','deferred'];
 const replies=['observed','first','second','same','red','green','balanced','unsure'];
 const reasons=['not-indicated','unable','equipment','refer','other'];
 const sides={R:'우안',L:'좌안',B:'양안'};
 const check=(v,m='검안 기록의 구조를 확인하세요.')=>{if(!v)throw Error(m)};
 const keys=(v,ks)=>check(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k)));
 const one=(v,opts)=>{check(opts.includes(v));return v};
 function number(v,lo,hi){check(typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi);return v===0?0:v}
 function rx(v){keys(v,['S','C','A']);const S=number(v.S,-25,25),C=number(v.C,-8,8);const A=v.A===null&&C===0?null:number(v.A,0,180);check(A===null||Number.isInteger(A));return {S,C,A}}
 function config(v){
  keys(v,['use','glasses','near','hold','complaints','objectiveMethod','workingDistanceCm']);
  check(['glasses','near','hold'].every(k=>typeof v[k]==='boolean'));
  check(Array.isArray(v.complaints)&&v.complaints.length<=complaints.length&&new Set(v.complaints).size===v.complaints.length&&v.complaints.every(k=>complaints.includes(k)));
  return {use:one(v.use,uses),glasses:v.glasses,near:v.near,hold:v.hold,complaints:complaints.filter(k=>v.complaints.includes(k)),objectiveMethod:one(v.objectiveMethod,['autoref','retinoscopy','other']),workingDistanceCm:v.workingDistanceCm===null?null:number(v.workingDistanceCm,1,2000)};
 }
 function steps(c){
  const out=[];function add(id,label,type,eyes=['R','L'],optional=false){for(const eye of eyes)out.push({id:id+'-'+eye,label,eye,type,optional})}
  if(c.glasses)add('lensmeter','현용 안경 렌즈미터','rx');
  add('unaided','나안 원거리 시력','acuity');
  if(c.glasses)add('habitual','현용 원거리 시력','acuity');
  add('objective','타각 굴절검사','rx');
  add('sphere','운무·구면도수 확인','compare');
  add('jcc-axis','크로스실린더 축','compare',undefined,true);
  add('jcc-power','크로스실린더 도수','compare',undefined,true);
  add('duochrome','적녹검사','color',undefined,true);
  add('subjective','단안 자각검사 확인값','rx');
  add('balance','양안균형','compare',['B'],true);
  add('phoria-far','원거리 사위','phoria',['B'],true);
  add('phoria-near','근거리 사위','phoria',['B'],true);
  if(c.near){add('near-add','근용 가입도 확인','add',['R','L']);add('near-va','근용 교정시력','acuity',['B'])}
  add('corrected','원거리 교정시력','acuity',['R','L','B']);
  return out
 }
 function plan(v){return steps(v.format===format6?{...v.config,near:route().hasNear(v)}:v.config)}
 function observation(v,step){
  const hasCapture=Object.hasOwn(v||{},'capture');
  keys(v,['step','elapsedMs','state','response','a','b','value','reason','method','distanceCm',...(hasCapture?['capture']:[])]);
  check(v.step===step.id);const elapsedMs=number(v.elapsedMs,0,86400000);check(Number.isInteger(elapsedMs));
  const state=one(v.state,decisions),response=v.response===null?null:one(v.response,replies);
  const method=one(v.method,['manual','csv','instrument']);
  const reason=v.reason===null?null:one(v.reason,reasons);
  if(state==='deferred'){
   check(!hasCapture);check(reason!==null&&response===null&&v.a===null&&v.b===null&&v.value===null&&method==='manual'&&v.distanceCm===null);
   return {step:v.step,elapsedMs,state,response,a:null,b:null,value:null,reason,method,distanceCm:null}
  }
  check(reason===null&&response!==null);
  check(!(state==='confirmed'&&response==='unsure'),'불확실 응답은 단계 확인으로 기록할 수 없습니다.');
  check(method==='manual'||method==='csv'&&step.id.startsWith('objective-')||method==='instrument'&&(step.id.startsWith('objective-')||step.id.startsWith('lensmeter-')));
  let a=null,b=null,value=null;
  if(step.type==='rx'){
   check(response==='observed'||response==='unsure');a=rx(v.a);check(v.b===null&&v.value===null);
  }else if(step.type==='compare'){
   check(['first','second','same','unsure'].includes(response));a=rx(v.a);b=rx(v.b);check(v.value===null);
  }else if(step.type==='color'){
   check(['red','green','balanced','unsure'].includes(response));a=rx(v.a);check(v.b===null&&v.value===null);
  }else{
   check(response==='observed'||response==='unsure');check(v.a===null&&v.b===null);
   // Only encoding limits: these are not normal ranges or clinical decision cutoffs.
   const bounds={acuity:[0,5],phoria:[-100,100],add:[0,4]}[step.type];
   value=number(v.value,...bounds);
  }
  const distanceCm=['acuity','phoria','add'].includes(step.type)?number(v.distanceCm,1,2000):null;
  check(distanceCm!==null||v.distanceCm===null);
  let capture=null;
  if(hasCapture){check(['csv','instrument'].includes(method)&&response==='observed','장비 출처는 실제 관찰에만 기록합니다.');capture=method==='csv'?device().capture(v.capture):instrument().capture(v.capture);if(method==='instrument')check(instrument().validStep(step.id,capture),'장비 종류와 검사 단계가 다릅니다.')}
  if(method==='instrument')check(hasCapture,'장비 입력 출처가 필요합니다.');
  return {step:v.step,elapsedMs,state,response,a,b,value,reason,method,distanceCm,...(hasCapture?{capture}: {})}
 }
 function normalize(v){
  const routeVersion=v.format===format6,instrumentVersion=v.format===format5||routeVersion,decisionVersion=v.format===format4||instrumentVersion,chartVersion=v.format===format3||decisionVersion,enhanced=v.format===format2||chartVersion;
  keys(v,['format','config','events','resumeFrom',...(enhanced?['policy','review']:[]),...(chartVersion?['chartRuns']:[]),...(decisionVersion?['decision']:[]),...(routeVersion?['route']:[])]);check(v.format===format||enhanced);
  check(v.resumeFrom===null||(Number.isSafeInteger(v.resumeFrom)&&v.resumeFrom>0&&v.resumeFrom<=2147483647));
  const c=config(v.config),r=routeVersion?route().normalize(v.route,c,Array.isArray(v.events)?v.events.length:0):null,examPlan=plan({format:v.format,config:c,route:r}),by=new Map(examPlan.map(s=>[s.id,s]));
  check(Array.isArray(v.events)&&(v.events.length>0||chartVersion&&Array.isArray(v.chartRuns)&&v.chartRuns.length>0||decisionVersion&&Array.isArray(v.decision?.functional)&&v.decision.functional.length>0)&&v.events.length<=180,'검사 시도는 1~180개까지 저장합니다.');
  let last=-1;
  const events=v.events.map((e,i)=>{check(e&&by.has(e.step));if(r?.changes.some(x=>x.type==='add-near')&&/^near-(?:add|va)-/.test(e.step))check(i>=r.changes.find(x=>x.type==='add-near').atEvent,'근용 검사 추가 전의 기록입니다.');const o=observation(e,by.get(e.step));check(o.elapsedMs>=last,'기록 순서를 확인하세요.');last=o.elapsedMs;return o});
  const captures=new Map(),rows=new Set(),samples=new Set();
  for(const o of events){
   if(!o.capture)continue;
   check(enhanced&&(!['instrument'].includes(o.method)||instrumentVersion),'장비 기록 버전을 확인하세요.');
   const cap=o.capture,id=cap.batch+':'+cap.row,sample=cap.batch+':'+o.step+':'+cap.reading;
   if(o.state==='continue'){
    check(!rows.has(id)&&!samples.has(sample),'동일 파일의 검안 원본이 중복되었습니다.');rows.add(id);samples.add(sample);captures.set(id,o);
   }else{
    const origin=captures.get(id);
    check(origin&&origin.method===o.method&&origin.step===o.step&&JSON.stringify(origin.capture)===JSON.stringify(cap)&&JSON.stringify(origin.a)===JSON.stringify(o.a),'확인할 파일 원본과 수치가 일치하지 않습니다.');
   }
  }
  const norm={format:v.format,config:c,events,resumeFrom:v.resumeFrom};
  if(chartVersion){const C=chart();check(Array.isArray(v.chartRuns)&&v.chartRuns.length<=C.maxRuns,'시표 기록은 최대 12회입니다.');norm.chartRuns=v.chartRuns.map(C.normalize);check(new Set(norm.chartRuns.map(r=>r.id)).size===norm.chartRuns.length&&norm.chartRuns.every(r=>by.get(r.step)?.type==='acuity'),'시표 검사 단계 또는 중복 기록을 확인하세요.')}
  if(routeVersion)norm.route=r;
  if(decisionVersion)norm.decision=decision().normalize(v.decision,events);
  if(enhanced){const e=evidence();check(v.policy===e.policy,'판단 근거 버전을 확인하세요.');norm.policy=e.policy;norm.review=e.normalizeReview(v.review,e.analyze(norm,examPlan))}
  return norm
 }
 function latest(v,id){return v.events.filter(e=>e.step===id).at(-1)||null}
 function pair(v,id){
  const R=latest(v,id+'-R'),L=latest(v,id+'-L');
  return R?.state==='confirmed'&&L?.state==='confirmed'&&R.a&&L.a?{R:R.a,L:L.a}:null
 }
 function source(v){const a=['R','L'].map(e=>latest(v,'objective-'+e));if(v.format===format5||v.format===format6){const sources=a.map(e=>e?.method||'manual');return sources.every(x=>x==='instrument')?'instrument':new Set(sources).size>1?'mixed':sources[0]}return a.every(e=>e?.method==='csv')?'csv':'manual'}
 function report(v){
  const examPlan=plan(v),items=[],flags=[];
  for(const s of examPlan){
   const attempts=v.events.filter(e=>e.step===s.id),last=attempts.at(-1);
   let status='missing';
   if(last?.state==='confirmed')status='confirmed';
   if(last?.state==='continue')status='review';
   if(last?.state==='deferred')status=s.optional&&last.reason==='not-indicated'?'excluded':'blocked';
   const label=s.label+' · '+sides[s.eye];
   if(status==='review')flags.push({step:s.id,label,reason:last.response==='unsure'?'불확실 응답: 검사자 재확인 필요':'검사자 확인 대기'});
   if(status==='blocked')flags.push({step:s.id,label,reason:'보류 기록: 완료 여부를 확인하세요.'});
   if(status==='missing')flags.push({step:s.id,label,reason:'아직 기록되지 않았습니다.'});
   const observed=attempts.filter(e=>e.a&&e.state!=='deferred'&&e.response==='observed');
   if(v.format===format&&s.type==='rx'&&observed.length>1&&JSON.stringify(observed[observed.length-1].a)!==JSON.stringify(observed[observed.length-2].a)){
    flags.push({step:s.id,label,reason:'최근 두 측정값이 서로 다릅니다. 기록 원본을 확인하세요.'});
   }
   items.push({...s,status,attempts:attempts.length});
  }
  if(v.config.hold)flags.unshift({step:null,label:'검사자 보류',reason:'추가 확인이 필요하다고 표시했습니다. 처방을 저장하지 않습니다.'});
  const scopePending=v.format===format6&&!route().hasNear(v)&&!route().nearReviewed(v)&&route().needsNear(v);
  if(scopePending)flags.push({step:null,label:'근용 검사 범위 검토',reason:'근거리 문진에 대한 검사자 실시 여부 확인이 필요합니다.'});
  const resolved=items.filter(i=>['confirmed','excluded'].includes(i.status)).length;
  const analysis=(v.format===format2||v.format===format3||v.format===format4||v.format===format5||v.format===format6)?evidence().review(evidence().analyze(v,examPlan),v.review):null;
  return {items,flags,resolved,total:items.length,next:items.find(i=>i.status==='review'||i.status==='blocked')?.id||analysis?.open[0]?.step||items.find(i=>i.status==='missing')?.id||null,ready:resolved===items.length&&!scopePending&&!v.config.hold&&!!pair(v,'objective')&&!!pair(v,'subjective')&&(!analysis||analysis.open.length===0),...(analysis?{analysis}:{})}
 }
 return {format,format2,format3,format4,format5,format6,uses,decisions,replies,reasons,sides,steps,plan,config,rx,observation,normalize,report,pair,source,latest}
})();
if(typeof module!=='undefined')module.exports=BVExam;
