// BV-BASIC-1 / BV-BASIC-2: actual observations from the existing store wizard.
// No inferred measurements, automated clinical decisions, or clinical cutoffs.
'use strict';
const BVBasicExam=(()=>{
 const E=typeof module!=='undefined'?require('./exam-core'):BVExam;
 const I=typeof module!=='undefined'?require('./instrument-core'):BVInstrument;
 const Chart=typeof module!=='undefined'?require('./chart-core'):BVChart;
 const Detail=()=>typeof module!=='undefined'?require('./basic-detail-core'):BVBasicDetail;
 const format1='BV-BASIC-1',format2='BV-BASIC-2',format3='BV-BASIC-3',format4='BV-BASIC-4',format='BV-BASIC-5',eyes=['R','L'],checks=['sphere','jcc','color','balance'];
 const riskCodes=['r_va','r_dip','r_field','r_pain','r_dm'];
 function need(x,msg='검안 기록 형식을 확인하세요.'){if(!x)throw Error(msg)}
 function keys(o,ks){need(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k)))}
 function enumV(x,allowed){need(allowed.includes(x));return x}
 function value(x,min,max,label){if(x==null||x==='')return null;need(typeof x==='number'||typeof x==='string'&&/^[+-]?(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(x.trim()),label+' 수치를 확인하세요.');const n=Number(x);need(Number.isFinite(n)&&n>=min&&n<=max,label+' 입력 범위를 확인하세요.');return n===0?0:n}
 function single(v,label){if(v===null)return null;keys(v,['S','C','A']);const S=value(v.S,-25,25,label+' SPH'),C=value(v.C,-8,8,label+' CYL'),A=value(v.A,0,180,label+' AXIS');need(A===null||Number.isInteger(A),label+' 축을 정수로 기록하세요.');return S===null&&C===null&&A===null?null:{S,C,A}}
 function pair(v,label){keys(v,eyes);return Object.fromEntries(eyes.map(k=>[k,single(v[k],label+' '+k)]))}
 function completeEye(x){return !!x&&x.S!==null&&x.C!==null&&(x.C===0||x.A!==null)}
 function completePair(x){return eyes.every(k=>completeEye(x[k]))?Object.fromEntries(eyes.map(k=>[k,E.rx(x[k])])):null}
 function acuity(v,near=false){const names=near?['B','distanceCm']:['R','L',...(Object.hasOwn(v,'B')?['B']:[]),'distanceCm'];keys(v,names);return Object.fromEntries(names.map(k=>[k,k==='distanceCm'?value(v[k],1,2000,'검사 거리'):value(v[k],0,5,'시력 '+k)]))}
 function imports(v){need(Array.isArray(v)&&v.length<=6,'장비 출력은 한 방문에 최대 6번 가져올 수 있습니다.');return v.map((item)=>{
  keys(item,['kind','source','readings','selected']);need(Object.hasOwn(I.instruments,item.kind)&&Object.hasOwn(I.sources,item.source));need(Array.isArray(item.readings)&&item.readings.length>0&&item.readings.length<=I.max);
  const seen=new Set();const readings=item.readings.map((x,i)=>{keys(x,['row','reading','eye','rx']);need(x.row===i+1&&Number.isInteger(x.reading)&&x.reading>=1&&x.reading<=30&&eyes.includes(x.eye)&&!seen.has(x.eye+':'+x.reading));seen.add(x.eye+':'+x.reading);return {row:x.row,reading:x.reading,eye:x.eye,rx:E.rx(x.rx)}});
  need(item.selected&&Object.keys(item.selected).length>0&&Object.keys(item.selected).every(k=>eyes.includes(k)));
  const selected={};for(const k of eyes){if(!Object.hasOwn(item.selected,k))continue;const row=item.selected[k];need(readings.some(r=>r.row===row&&r.eye===k),'선택한 장비 결과와 원본이 다릅니다.');selected[k]=row}
  return {kind:item.kind,source:item.source,readings,selected}
 })}
 const chartNames={'unaided-R':'나안 우안','unaided-L':'나안 좌안','habitual-R':'현용 우안','habitual-L':'현용 좌안','corrected-R':'교정 우안','corrected-L':'교정 좌안','corrected-B':'교정 양안','near-va-B':'근용 교정 양안'};
 function chartSteps(intake,stage){
  const groups={va:['unaided-R','unaided-L',...(intake.glasses?['habitual-R','habitual-L']:[])],subjective:['corrected-R','corrected-L','corrected-B'],add:intake.near?['near-va-B']:[]};
  return stage?groups[stage]||[]:Object.values(groups).flat()
 }
 function normalizeRuns(runs,intake){
  need(Array.isArray(runs)&&runs.length<=Chart.maxRuns,'시표 응답 원본은 한 방문에 최대 '+Chart.maxRuns+'회까지 저장합니다.');
  const out=runs.map(Chart.normalize);const steps=chartSteps(intake);
  need(new Set(out.map(r=>r.id)).size===out.length&&out.every(r=>steps.includes(r.step)),'시표 검사 범위 또는 중복 기록을 확인하세요.');
  return out
 }
 function normalize(v){
  const v5=v?.format===format,v4=v5||v?.format===format4,v3=v4||v?.format===format3,v2=v3||v?.format===format2;
  keys(v,['format','intake','lensmeter','unaided','habitual','objective','subjective','corrected','checks','binocular','near','imports','hold',...(v2?['chartRuns']:[]),...(v3?['intakeRef','intakeRiskReviewed']:[]),...(v4?['detail']:[]),...(v5?['selfRefs']:[])]);need(v2||v.format===format1);
  if(v3)need((v.intakeRef===null||Number.isInteger(v.intakeRef)&&v.intakeRef>0&&v.intakeRef<=2147483647)&&typeof v.intakeRiskReviewed==='boolean'&&(!v.intakeRiskReviewed||v.intakeRef!==null));
  const i=v.intake;keys(i,['mode','use','glasses','near','risk','age']);need(typeof i.glasses==='boolean'&&typeof i.near==='boolean'&&typeof v.hold==='boolean');need(Array.isArray(i.risk)&&new Set(i.risk).size===i.risk.length&&i.risk.every(x=>riskCodes.includes(x)));
  const age=value(i.age,0,130,'나이');need(age===null||Number.isInteger(age));
  const intake={mode:enumV(i.mode,['new','re']),use:enumV(i.use,['far','near','vdt','drive']),glasses:i.glasses,near:i.near,risk:riskCodes.filter(x=>i.risk.includes(x)),age};
  keys(v.lensmeter,['pair','PD','ADD']);const lensmeter={pair:pair(v.lensmeter.pair,'렌즈미터'),PD:value(v.lensmeter.PD,1,100,'PD'),ADD:value(v.lensmeter.ADD,0,4,'현용 가입도')};
  keys(v.objective,['pair','method']);const objective={pair:pair(v.objective.pair,'타각'),method:enumV(v.objective.method,['autoref','retinoscopy','other',''])};
  keys(v.subjective,['pair','vd']);const subjective={pair:pair(v.subjective.pair,'자각'),vd:value(v.subjective.vd,1,40,'측정 정점거리')};
  keys(v.checks,checks);const reviewed=Object.fromEntries(checks.map(k=>[k,enumV(v.checks[k],['','performed','not-indicated','deferred'])]));need(reviewed.sphere!=='not-indicated','구면검사에는 해당 없음 대신 보류를 기록하세요.');
  keys(v.binocular,['status','far','near']);const binocular={status:enumV(v.binocular.status,['','observed','not-indicated','deferred']),far:value(v.binocular.far,-100,100,'원거리 사위'),near:value(v.binocular.near,-100,100,'근거리 사위')};need(binocular.status!=='not-indicated'||binocular.far===null&&binocular.near===null);
  keys(v.near,['ADD','acuity','review']);const near={ADD:value(v.near.ADD,0,4,'가입도'),acuity:acuity(v.near.acuity,true),review:enumV(v.near.review,['','performed','not-indicated','deferred'])};
  need(intake.near||near.ADD===null&&near.acuity.B===null&&near.acuity.distanceCm===null,'근용 검사 범위를 다시 선택하세요.');
  need(intake.glasses||!eyes.some(k=>lensmeter.pair[k]||v.habitual[k]!==''&&v.habitual[k]!=null)&&lensmeter.PD===null&&lensmeter.ADD===null,'기존 안경 검사 범위를 다시 선택하세요.');
  const unaided=acuity(v.unaided),habitual=acuity(v.habitual),corrected=acuity(v.corrected);
  need(Object.hasOwn(corrected,'B'));
  return {format:v.format,intake,lensmeter,unaided,habitual,objective,subjective,corrected,checks:reviewed,binocular,near,imports:imports(v.imports),hold:v.hold,...(v2?{chartRuns:normalizeRuns(v.chartRuns,intake)}:{}),...(v3?{intakeRef:v.intakeRef,intakeRiskReviewed:v.intakeRiskReviewed}:{}),...(v4?{detail:Detail().normalize(v.detail)}:{}),...(v5?{selfRefs:(typeof module!=='undefined'?require('./self-evidence-core'):BVSelfEvidence).refs(v.selfRefs)}:{})}
 }
 function provenance(v,kind='autoref'){const field=kind==='autoref'?v.objective.pair:v.lensmeter.pair;const out={};for(const k of eyes){const item=v.imports.filter(x=>x.kind===kind&&Object.hasOwn(x.selected,k)).at(-1);const row=item?.readings.find(r=>r.row===item.selected[k]);const same=!!row&&JSON.stringify(row.rx)===JSON.stringify(field[k]);out[k]=same?{source:item.source,row:row.row,reading:row.reading}:null}return out}
 function source(v){const p=provenance(v);return eyes.every(k=>p[k]&&['file','clipboard'].includes(p[k].source))?'csv':'manual'}
 // The shortcut is a UI scope decision, never a clinical recommendation.
 // Preserve measured or deferred evidence; the normal confirmation flow stays available.
 function canSkipBinocular({balance,phoria,far,near,detail,reviewRequired=false}){
  const empty=v=>v==null||v==='';
  const optional=v=>empty(v)||v==='not-indicated';
  return !reviewRequired&&optional(balance)&&optional(phoria)&&empty(far)&&empty(near)&&!detail?.trials?.some(t=>t.kind==='balance')&&!detail?.functional?.length;
 }
 function status(v){const pending=[];const require=(ok,label)=>{if(!ok)pending.push(label)};
  const a=x=>eyes.every(k=>x[k]!==null)&&x.distanceCm!==null;
  if(v.intake.glasses){require(completePair(v.lensmeter.pair),'현용 안경 도수');require(a(v.habitual),'현용 시력·거리')}
  require(a(v.unaided),'나안 시력·거리');require(completePair(v.objective.pair)&&v.objective.method,'타각 도수·검사 방법');
  require(completePair(v.subjective.pair),'자각 도수');require(v.checks.sphere==='performed','구면검사 확인');
  for(const [k,label] of [['jcc','난시 검사'],['color','적녹 검사'],['balance','양안균형']])require(['performed','not-indicated'].includes(v.checks[k]),label+' 실시 여부');
  require(a(v.corrected)&&v.corrected.B!==null,'교정시력(우·좌·양안)과 거리');
  require(v.binocular.status==='not-indicated'||v.binocular.status==='observed'&&(v.binocular.far!==null||v.binocular.near!==null),'사위 검토');
  if(v.intake.near)require(v.near.review==='performed'&&v.near.ADD!==null&&v.near.acuity.B!==null&&v.near.acuity.distanceCm!==null,'근용 도수·시력·거리');
  else if(['near','vdt'].includes(v.intake.use))require(v.near.review==='not-indicated','근거리 용도에 대한 근용 검사 여부');
  require(!v.hold&&!v.intake.risk.length,'검사자 보류 또는 위험 소견');
  if(v.detail)pending.push(...Detail().pending(v.detail,v.checks));
  return {pending,ready:pending.length===0}
 }
 // Compare equivalent minus-cylinder notation, not an automatic clinical decision.
 function compare(a,b){
  if(!a||!b)return null;const minus=x=>x.C>0?{S:x.S+x.C,C:-x.C,A:x.A===null?null:(x.A+90)%180}:{...x}, round=n=>Math.round(n*1000)/1000;
  return Object.fromEntries(eyes.map(k=>{
   const x=minus(E.rx(a[k])),y=minus(E.rx(b[k]));
   const ax=x.C!==0&&y.C!==0?Math.abs(x.A-y.A):null;
   return [k,{sphere:round(y.S-x.S),cylinder:round(y.C-x.C),sphericalEquivalent:round(y.S+y.C/2-x.S-x.C/2),axis:ax===null?null:Math.min(ax,180-ax)}]
  }))
 }
 function hasObservation(v){return [v.lensmeter.pair,v.objective.pair,v.subjective.pair].some(p=>eyes.some(k=>p[k]!==null))||[v.unaided,v.habitual,v.corrected,v.near.acuity].some(p=>['R','L','B'].some(k=>p[k]!=null))||v.imports.length>0||!!v.chartRuns?.length||!!v.detail?.trials.length||!!v.detail?.functional.length||v.binocular.far!==null||v.binocular.near!==null||v.near.ADD!==null||v.intake.risk.length>0}
 return {format,format1,format2,format3,format4,normalize,completePair,source,provenance,status,compare,hasObservation,chartNames,chartSteps,normalizeRuns,canSkipBinocular}
})();
if(typeof module!=='undefined')module.exports=BVBasicExam;

