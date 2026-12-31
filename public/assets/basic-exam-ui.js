// Existing wizard: explicit customer binding, one reviewed save, no duplicate entry.
'use strict';
const BVBasicUI=(()=>{
 const B=BVBasicExam, V=BVVisit, C=BVChart, by=id=>document.getElementById(id);
 let person=null, customers=null, available=false, generation=0, request=null, receipt=null, saving=false, attempted=false, chartContext=null;
 const make=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el};
 const button=(text,fn)=>{const b=make('button',text);b.type='button';b.className='btn small';b.onclick=fn;return b};
 const pair=x=>Object.fromEntries(['R','L'].map(k=>[k,{S:x[k].S,C:x[k].C,A:x[k].A}]));
 function fromState(s){return B.normalize({
  format:B.format,intake:{mode:s.mode,use:s.use,glasses:s.hasGlasses==='yes',near:s.presby,risk:s.risk,age:s.age},
  lensmeter:{pair:pair(s.hasGlasses==='yes'?s.lm:{R:{S:'',C:'',A:''},L:{S:'',C:'',A:''}}),PD:s.hasGlasses==='yes'?s.lm.R.PD:'',ADD:s.hasGlasses==='yes'?s.lm.R.ADD:''},
  unaided:s.va,habitual:s.hasGlasses==='yes'?s.habitual:{R:'',L:'',distanceCm:''},objective:{pair:pair(s.obj),method:s.objectiveMethod},
  subjective:{pair:pair(s.subj),vd:s.subj.vd},corrected:s.corrected,checks:s.checks,
  binocular:{status:s.binoReview||'',far:s.bino.pD,near:s.bino.pN},
  near:{ADD:s.presby?s.add:'',acuity:s.presby?s.nearVA:{B:'',distanceCm:''},review:s.nearReview},
  imports:(s.importHistory||[]).filter(x=>x.kind!=='lensmeter'||s.hasGlasses==='yes'),hold:s.hold,chartRuns:s.chartRuns||[],intakeRef:s.intakeRef||null,intakeRiskReviewed:!!s.intakeRiskReviewed,detail:s.detail||BVBasicDetail.empty(),selfRefs:s.sample?[]:(person?.selfEvidence||[]).map(x=>x.id)
 })}
 async function api(path,opts){if(window.BV_EXAM_PREVIEW)throw Error('가상 검안 시연은 서버에 접근할 수 없습니다.');const r=await fetch('/api/optical-visits'+path,{cache:'no-store',...opts});const j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'기록 연결을 확인하세요.');return j}
 function reset(){closeChart();generation++;person=null;request=receipt=null;attempted=false;saving=false;renderBinding()}
 function canReset(){return !saving&&!attempted||!!receipt}
 async function init(){
  by('basicChartClose').onclick=closeChart;by('basicChartDialog').addEventListener('cancel',e=>{e.preventDefault();closeChart()});
  window.addEventListener('message',receiveChart);
  if(window.BV_EXAM_PREVIEW){available=false;customers=null;renderBinding();return;}
  try{const j=await api('');if(j.basicExamFormat!==B.format)throw Error('현재 서비스에서는 통합 검안 저장이 활성화되지 않았습니다.');customers=j.customers;available=true}catch{available=false}renderBinding()}
 function chartIntake(s){return {glasses:s.hasGlasses==='yes',near:s.presby}}
 function closeChart(){chartContext=null;const d=by('basicChartDialog'),f=by('basicChartFrame');if(d?.open)d.close();if(f)f.removeAttribute('src')}
 function chartHistory(root,runs){
  const rows=runs||[];if(!rows.length)return;
  const detail=make('details');detail.append(make('summary','실험 시표 응답 원본 '+rows.length+'회'));
  const endings={'completed':'수집 완료','operator-stop':'검사자 중단','display-changed':'화면 변경으로 중단'};
  for(const r of rows){
   const x=C.summary(r.trials);
   detail.append(make('p',B.chartNames[r.step]+' · '+r.type+' · '+r.calibration.distanceCm+' cm · '+x.n+'개 응답 (일치 '+x.correct+' / 불확실 '+x.unsure+') · '+endings[r.ended]));
  }
  detail.append(make('p','응답 원본은 임상 시력값과 별개입니다. 검사자가 기록한 시력·거리·도수를 변경하지 않습니다.'));
  root.append(detail)
 }
 function mountChart(root,stage,s){
  const options=B.chartSteps(chartIntake(s),stage);if(!options.length)return;
  const box=make('div');box.className='basic-chart-tools';box.append(make('strong','디지털 시표'));
  const l=make('label');l.append(make('span','검사 항목'));const select=make('select');select.id='basicChartStep';
  for(const x of options)select.append(new Option(B.chartNames[x],x));l.append(select);
  const msg=make('output');msg.id='basicChartMsg';
  const b=button('디지털 시표 열기',()=>{
   if(S!==s||cur()!==stage||saving||attempted)return;
   if(!s.sample&&!person){window.open('chart.html'+(window.BV_EXAM_STATION?'?station=1'+(window.BV_EXAM_PREVIEW?'&demo=1':''):''),'_blank','noopener');msg.textContent='시표 실험실만 열었습니다. 실제 응답 저장은 문진에서 손님을 확인한 후 가능합니다.';return}
   if((s.chartRuns||[]).length>=C.maxRuns){msg.textContent='한 방문의 시표 기록 한도에 도달했습니다.';return}
   const step=select.value;if(!options.includes(step))return;
   const token=crypto.randomUUID();chartContext={token,s,stage,step,person,generation,box,msg};
   by('basicChartFrame').src='chart.html?step='+encodeURIComponent(step)+'&token='+token+(window.BV_EXAM_STATION?'&station=1'+(window.BV_EXAM_PREVIEW?'&demo=1':''):'');
   by('basicChartDialog').showModal();
  });b.id='basicChartOpen';
  box.append(make('p','실제 화면·거리를 보정해 응답을 추가합니다. 실제 시력은 검사자가 기존 입력란에 직접 기록합니다.'),l,b,msg);
  chartHistory(box,(s.chartRuns||[]).filter(r=>options.includes(r.step)));root.append(box);root.hidden=false;
 }
 function receiveChart(e){
  const c=chartContext,f=by('basicChartFrame');
  if(!c||!f||!by('basicChartDialog').open||e.origin!==location.origin||e.source!==f.contentWindow||e.data?.type!=='BV_CHART_RUN'||e.data.token!==c.token||c.s!==S||c.person!==person||c.generation!==generation||c.stage!==cur()||saving||attempted)return;
  try{
   const run=C.normalize(e.data.run);if(run.step!==c.step)throw Error('선택한 검사 항목과 시표 기록이 다릅니다.');
   const runs=B.normalizeRuns([...(S.chartRuns||[]),run],chartIntake(S));
   S.chartRuns=runs;closeChart();
   // Update only the embedded chart block; don't rerender the wizard or erase typed numbers.
   c.box.querySelector('details')?.remove();chartHistory(c.box,runs.filter(r=>B.chartSteps(chartIntake(S),c.stage).includes(r.step)));
   c.msg.textContent='시표 응답 원본을 추가했습니다. 기존 시력 입력값은 변경하지 않았습니다.';
  }catch(err){closeChart();c.msg.textContent=err.message}
 }
 function selfEvidence(root,rows){if(!rows?.length)return;const d=make('details');d.id='basicSelfEvidence';d.open=cur()==='intake'||cur()==='va';d.append(make('summary','손님 앱 참고 원본 '+rows.length+'건'),make('p','검사값으로 자동 반영하지 않습니다. 기존 기록은 다시 묻지 않고 실제 검사값과 대조하세요.'));for(const rec of rows)d.append(make('p','#'+rec.id+' · '+BVSelfEvidence.describe(rec.evidence)+' · '+new Date(rec.created_at).toLocaleString('ko-KR')));root.append(d)}
 function bindText(){return person?person.customer.name+' · '+person.customer.store+' · #'+person.customer.id+' (본인·기록 동의 확인)':''}
 function renderBinding(){
  const box=by('examBinding');if(!box)return;box.replaceChildren();if(S.sample){box.append(make('p','가상 예시 · 실제 고객 기록에 저장하지 않습니다.'));return}
  if(person){box.append(make('strong',bindText()));if(S.intakeForm)box.append(make('span',' · 손님 앱 사전 문진 #'+S.intakeRef));else if(person.previsit)box.append(make('span',' · 이전 문진은 만료 또는 사용됨 (현재 변경 사항 확인)'));selfEvidence(box,person.selfEvidence);return}
  if(!available){box.append(make('p','가상 화면 확인 가능 · 통합 실고객 저장은 인증된 파일럿에서 사용합니다.'));return}
  if(cur()!=='intake'){box.append(make('p','손님을 연결하지 않았습니다. 이전으로 돌아가 문진에서 확인하세요.'));return}
  const s=make('select');s.id='basicCustomer';s.append(new Option('손님 선택',''));for(const c of customers)s.append(new Option(c.name+' · '+c.tail+' (#'+c.id+')',c.id));
  const target=new URLSearchParams(location.search).get('customer')||String(window.BVRecord?.load()?.customerId||'');if(customers.some(c=>String(c.id)===target))s.value=target;
  const msg=make('output');const b=button('손님 확인',async()=>{
   const id=Number(s.value),n=++generation;if(!id)return;s.disabled=b.disabled=true;msg.textContent='지점과 기록 동의를 확인 중입니다.';
   try{const j=await api('/'+id);if(n!==generation||S.sample||cur()!=='intake')return;if(!confirm(j.customer.name+' · '+j.customer.store+' · #'+id+' 본인 고객의 검사입니까?')){msg.textContent='고객 선택을 취소했습니다.';return}person=j;const pre=j.previsit;S.mode=j.previousFinal||j.visits?.length?'re':'new';
    if(pre?.fresh&&!pre.consumed){const f=BVPrevisit.normalize(pre.form);S.intakeRef=pre.id;S.intakeForm=f;S.intakeDate=pre.created_at;S.age=f.age??'';S.use=f.use;S.hasGlasses=f.glasses?'yes':'no';S.risk=[...f.risk];render()}else {if(by('i_mode'))by('i_mode').value=S.mode;renderBinding()}}
   catch(e){if(n===generation)msg.textContent=e.message}finally{s.disabled=b.disabled=false}
  });box.append(make('strong','검사할 손님'),s,b,msg);
 }
 function receiptActions(root){
  if(!receipt||!person)return;
  const link=(label,href)=>{const a=make('a',label);a.className='btn small';a.href=href;return a};
  if(window.BV_EXAM_STATION){
   root.append(make('p',receipt.exam_id?'같은 고객의 확정 기록을 매장 PRO에서 확인할 수 있습니다.':'검사 기록만 공유합니다. 최종 도수 또는 기존 처방은 변경하지 않았습니다.'));
   const actions=make('div');actions.className='basic-chart-tools';
   actions.append(link('저장한 고객 검안 기록 확인',window.BV_EXAM_HOME+'&customer='+person.customer.id),link('다음 검사 고객 선택',window.BV_EXAM_HOME+'&queue=1'));
   root.append(actions);
  }else if(receipt.exam_id)root.append(link('이 손님의 테 판정·가공으로','master-order.html?customer='+person.customer.id+'&visit='+receipt.id));
 }
 function renderResult(root,s){
  root.replaceChildren();let v;try{v=fromState(s)}catch(e){root.append(make('p','입력값 재확인: '+e.message));return}
  const check=B.status(v);
  if(s.intakeForm){const p=BVPrevisit.prompts(s.intakeForm);
   if(s.intakeForm.risk.length||s.intakeForm.riskStatus==='unsure'&&!v.intakeRiskReviewed)check.pending.push('사전 문진 위험 소견 확인');
   if(p.near&&!v.intake.near&&v.near.review!=='not-indicated')check.pending.push('근거리 불편·용도에 대한 검사 범위 확인');
   check.ready=check.pending.length===0;
  }
  const subjective=B.completePair(v.subjective.pair),objective=B.completePair(v.objective.pair);
  root.append(make('strong',check.ready?'기록 확인 완료 가능':'아직 확인해야 할 항목'));
  if(!check.ready){const list=make('ul');for(const item of check.pending)list.append(make('li',item));root.append(list)}
  const diff=(a,b,title)=>{const map=B.compare(a,b);if(!map)return;const t=make('p',title),sgn=n=>n>0?'+'+n:String(n);root.append(t);for(const eye of ['R','L']){const x=map[eye];root.append(make('p',(eye==='R'?'우안':'좌안')+' · SPH '+sgn(x.sphere)+'D / CYL '+sgn(x.cylinder)+'D / SE '+sgn(x.sphericalEquivalent)+'D'+(x.axis===null?'':' / 축 차이 '+x.axis+'°')))}};
  diff(objective,subjective,'타각 대비 자각 변화 (마이너스 원주 표기 환산·비교)');
  chartHistory(root,v.chartRuns);BVBasicDetailUI.result(root,v.detail);
  const p=B.provenance(v);root.append(make('p','타각 출처: 우안 '+(p.R?BVInstrument.sources[p.R.source]:'수기 / 미확인')+' · 좌안 '+(p.L?BVInstrument.sources[p.L.source]:'수기 / 미확인')));
  if(window.BV_EXAM_PREVIEW||s.sample||!person||!available){root.append(make('p',s.sample?'가상 예시입니다. 실제 기록은 저장되지 않습니다.':'저장하려면 문진에서 실제 손님을 확인해야 합니다.'));return}
  root.append(make('p',bindText()));
  if(person.previousFinal){const q=person.previousFinal;root.append(make('p','지난 확정 도수 ('+q.date+'): 우안 '+q.pair.R.S+' / '+q.pair.R.C+' / '+(q.pair.R.A??'—')+' · 좌안 '+q.pair.L.S+' / '+q.pair.L.C+' / '+(q.pair.L.A??'—')));diff(q.pair,subjective,'지난 도수 대비 자각 변화 · 검사자 확인용')}
  if(receipt){root.append(make('p','저장 완료 · 기록 #'+receipt.id+(receipt.exam_id?' · 최종 도수 반영':' · 검사 기록만 저장')));receiptActions(root);return}
  const confirmBox=make('input');confirmBox.type='checkbox';confirmBox.id='basicVerify';const label=make('label');label.className='chk';label.append(confirmBox,make('span','손님, 좌우 및 입력 수치를 실제 검사 결과와 대조했습니다.'));
  const finalBox=make('input');finalBox.type='checkbox';finalBox.id='basicFinal';finalBox.disabled=!check.ready;const cl=make('label');cl.className='chk';cl.append(finalBox,make('span','확인한 자각값을 최종 도수로 확정합니다. (미선택 시 검사 기록만 저장)'));
  const msg=make('output');msg.id='basicSaveMsg';const save=button('검안 기록 저장',async()=>{
   if(!confirmBox.checked||saving||receipt)return;
   try{
    if(!request){
     const final=finalBox.checked?subjective:null;
     const record=V.normalize({depth:null,objective,source:objective?B.source(v):null,subjective,final,ADD:final?(v.intake.near?v.near.ADD:0):null,basic:v});
     request={requestId:crypto.randomUUID(),consentId:person.consentId,reviewed:true,record};
    }
    saving=true;attempted=true;save.disabled=confirmBox.disabled=finalBox.disabled=true;document.querySelectorAll('#backBtn,#nextBtn,.ex-presets button,#resbox > label input').forEach(x=>x.disabled=true);msg.textContent='저장 중입니다.';renderProgress();
    const r=await api('/'+person.customer.id,{method:'POST',headers:{'Content-Type':'application/json','X-BV-Visit':'1'},body:JSON.stringify(request)});
    receipt=r.receipt;if(!receipt)throw Error('저장 결과를 확인하지 못했습니다.');
    msg.textContent='저장 완료 · 기록 #'+receipt.id+(receipt.exam_id?' · 최종 도수 반영':' · 기존 도수 유지');
    receiptActions(root);
    document.querySelectorAll('#nextBtn,.ex-presets button').forEach(x=>x.disabled=false);
   }catch(e){msg.textContent=e.message+(attempted?' 동일 요청으로만 다시 시도하거나 고객 이력을 확인하세요.':'');save.disabled=false}
   finally{saving=false;renderProgress()}
  });save.id='basicSave';save.disabled=true;confirmBox.onchange=()=>save.disabled=!confirmBox.checked;root.append(label,cl,save,msg)
 }
 function nextUrl(){if(receipt&&person&&window.BV_EXAM_STATION)return window.BV_EXAM_HOME+'&customer='+person.customer.id;if(receipt?.exam_id&&person)return 'master-order.html?customer='+person.customer.id+'&visit='+receipt.id;return null}
 function progressStatus(s){
  if(s.sample||window.BV_EXAM_PREVIEW)return '가상 시연 · 저장 없음';
  if(receipt)return receipt.exam_id?'저장 완료 · 최종 도수 반영':'검사 기록 저장 · 기존 도수 유지';
  if(saving)return '저장 중';
  if(attempted)return '저장 결과 재확인 필요';
  return '미저장';
 }
 return {init,reset,canReset,renderBinding,fromState,renderResult,nextUrl,mountChart,progressStatus}
})();
