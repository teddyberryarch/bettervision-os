// BV-DECISION-1: examination evidence, not a validated clinical algorithm.
// A preference is an observed response to a presentation, never a prescribed lens.
'use strict';
const BVDecision=(()=>{
 const Q=typeof module!=='undefined'?require('./exam-evidence'):BVEvidence;
 const policy='BV-DECISION-1',maxFunctional=40;
 const instruments={phoropter:'포롭터',trialframe:'시험테',other:'기타'};
 const targets={single:'단일 시표',line:'한 줄 시표',redgreen:'적녹 시표',dissociated:'분리 시표',neartext:'근용 시표',other:'기타'};
 const methods={sphere:{fogging:'운무 과정',mpmva:'MPMVA 확인',comparison:'조건 비교'},'jcc-axis':{jcc:'JCC 축 비교',comparison:'조건 비교'},'jcc-power':{jcc:'JCC 도수 비교',comparison:'조건 비교'},duochrome:{duochrome:'적녹 검사'},balance:{prism:'프리즘 분리',polarized:'편광 분리',occlusion:'교대 가림',other:'기타'}};
 const functional={
  amplitude:{label:'조절력',eyes:['R','L','B'],methods:{pushup:'푸시업',minus:'마이너스 렌즈',other:'기타'},fields:{amplitudeD:['조절력 (D)',0,50]}},
  facility:{label:'조절용이성',eyes:['R','L','B'],methods:{flipper:'플리퍼',other:'기타'},fields:{cyclesPerMin:['회/분',0,120],stimulusD:['실제 렌즈 세기 (D, 절댓값)',0,20]}},
  nra:{label:'양성 상대조절 (NRA)',eyes:['B'],methods:{lens:'렌즈법',other:'기타'},fields:{diopters:['실측 (D, +)',0,15]}},
  pra:{label:'음성 상대조절 (PRA)',eyes:['B'],methods:{lens:'렌즈법',other:'기타'},fields:{diopters:['실측 (D, −)',-15,0]}},
  npc:{label:'폭주근점 (NPC)',eyes:['B'],methods:{target:'이동 시표',other:'기타'},fields:{breakCm:['분리점 (cm)',0,200],recoveryCm:['회복점 (cm)',0,200]}},
  'vergence-bi':{label:'융합력 BI',eyes:['B'],methods:{prismbar:'프리즘 바',risley:'회전 프리즘',other:'기타'},fields:{blur:['흐림 (Δ)',0,100],break:['분리 (Δ)',0,100],recovery:['회복 (Δ)',0,100]}},
  'vergence-bo':{label:'융합력 BO',eyes:['B'],methods:{prismbar:'프리즘 바',risley:'회전 프리즘',other:'기타'},fields:{blur:['흐림 (Δ)',0,100],break:['분리 (Δ)',0,100],recovery:['회복 (Δ)',0,100]}},
  'vergence-facility':{label:'융합용이성',eyes:['B'],methods:{flipper:'프리즘 플리퍼',other:'기타'},fields:{cyclesPerMin:['회/분',0,120],baseIn:['BI (Δ)',0,100],baseOut:['BO (Δ)',0,100]}},
  stereo:{label:'입체시',eyes:['B'],methods:{titmus:'Titmus',randot:'Randot',other:'기타'},fields:{arcsec:['실측 초각 (″)',1,10000]}},
  suppression:{label:'억제 검사',eyes:['B'],methods:{worth:'Worth 4 dot',other:'기타'},fields:{},responses:{four:'4개 응답',two:'2개 응답',three:'3개 응답',five:'5개 응답',other:'그 외 응답',unsure:'불확실'}}
 };
 const correction={none:'나안',habitual:'현용 안경',trial:'시험 교정',other:'기타'};
 const reasons={notindicated:'검사자 판단: 해당 없음',unable:'검사 불가',equipment:'장비 확인 필요',refer:'추가 평가 필요',other:'기타'};
 const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
 const check=(b,m='검사 조건 또는 기능 검사 기록을 확인하세요.')=>{if(!b)throw Error(m)};
 const keys=(v,ks)=>check(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k)));
 const one=(v,o)=>{check(Object.hasOwn(o,v));return v};
 const num=(v,min,max)=>{check(typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max);return v===0?0:v};
 const nullable=(v,min,max)=>v===null?null:num(v,min,max);
 const family=s=>s.slice(0,-2);
 function context(v,events){
  keys(v,['ref','method','instrument','target','distanceCm','acuityA','acuityB']);
  check(Number.isInteger(v.ref)&&v.ref>=1&&v.ref<=events.length);const e=events[v.ref-1],m=methods[family(e.step)];
  check(m&&e.state!=='deferred'&&e.method==='manual'&&e.a);
  const acuityA=nullable(v.acuityA,0,5),acuityB=nullable(v.acuityB,0,5);check(e.b||acuityB===null);
  return {ref:v.ref,method:one(v.method,m),instrument:one(v.instrument,instruments),target:one(v.target,targets),distanceCm:num(v.distanceCm,1,2000),acuityA,acuityB}
 }
 function functionalRecord(v){
  keys(v,['id','kind','eye','method','status','distanceCm','correction','values','response','reason']);
  check(typeof v.id==='string'&&uuid.test(v.id));const kind=one(v.kind,functional),spec=functional[kind];check(spec.eyes.includes(v.eye));
  check(['observed','deferred'].includes(v.status));
  const base={id:v.id.toLowerCase(),kind,eye:v.eye,method:one(v.method,spec.methods),status:v.status};
  if(v.status==='deferred'){check(v.distanceCm===null&&v.correction===null&&v.values===null&&v.response===null);return {...base,distanceCm:null,correction:null,values:null,response:null,reason:one(v.reason,reasons)}}
  check(v.reason===null);keys(v.values,Object.keys(spec.fields));
  const values={};for(const [key,[,lo,hi]] of Object.entries(spec.fields))values[key]=nullable(v.values[key],lo,hi);
  // Missing endpoints remain null; a numerical test needs at least one observation.
  check(spec.responses?Object.hasOwn(spec.responses,v.response):v.response===null&&Object.values(values).some(x=>x!==null));
  return {...base,distanceCm:num(v.distanceCm,1,2000),correction:one(v.correction,correction),values,response:v.response,reason:null}
 }
 function normalize(v,events){
  keys(v,['policy','contexts','functional']);check(v.policy===policy);
  check(Array.isArray(v.contexts)&&v.contexts.length<=180&&Array.isArray(v.functional)&&v.functional.length<=maxFunctional);
  const contexts=v.contexts.map(x=>context(x,events)),f=v.functional.map(functionalRecord);
  check(contexts.every((x,i)=>i===0||x.ref>contexts[i-1].ref)&&new Set(f.map(x=>x.id)).size===f.length);
  return {policy,contexts,functional:f}
 }
 const empty=()=>({policy,contexts:[],functional:[]});
 const contextKey=c=>JSON.stringify([c.method,c.instrument,c.target,c.distanceCm]);
 const key=r=>JSON.stringify(Q.canonical(r));
 function isolation(f,a,b){
  const d=Q.delta(a,b);if(!d)return 'unavailable';if(d.equivalent)return 'equivalent';
  if(f==='sphere')return d.C===0&&!(d.A>0)?'sphere-only':'mixed';
  if(f==='jcc-axis')return d.S===0&&d.C===0&&d.A>0?'axis-only':'mixed';
  if(f==='jcc-power')return d.C!==0&&!(d.A>0)?'cylinder-change':'mixed';
  return 'comparison'
 }
 function inspect(v,step){
  const f=family(step.id);
  if(['phoria-far','phoria-near','near-add','near-va','corrected'].includes(f)){
   const rows=v.events.map((e,i)=>({e,ref:i+1})).filter(x=>x.e.step===step.id&&x.e.state!=='deferred'&&x.e.value!==null);
   const last=rows.at(-1),prev=rows.at(-2),base={policy,family:f,refs:rows.slice(-2).map(x=>x.ref),repeat:null,counts:null,comparison:null,preference:null};
   if(!last)return {...base,action:'collect',note:'실제 측정값과 검사거리를 기록하세요.'};
   const observation={latest:last.e.value,distance:last.e.distanceCm,prior:prev?.e.value??null,priorDistance:prev?.e.distanceCm??null};
   return {...base,observation,action:last.e.response==='unsure'?'repeat-review':prev&&prev.e.distanceCm!==last.e.distanceCm?'check-condition':prev&&prev.e.value!==last.e.value?'repeat-review':'review-endpoint',note:'최근 실제 수치와 검사거리 원본을 비교합니다. 검사 환경·교정 조건의 동일성 및 임상 의미는 검사자가 별도로 확인합니다.'};
  }
  if(!methods[f])return null;
  const records=v.events.map((e,i)=>({e,ref:i+1})).filter(x=>x.e.step===step.id&&x.e.state!=='deferred'&&x.e.a);
  if(!records.length)return {policy,action:'collect',family:f,refs:[],counts:null,comparison:null,repeat:null,preference:null,note:'실제 제시 조건과 환자 응답을 수집하세요.'};
  const last=records.at(-1),ctx=v.decision?.contexts.find(c=>c.ref===last.ref);
  const out={policy,family:f,refs:[last.ref],counts:null,comparison:last.e.b?isolation(f,last.e.a,last.e.b):null,repeat:null,preference:null,note:'관찰된 응답의 재현성을 확인합니다.'};
  const ret=(action,note)=>({...out,action,note});
  if(!ctx)return ret('record-context','기록 조건(장비·시표·거리·방법)이 없으므로 다른 시도와 통합하지 않습니다.');
  const a=key(last.e.a),b=last.e.b?key(last.e.b):null,ordered=step.eye==='B';
  if(last.e.b){const x=Q.canonical(last.e.a),y=Q.canonical(last.e.b),d=Q.delta(x,y);out.optics={sphereDelta:d.S,cylinderDelta:d.C,axisDifference:d.A,sphericalEquivalentDelta:Math.round((d.S+d.C/2)*1e6)/1e6};}
  if(f==='sphere'&&out.comparison==='sphere-only'&&ctx.acuityA!==null&&ctx.acuityB!==null){out.acuityComparison={a:ctx.acuityA,b:ctx.acuityB,equal:ctx.acuityA===ctx.acuityB,higherPlus:out.optics.sphereDelta>0?'B':'A'};}

  const comparable=records.flatMap(x=>{const c=v.decision.contexts.find(c=>c.ref===x.ref);if(!c||contextKey(c)!==contextKey(ctx))return [];
   const ka=key(x.e.a),kb=x.e.b?key(x.e.b):null,rev=!ordered&&b!==null&&a!==b&&ka===b&&kb===a;
   if(!(ka===a&&kb===b)&&!rev)return [];
   const response=rev&&['first','second'].includes(x.e.response)?(x.e.response==='first'?'second':'first'):x.e.response;
   return [{...x,response,rev}];
  });
  const counts={first:0,second:0,same:0,red:0,green:0,balanced:0,unsure:0};
  comparable.forEach(x=>counts[x.response]++);out.counts=counts;out.refs=comparable.map(x=>x.ref);
  const observed=last.e.b?['first','second','same']:['red','green','balanced'];
  const choices=observed.filter(k=>counts[k]>0);
  const repeat=()=>({a:!ordered&&last.e.b?last.e.b:last.e.a,b:!ordered&&last.e.b?last.e.a:last.e.b,context:{...ctx,acuityA:null,acuityB:null}});
  if(out.comparison==='equivalent'&&!ordered)return ret('check-condition','두 기록 도수가 광학적으로 동일합니다. 실제 제시 조건과 입력을 다시 확인하세요.');
  if(out.comparison==='mixed')return ret('check-condition','여러 도수 성분이 함께 달라집니다. JCC 실제 렌즈 조건과 기록 표기를 대조하세요.');
  if(last.e.response==='unsure'||choices.length>1){out.repeat=repeat();return ret('repeat-review','동일하게 기록된 환경에서 불확실 또는 상충 응답이 있습니다. 원본 조건을 검사자가 대조하고 재검사를 판단하세요.')}
  if(comparable.length===1||last.e.b&&!ordered&&!comparable.some(x=>x.rev)){out.repeat=repeat();return ret('repeat-comparison','같은 조건을 재확인할 수 있습니다. 단안 A/B는 실제 제시 순서를 바꿔 기록할 수 있습니다.')}
  // No numerical lens setting or prescription is generated. Preference identifies the already recorded presentation only.
  if(choices.length===1&&['first','second','red','green'].includes(choices[0])){out.preference=choices[0];return ret('review-preference','같은 기록 조건의 응답 방향이 일치합니다. 실제 검사자 판단에 필요한 관찰 근거이며 권장 도수가 아닙니다.')}
  return ret('review-endpoint','기록상 차이 없음 또는 균형 응답입니다. 검사 종료·다음 단계 여부는 검사자가 판단합니다.')
 }
 return {policy,maxFunctional,instruments,targets,methods,functional,correction,reasons,context,functionalRecord,normalize,empty,inspect,isolation}
})();
if(typeof module!=='undefined')module.exports=BVDecision;
