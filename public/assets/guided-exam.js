'use strict';
(()=>{
 const C=BVChart,P=BVRefractionPlan,J=BVDecision,I=BVInstrument,R=BVRoute,E=BVExam,Q=BVEvidence,D=BVExamDevice,V=BVVisit,el=id=>document.getElementById(id),show=(id,v)=>el(id).hidden=!v,say=(id,t)=>el(id).textContent=t;
 const make=(tag,v)=>{const n=document.createElement(tag);if(v!=null)n.textContent=v;return n};
 const options=(id,entries)=>{el(id).replaceChildren(...entries.map(([v,n])=>new Option(n,v)))};
 const stateLabel={missing:'미기록',review:'확인 필요',blocked:'보류',confirmed:'확인',excluded:'해당 없음'};
 const replyLabel={observed:'관찰값 기록',first:'첫 번째',second:'두 번째',same:'차이 없음',red:'빨간색',green:'초록색',balanced:'같음',unsure:'불확실'};
 const reasonLabel={'not-indicated':'해당 없음',unable:'검사 불가',equipment:'장비 확인',refer:'추가 평가 / 의뢰',other:'기타'};
 const rxText=v=>v?[v.S,v.C,v.A??'—'].join(' / '):'—';
 const url=new URL(location.href),target=url.searchParams.get('customer');
 let advanced=false;
 function setMode(on){advanced=on;document.body.classList.toggle('exam-simple',!on);el('modeSimple').className='btn small'+(on?' ghost':'');el('modeAdvanced').className='btn small'+(on?'':' ghost');el('modeSimple').setAttribute('aria-pressed',String(!on));el('modeAdvanced').setAttribute('aria-pressed',String(on));el('stepDetails').open=on;el('trialDetails').open=on;el('functionalDetails').open=on;if(session){el('instrumentPanel').open=on;renderAll()}}
 el('modeSimple').onclick=()=>setMode(false);el('modeAdvanced').onclick=()=>setMode(true);
 let person=null,demo=false,session=null,current=null,t0=0,draft=null,saving=false,submitted=false,locked=false,version=0,pendingCsv=null,csvVersion=0,chartContext=null;
 const request=async(path,opts)=>{const r=await fetch('/api/optical-visits'+path,{cache:'no-store',...opts});const b=await r.json();if(!r.ok||!b.ok)throw Object.assign(Error(b.error||'서버 확인이 필요합니다.'),{code:r.status});return b};
 const name=p=>p.customer.name+' · '+p.customer.store+' · #'+p.customer.id;
 function rxFields(root,prefix,title){
  const fieldset=make('fieldset'),legend=make('legend',title),grid=make('div');grid.className='rx-fields';
  fieldset.append(legend,grid);
  for(const [field,label] of [['S','SPH (D)'],['C','CYL (D)'],['A','AXIS (°)']]){
   const l=make('label',label),i=make('input');i.id=prefix+field;i.inputMode='decimal';i.autocomplete='off';i.maxLength=9;i.placeholder='미입력';l.append(i);
   if(prefix.startsWith('trial')){const n=make('div');n.className='exam-row dial-step';for(const sign of [-1,1]){const b=make('button',sign<0?'−':'+');b.type='button';b.className='btn ghost small';b.setAttribute('aria-label',label+' 실제 계기값 '+(sign<0?'감소':'증가'));b.onclick=()=>{if(locked||submitted||i.disabled)return;try{const base=value(i.id);const delta=field==='A'?1:.25,lo=field==='A'?0:field==='S'?-25:-8,hi=field==='A'?180:field==='S'?25:8;const x=Math.round((base+sign*delta)*1000)/1000;if(x<lo||x>hi)throw Error('입력 범위를 확인하세요.');i.value=String(x);say('stepMsg','화면 입력값만 변경했습니다. 실제 렌즈/계기값과 일치하는지 확인하세요.')}catch(e){say('stepMsg',e.message)}};n.append(b)}l.append(n)}
   grid.append(l)
  }
  root.append(fieldset)
 }
 function value(id,nullable=false){
  const s=el(id).value.trim().replace(/−/g,'-');if(!s&&nullable)return null;
  if(!/^[+-]?(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(s)||!Number.isFinite(+s))throw Error('미입력 또는 잘못된 숫자를 확인하세요.');
  return +s
 }
 function readRx(prefix){return E.rx({S:value(prefix+'S'),C:value(prefix+'C'),A:value(prefix+'A',true)})}
 function fillRx(prefix,r){for(const k of ['S','C','A'])el(prefix+k).value=r?.[k]??''}
 function summaryEvent(o){return (o.state==='deferred'?'보류: '+reasonLabel[o.reason]:replyLabel[o.response]+' · '+(o.state==='confirmed'?'검사자 확인':'시도')+(o.a?' · A '+rxText(o.a):'')+(o.b?' · B '+rxText(o.b):'')+(o.value!==null?' · '+o.value:'')+(o.distanceCm!==null?' · 검사거리 '+o.distanceCm+' cm':''))+' · '+(o.method==='instrument'?I.instruments[o.capture.kind]+' / '+I.sources[o.capture.source]:o.method)+(o.capture?' · 원본행 '+o.capture.row+' / 회차 '+o.capture.reading:'')+' · '+Math.floor(o.elapsedMs/1000)+'초'}
 function renderPrevious(){
  el('prior').replaceChildren();
  for(const row of person?.visits||[]){
   const d=make('details'),s=make('summary',new Date(row.created_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+(row.exam_id?' · 확정 처방':' · 검사 기록'));
   d.append(s,make('div','R '+rxText(row.record.final?.R)+' / L '+rxText(row.record.final?.L)));
   if(row.record.protocol){
    if(row.record.protocol.route?.changes.length)d.append(make('p','검사 범위 변경 '+row.record.protocol.route.changes.length+'건'));
    if(row.record.protocol.decision?.functional.length)d.append(make('p','조절·양안시 기능검사 '+row.record.protocol.decision.functional.length+'건'));
    if(row.record.protocol.chartRuns?.length)d.append(make('p','실험 시표 원본 '+row.record.protocol.chartRuns.length+'회 · 임상 시력값 아님'));
    if(row.record.protocol.review?.length)d.append(make('p','판단 근거 검토 '+row.record.protocol.review.length+'건 · '+row.record.protocol.policy));
    if(!row.exam_id&&row.consent_id===person.consentId&&!person.visits.some(v=>v.record.protocol?.resumeFrom===row.id)&&!session&&!submitted){
      const b=make('button','이 검사 이어서 기록');b.className='btn small ghost';b.type='button';b.onclick=()=>resume(row);d.append(b);
    }
    for(const o of row.record.protocol.events){const n=make('div',o.step+' · '+summaryEvent(o));n.className='trial';d.append(n)}
   }
   el('prior').append(d)
  }
  show('previous',!!person?.visits?.length)
 }
 const showcase=url.searchParams.get('demo')==='1';
 async function start(){
  if(showcase){say('state','시연 환경 · 가상 기록만 표시합니다. 서버에 검사 기록을 전송하지 않습니다.');show('demo',true);show('demoPresets',true);return}
  try{const r=await request('');for(const p of r.customers)el('client').append(new Option(p.name+' · '+p.tail+' (#'+p.id+')',p.id));show('chooser',true);say('state',r.store+' · 손님 선택 후 검사를 시작하세요.');if(target){el('client').value=target;if(el('client').value)await select()}}
  catch(e){say('state',e.message+' 실제 고객 자료를 입력하지 마세요.');show('demo',true);show('demoPresets',true);show('login',e.code===401)}
 }
 async function select(){
  const id=el('client').value,n=++version;person=null;show('setup',false);show('previous',false);el('prior').replaceChildren();if(!id)return;
  el('client').disabled=true;
  try{const p=await request('/'+id);if(n!==version)return;person=p;say('state',name(p)+' · 기록 동의 확인');renderPrevious();show('setup',true);show('reset',true)}
  catch(e){if(n===version){say('state',e.message);el('client').disabled=false}}
 }
 el('client').onchange=select;
 el('demo').onclick=()=>{if(person||session)return;demo=true;show('demoPresets',false);show('demo',false);show('reset',true);show('setup',true);say('state','가상 검안 · 어떤 값도 서버에 저장되지 않습니다.');el('use').value='far';el('glasses').value='no';el('near').value='no';el('objectiveMethod').value='autoref';el('begin').click()};
 el('loadPreset').onclick=()=>{if(person||session)return;try{
   const kind=el('demoPreset').value,example=BVExamDemo.create(kind);demo=true;show('demo',false);show('demoPresets',false);show('reset',true);show('setup',true);say('state','가상 사례 · '+BVExamDemo.labels[kind]+' · 서버 저장 없음');
   el('use').value=example.config.use;el('glasses').value=example.config.glasses?'yes':'no';el('near').value=example.config.near?'yes':'no';el('objectiveMethod').value=example.config.objectiveMethod;el('workDistance').value=example.config.workingDistanceCm??'';
   for(const n of el('complaints').querySelectorAll('input'))n.checked=example.config.complaints.includes(n.value);
   el('begin').click();if(!session)return;session=example;t0=performance.now()-(session.events.at(-1)?.elapsedMs||0);current=E.report(session).next||E.plan(session).at(-1).id;renderAll();renderStep();
   say('setupMsg','사전에 작성한 합성 값과 응답입니다. 실제 도수 또는 검안 정확도를 뜻하지 않습니다.');
  }catch(e){say('state',e.message)}};
 el('reset').onclick=()=>{if(saving)return;if(confirm('현재 검사 화면을 지우고 새로 시작할까요? 저장된 기록은 남습니다.'))location.replace(showcase?'guided-exam.html?demo=1':'guided-exam.html')};
 el('begin').onclick=()=>{
  if(session||(!person&&!demo))return;try{
   if(!el('use').value||!el('glasses').value||!el('near').value||!el('objectiveMethod').value)throw Error('문진 선택 항목을 확인하세요.');
   session={format:E.format6,policy:Q.policy,review:[],chartRuns:[],decision:J.empty(),route:R.empty(),config:E.config({use:el('use').value,glasses:el('glasses').value==='yes',near:el('near').value==='yes',hold:el('hold').checked,complaints:[...el('complaints').querySelectorAll('input:checked')].map(n=>n.value),objectiveMethod:el('objectiveMethod').value,workingDistanceCm:value('workDistance',true)}),events:[],resumeFrom:null};
   t0=performance.now();for(const id of ['use','glasses','near','objectiveMethod','workDistance','begin'])el(id).disabled=true;
   for(const n of el('complaints').querySelectorAll('input'))n.disabled=true;
   show('session',true);current=E.plan(session)[0].id;renderAll();renderStep();if(!advanced){el('currentCard').scrollIntoView({block:'start'})}
  }catch(e){say('setupMsg',e.message)}
 };
 el('hold').onchange=()=>{if(session&&!locked){session.config.hold=el('hold').checked;renderAll()}};
 function resume(row){
  if(session||!person||demo||submitted)return;
  try{
    const prior=E.normalize(row.record.protocol);session={...prior,format:E.format6,policy:Q.policy,review:[],chartRuns:prior.chartRuns||[],decision:prior.decision||J.empty(),route:prior.route||R.empty(),resumeFrom:row.id};
    el('use').value=prior.config.use;el('glasses').value=prior.config.glasses?'yes':'no';el('near').value=prior.config.near?'yes':'no';
    el('objectiveMethod').value=prior.config.objectiveMethod;el('workDistance').value=prior.config.workingDistanceCm??'';el('hold').checked=prior.config.hold;
    for(const n of el('complaints').querySelectorAll('input')){n.checked=prior.config.complaints.includes(n.value);n.disabled=true}
    for(const id of ['use','glasses','near','objectiveMethod','workDistance','begin'])el(id).disabled=true;
    t0=performance.now()-(prior.events.at(-1)?.elapsedMs||0);current=E.report(session).next||E.plan(session)[0].id;
    show('session',true);renderAll();renderStep();say('setupMsg','기록 #'+row.id+'에서 이어서 검사합니다. 이전 시도는 변경하지 않습니다.');
  }catch(e){say('setupMsg',e.message)}
 }
 function step(){return E.plan(session).find(s=>s.id===current)}
 function choose(id){if(locked||submitted)return;current=id;renderAll();renderStep()}
 function renderStep(){
  const s=step(),root=el('stepInputs');root.replaceChildren();say('stepEye',E.sides[s.eye]);say('stepTitle',s.label);
  say('stepHint',s.type==='acuity'?'실제로 측정한 소수시력을 적으세요. 미측정은 보류로 기록합니다.':s.type==='compare'?'검사자가 실제 제시한 두 조건과 환자 응답을 기록합니다. 양안균형의 경우 A/B에 우안/좌안 조건을 기록합니다.':s.type==='color'?'검사자가 사용한 도수와 환자의 적녹 반응을 기록합니다.':s.type==='phoria'?'실제 사위 측정값(Δ). 외사위 +, 내사위 − 기준으로 기록합니다.':s.type==='add'?'검사자가 확인한 근용 가입도를 기록합니다.':'실제 검사·장비값을 기록합니다. 미측정값을 0으로 입력하지 마세요.');
  if(['rx','compare','color'].includes(s.type))rxFields(root,'trialA',s.type==='compare'?'조건 A':'실제 사용·관찰 도수');
  if(s.type==='compare')rxFields(root,'trialB','조건 B');
  if(['acuity','phoria','add'].includes(s.type)){const l=make('label',{acuity:'소수시력',phoria:'사위 (Δ)',add:'가입도 (D)'}[s.type]),i=make('input');i.id='trialValue';i.inputMode='decimal';i.autocomplete='off';i.placeholder='미입력';l.append(i);root.append(l);const d=make('label','실제 검사거리 (cm)'),di=make('input');di.id='distanceCm';di.inputMode='decimal';di.autocomplete='off';di.placeholder='미입력';d.append(di);root.append(d)}
  const replies={compare:['first','second','same','unsure'],color:['red','green','balanced','unsure']}[s.type]||['observed','unsure'];
  options('response',[['','선택'],...replies.map(k=>[k,replyLabel[k]])]);renderQuick(replies);instrumentUI.activate(s.id);el('instrumentPanel').open=advanced;show('easyDevice',/^(?:objective|lensmeter)-/.test(s.id));
  el('decision').value='continue';el('reason').value='';el('response').disabled=false;show('deferInputs',false);show('fileImport',s.id.startsWith('objective-'));say('stepMsg','');say('csvMsg','');csvVersion++;pendingCsv=null;show('csvPreview',false);show('csvApply',false);
  renderContext(s);renderTrials();renderStage(E.report(session))
 }
 el('decision').onchange=()=>{const d=el('decision').value==='deferred';show('deferInputs',d);el('response').disabled=d;for(const input of [...el('stepInputs').querySelectorAll('input,button'),...el('contextInputs').querySelectorAll('input,select')])input.disabled=d;for(const b of el('quickResponses').querySelectorAll('button'))b.disabled=d||locked};
 function advanceEasy(message){
  const r=E.report(session),info=R.inspect(session,r);say('easyNotice',message||'기록했습니다.');
  if(info.next.step){choose(info.next.step);el('currentCard').scrollIntoView({block:'start'})}
  else if(info.next.kind==='ready'){el('finalCard').scrollIntoView({block:'start'})}
  else el('routePlan').scrollIntoView({block:'start'});
 }
 function easyRecord(state){
  if(!session||locked||submitted)return;
  el('decision').value=state;el('decision').onchange();
  if(!el('response').value&&['rx','acuity','add','phoria'].includes(step().type))el('response').value='observed';
  if(recordStep()&&state==='confirmed')advanceEasy('검사자가 확인한 값을 기록했습니다.');
 }
 el('easyConfirm').onclick=()=>easyRecord('confirmed');
 el('easyRepeat').onclick=()=>easyRecord('continue');
 el('easyGo').onclick=()=>{if(!session||locked)return;const r=E.report(session),i=R.inspect(session,r);if(i.next.step){choose(i.next.step);el('currentCard').scrollIntoView({block:'start'})}else if(r.ready){el('finalCard').scrollIntoView({block:'start'})}else el('routePlan').scrollIntoView({block:'start'})};
 el('easyReview').onclick=()=>el('finalCard').scrollIntoView({block:'start'});
 el('easyBack').onclick=()=>{if(!session||locked)return;const plan=E.plan(session),i=plan.findIndex(s=>s.id===current);if(i>0){choose(plan[i-1].id);el('currentCard').scrollIntoView({block:'start'})}};
 el('easyDefer').onclick=()=>{if(!session||locked)return;setMode(true);el('decision').value='deferred';el('decision').onchange();el('reason').focus()};
 el('easyImport').onclick=()=>{el('instrumentPanel').open=true;el('instrumentPanel').scrollIntoView({block:'start'})};
 el('easySkip').onclick=()=>{if(!session||locked||submitted)return;try{
  const r=E.report(session),st=r.items.find(i=>i.id===current);if(!st?.optional||st.status!=='missing')throw Error('이미 시행했거나 필수인 검사는 제외할 수 없습니다.');
  const ids=r.items.filter(i=>i.optional&&i.status==='missing'&&i.id.slice(0,-2)===st.id.slice(0,-2)).map(i=>i.id);
  if(!confirm(st.label+' · '+ids.map(id=>E.sides[stepEye(id)]).join('/')+' 검사를 실시할 필요가 없다고 직접 판단하셨습니까?'))return;
  append(ids.map(id=>E.observation({step:id,elapsedMs:elapsed(),state:'deferred',response:null,a:null,b:null,value:null,reason:'not-indicated',method:'manual',distanceCm:null},E.plan(session).find(x=>x.id===id))));
  renderAll();renderTrials();advanceEasy('검사자 판단: '+ids.length+'개 선택 검사 해당 없음.');
 }catch(e){say('stepMsg',e.message)}};
 function renderEasy(r){
  const info=R.inspect(session,r),i=info.next.step?r.items.find(x=>x.id===info.next.step):null;
  const title=i?i.label+' · '+E.sides[i.eye]:info.next.kind==='ready'?'최종 결과 확인':info.next.kind==='near-review'?'근용 검사 필요 여부 확인':info.next.kind==='hold'?'보류 및 추가 검토':'검사 기록 검토';
  say('easyTitle',title);say('easyHint',info.next.why+' · 확인 '+r.resolved+'/'+r.total);
  el('easyGo').textContent=r.ready?'결과 확인':'안내 항목 열기';el('easyGo').disabled=locked;
  const st=r.items.find(x=>x.id===current);
  show('easySkip',!!st?.optional&&st.status==='missing');el('easyBack').disabled=locked||E.plan(session)[0]?.id===current;
  el('easyConfirm').disabled=locked;el('easyRepeat').disabled=locked;el('easyDefer').disabled=locked;el('easySkip').disabled=locked;
 }
 function renderTrials(){
  const list=el('trials');list.replaceChildren();
  for(const [idx,o] of session.events.entries()){if(o.step!==current)continue;const n=make('div','#'+(idx+1)+' · '+summaryEvent(o));n.className='trial';const c=session.decision.contexts.find(c=>c.ref===idx+1);if(c)n.append(make('div',contextText(c)));list.append(n)}
  if(!list.childNodes.length)list.append(make('p','아직 기록이 없습니다.'));
  const selected=el('csvReading').value;const originals=session.events.map((o,i)=>({o,i})).filter(x=>x.o.step===current&&x.o.method==='csv'&&x.o.state==='continue');
  options('csvReading',[['','원본 선택'],...originals.map(({o,i})=>[String(i),'#'+(i+1)+' · '+(o.capture?'회차 '+o.capture.reading+' · ':'')+rxText(o.a)])]);
  if(originals.some(x=>String(x.i)===selected))el('csvReading').value=selected;
  else if(originals.length===1)el('csvReading').value=String(originals[0].i);
  const selectedInstrument=el('instrumentReading').value,imported=session.events.map((o,i)=>({o,i})).filter(x=>x.o.step===current&&x.o.method==='instrument'&&x.o.state==='continue');
  options('instrumentReading',[['','원본 선택'],...imported.map(({o,i})=>[String(i),'#'+(i+1)+' · '+I.sources[o.capture.source]+' · 회차 '+o.capture.reading+' · '+rxText(o.a)])]);
  if(imported.some(x=>String(x.i)===selectedInstrument))el('instrumentReading').value=selectedInstrument;else if(imported.length===1)el('instrumentReading').value=String(imported[0].i);
 }
 function elapsed(){return Math.max(session.events.at(-1)?.elapsedMs||0,Math.floor(performance.now()-t0))}
 function append(events){if(session.events.length+events.length>180)throw Error('최대 기록 수에 도달했습니다. 먼저 현재 검사를 저장하세요.');session.events.push(...events);const valid=new Set(Q.analyze(session,E.plan(session)).issues.map(i=>i.id));session.review=session.review.filter(x=>valid.has(x.id))}
 let quickKeys=[];
 function renderQuick(replies){const root=el('quickResponses');root.replaceChildren(make('strong','응답 빠른 입력'),make('p','버튼 또는 키패드 숫자 1~4로 응답을 선택합니다. 선택 후 시도 기록을 누르세요.'));quickKeys=replies.slice();const row=make('div');row.className='exam-row';for(const [i,r] of replies.entries()){const b=make('button',(i+1)+' · '+replyLabel[r]);b.type='button';b.className='btn ghost small';b.onclick=()=>selectQuick(r);row.append(b)}root.append(row)}
 function selectQuick(r){if(!session||locked||submitted||el('decision').value==='deferred')return;el('response').value=r;say('stepMsg','응답 선택: '+replyLabel[r]+' · 저장 전 확인하세요.')}
 el('quickResponses').addEventListener('keydown',e=>{if(e.repeat||e.altKey||e.ctrlKey||e.metaKey||!['1','2','3','4'].includes(e.key))return;const r=quickKeys[+e.key-1];if(r){e.preventDefault();selectQuick(r)}});
 const instrumentUI=BVInstrumentUI.mount({session:()=>session,locked:()=>locked||submitted,rx:E.rx,onImport:p=>{
  const prefix=p.parsed.kind==='autoref'?'objective-':'lensmeter-',events=p.parsed.readings.map(r=>{const st=E.plan(session).find(s=>s.id===prefix+r.eye);if(!st)throw Error('이번 검사 계획에 장비 측정 항목이 없습니다.');return E.observation({step:st.id,elapsedMs:elapsed(),state:'continue',response:'observed',a:r.rx,b:null,value:null,reason:null,method:'instrument',distanceCm:null,capture:{adapter:I.adapter,batch:p.batch,row:r.row,reading:r.reading,kind:p.parsed.kind,source:p.parsed.source}},st)});
  append(events);renderAll();renderTrials()
 }});
 el('confirmInstrument').onclick=()=>{if(locked||submitted||!session)return;try{const selected=el('instrumentReading').value,o=selected===''?null:session.events[+selected],st=step();if(o?.method!=='instrument'||o.step!==st.id||o.state!=='continue')throw Error('현재 검사에서 대조할 원본을 선택하세요.');append([E.observation({...o,elapsedMs:elapsed(),state:'confirmed'},st)]);renderAll();renderTrials();say('instrumentMsg','검사자가 대조 확인한 장비값을 기록했습니다.');if(!advanced)advanceEasy('원본과 대조 확인한 장비값을 기록했습니다.')}catch(e){say('instrumentMsg',e.message)}};
 function recordStep(){
  if(!session||locked||submitted)return false;try{
   const s=step(),state=el('decision').value,deferred=state==='deferred';
   const o=E.observation({step:s.id,elapsedMs:elapsed(),state,response:deferred?null:el('response').value,a:!deferred&&el('trialAS')?readRx('trialA'):null,b:!deferred&&el('trialBS')?readRx('trialB'):null,value:!deferred&&el('trialValue')?value('trialValue'):null,reason:deferred?el('reason').value:null,method:'manual',distanceCm:!deferred&&el('distanceCm')?value('distanceCm'):null},s);
   const ctx=deferred?null:readContext(o);append([o]);if(ctx)session.decision.contexts.push(ctx);renderAll();renderTrials();say('stepMsg','시도 기록됨. '+(state==='confirmed'?'다음 확인 항목을 열 수 있습니다.':state==='deferred'?'보류 사유를 보존했습니다.':'필요하면 추가 시도를 기록하세요.'));return true;
  }catch(e){say('stepMsg',e.message);return false}
 }
 el('record').onclick=recordStep;
 el('next').onclick=()=>{if(!session||locked)return;const n=E.report(session).next;if(n)choose(n);else say('stepMsg','계획 단계 확인 완료. 최종 처방 검토로 이동하세요.')};
 el('objectiveCsv').onchange=async e=>{
  const n=++csvVersion,f=e.target.files[0];e.target.value='';pendingCsv=null;show('csvPreview',false);show('csvApply',false);if(!f||locked||!session)return;
  const active=session,selected=current;
  try{
   if(f.size>16384)throw Error('최대 60개의 양안 원본 수치 파일만 사용하세요.');
   const parsed=D.parse(await f.text(),E.rx);if(n!==csvVersion||active!==session||locked||selected!==current||submitted)return;
   const root=el('csvPreview');root.replaceChildren(make('p','파일 읽기 성공 · '+parsed.readings.length+'개 원본. 아직 기록하지 않았습니다.'));
   for(const r of parsed.readings){const n=make('div','행 '+r.row+' · '+E.sides[r.eye]+' · 회차 '+r.reading+' · '+rxText(r.rx));n.className='trial';root.append(n)}
   pendingCsv={active,selected,parsed,batch:crypto.randomUUID()};show('csvPreview',true);show('csvApply',true);say('csvMsg','파일 원본과 좌우 값을 대조한 후 기록하세요.');
  }catch(err){if(n===csvVersion)say('csvMsg',err.message)}
 };
 el('csvApply').onclick=()=>{
  const p=pendingCsv;if(!p||p.active!==session||p.selected!==current||locked||submitted)return;
  try{const events=p.parsed.readings.map(r=>E.observation({step:'objective-'+r.eye,elapsedMs:elapsed(),state:'continue',response:'observed',a:r.rx,b:null,value:null,reason:null,method:'csv',distanceCm:null,capture:{adapter:p.parsed.adapter,batch:p.batch,row:r.row,reading:r.reading}},E.plan(session).find(s=>s.id==='objective-'+r.eye)));
   append(events);pendingCsv=null;show('csvPreview',false);show('csvApply',false);renderAll();renderTrials();say('csvMsg',events.length+'개 파일 원본을 기록했습니다. 특정 원본을 선택하여 대조 확인하세요. 평균이나 최종 도수는 자동 산출하지 않습니다.');
  }catch(e){say('csvMsg',e.message)}
 };
 const signed=n=>n>0?'+'+n:String(n);
 function renderEvidence(a){
  const root=el('evidence');root.replaceChildren();if(!a)return;
  root.append(make('h3','반복 응답 분석'),make('p','같은 기록 도수를 기준으로 응답을 대조합니다. 시표, 검사 환경과 제시 방식은 검사자가 별도로 확인해야 합니다.'));
  const counts=make('p','비교 조건 '+a.stats.comparisonGroups+'개 · 반복 비교 '+a.stats.repeatedGroups+'개 · 응답 변화 '+a.stats.variableGroups+'개 · 미검토 '+a.open.length+'건');
  counts.id='evidenceCount';root.append(counts);
  for(const issue of a.issues){
   const row=make('div');row.className='evidence-item';const h=make('button',issue.label+' · '+E.sides[stepEye(issue.step)]);h.type='button';h.className='evidence-link';h.disabled=locked;h.onclick=()=>choose(issue.step);
   row.append(h,make('p',issue.message+' (기록 '+issue.refs.map(n=>'#'+n).join(', ')+')'));
   if(issue.reviewed){
    row.append(make('span','검토 기록: '+Q.reasonLabels[issue.reason]));
    const cancel=make('button','검토 취소');cancel.type='button';cancel.className='btn small ghost';cancel.disabled=locked;cancel.onclick=()=>{session.review=session.review.filter(x=>x.id!==issue.id);renderAll()};row.append(cancel)
   }else{
    const reason=make('select');reason.setAttribute('aria-label','검토 근거');reason.append(new Option('검토 근거 선택',''),...Q.reasons.map(k=>new Option(Q.reasonLabels[k],k)));reason.disabled=locked;
    const b=make('button','검토 완료 기록');b.type='button';b.className='btn small ghost';b.disabled=locked;b.onclick=()=>{if(!reason.value)return;session.review.push({id:issue.id,reason:reason.value});renderAll()};
    row.append(reason,b)
   }
   root.append(row)
  }
  if(a.groups.length){
   const d=make('details'),s=make('summary','조건별 응답 분포 · 선택된 도수 추천 아님');d.append(s);
   for(const g of a.groups){
    const row=make('div');row.className='trial';const names=g.type==='color'?['red','green','balanced','unsure']:['first','second','same','unsure'];
    const text=names.map(k=>(k==='first'?'조건 1':k==='second'?'조건 2':replyLabel[k])+' '+g.counts[k]).join(' · ');
    row.append(make('strong',g.label+' · '+E.sides[g.eye]),make('div',g.conditions.map((rx,i)=>(g.ordered?(i===0?'우안':'좌안'):'조건 '+(i+1))+' '+rxText(rx)).join(' / ')),make('div',text+' · 기록 '+g.refs.map(n=>'#'+n).join(', ')));d.append(row)
   }root.append(d)
  }
 }
 function addSelect(root,id,label,choices,placeholder='선택'){
  const l=make('label',label),n=make('select');n.id=id;n.append(new Option(placeholder,''),...Object.entries(choices).map(([k,v])=>new Option(v,k)));l.append(n);root.append(l);return n
 }
 function addNumber(root,id,label){const l=make('label',label),n=make('input');n.id=id;n.inputMode='decimal';n.autocomplete='off';n.placeholder='미측정';l.append(n);root.append(l);return n}
 function renderContext(st){
  const root=el('contextInputs'),methods=J.methods[st.id.slice(0,-2)];root.replaceChildren();show('contextInputs',!!methods);if(!methods)return;
  root.append(make('strong','실제 검사 조건'),make('p','방법을 선택해 기록하면 같은 조건과 응답을 비교합니다. 기존 기록에는 조건이 없을 수 있습니다.'));
  const grid=make('div');grid.className='exam-grid';root.append(grid);
  addSelect(grid,'comparisonMethod','검사 방법',methods,'미기록 (비교 분석 제외)');
  addSelect(grid,'comparisonInstrument','검사 장비',J.instruments);
  addSelect(grid,'comparisonTarget','실제 시표',J.targets);
  addNumber(grid,'comparisonDistance','실제 검사거리 (cm)');
  addNumber(grid,'comparisonAcuityA','A 실제 소수시력 (선택)');
  if(st.type==='compare')addNumber(grid,'comparisonAcuityB','B 실제 소수시력 (선택)')
 }
 function readContext(o){
  if(!el('comparisonMethod')?.value){
   if(['comparisonInstrument','comparisonTarget','comparisonDistance','comparisonAcuityA','comparisonAcuityB'].some(id=>el(id)?.value))throw Error('실제 검사 방법을 선택하세요.');
   return null
  }
  return J.context({ref:session.events.length+1,method:el('comparisonMethod').value,instrument:el('comparisonInstrument').value,target:el('comparisonTarget').value,distanceCm:value('comparisonDistance'),acuityA:value('comparisonAcuityA',true),acuityB:el('comparisonAcuityB')?value('comparisonAcuityB',true):null},[...session.events,o])
 }
 function contextText(c){return '#'+c.ref+' · '+c.method+' · '+J.instruments[c.instrument]+' · '+J.targets[c.target]+' · '+c.distanceCm+' cm'+(c.acuityA!==null?' · A 시력 '+c.acuityA:'')+(c.acuityB!==null?' · B 시력 '+c.acuityB:'')}
 const actionText={collect:'실제 응답 수집','record-context':'검사 조건 추가','check-condition':'제시 조건 대조','repeat-review':'상충·불확실 응답 재확인','repeat-comparison':'비교 조건 재확인','review-preference':'일치하는 응답 근거 검토','review-endpoint':'차이 없음·균형 응답 검토'};
 function renderDecision(st){
  const root=el('decisionDetail'),d=J.inspect(session,st);root.replaceChildren();show('decisionDetail',!!d);if(!d)return;root.dataset.action=d.action;
  root.append(make('strong',actionText[d.action]),make('p',d.note));
  if(d.refs.length)root.append(make('p','근거 기록 '+d.refs.map(x=>'#'+x).join(', ')));
  if(d.counts){const labels={...replyLabel};root.append(make('p',Object.entries(d.counts).filter(([,n])=>n).map(([k,n])=>labels[k]+' '+n+'회').join(' · ')||'명확한 응답 없음'))}
  if(d.observation){const o=d.observation;root.append(make('p','최신 '+o.latest+' ('+o.distance+' cm)'+(o.prior===null?'':' · 이전 '+o.prior+' ('+o.priorDistance+' cm)')))}
  if(d.optics){const x=d.optics;root.append(make('p','기록 도수 A→B: SPH '+signed(x.sphereDelta)+' D · CYL '+signed(x.cylinderDelta)+' D · 축차 '+(x.axisDifference===null?'해당 없음':x.axisDifference+'°')+' · SE 차 '+signed(x.sphericalEquivalentDelta)+' D'))}
  if(d.acuityComparison){const x=d.acuityComparison;root.append(make('p','실제 기록 소수시력 A '+x.a+' / B '+x.b+' · '+(x.equal?'기록상 같은 시력':'기록상 다른 시력')+' · 상대적으로 플러스인 제시 조건 '+x.higherPlus+' (선택 권고 아님)'))}
  if(d.preference)root.append(make('p','관찰 응답: '+replyLabel[d.preference]+' · 마지막 기록의 제시 순서 기준. 처방 후보가 아닙니다.'));
  if(d.repeat){const b=make('button',st.eye==='B'?'같은 우·좌안 조건 다시 입력':'기존 조건으로 재검사 준비');b.type='button';b.className='btn small ghost';b.disabled=locked;b.onclick=()=>{if(locked||!el('trialAS'))return;fillRx('trialA',d.repeat.a);if(el('trialBS'))fillRx('trialB',d.repeat.b);const c=d.repeat.context;for(const [id,val] of [['comparisonMethod',c.method],['comparisonInstrument',c.instrument],['comparisonTarget',c.target],['comparisonDistance',c.distanceCm],['comparisonAcuityA',''],['comparisonAcuityB','']])if(el(id))el(id).value=val;el('response').value='';el('decision').value='continue';el('decision').onchange();say('stepMsg','실제 재검사 후 새 응답을 입력하세요. 새로운 도수나 응답을 만들지 않았습니다.')};root.append(b)}
 }
 function functionalText(r){const k=J.functional[r.kind];return k.label+' · '+E.sides[r.eye]+' · '+k.methods[r.method]+' · '+(r.status==='deferred'?'보류: '+J.reasons[r.reason]:r.distanceCm+' cm · '+J.correction[r.correction]+' · '+Object.entries(r.values).map(([f,v])=>k.fields[f][0]+': '+(v===null?'미측정':v)).join(' / ')+(r.response?' · '+k.responses[r.response]:'') )}
 function functionalState(){const d=el('functionalState').value==='deferred';show('functionalObserved',!d);show('functionalReasonWrap',d);for(const n of el('functionalObserved').querySelectorAll('input,select'))n.disabled=d||locked;el('functionalReason').disabled=!d||locked}
 options('functionalKind',Object.entries(J.functional).map(([k,v])=>[k,v.label]));
 options('functionalCorrection',[['','선택'],...Object.entries(J.correction)]);
 options('functionalReason',[['','선택'],...Object.entries(J.reasons)]);
 function functionalForm(){const k=J.functional[el('functionalKind').value];options('functionalEye',k.eyes.map(x=>[x,E.sides[x]]));options('functionalMethod',Object.entries(k.methods));const root=el('functionalFields');root.replaceChildren();for(const [key,[label]] of Object.entries(k.fields))addNumber(root,'function_'+key,label);if(k.responses)addSelect(root,'functionalResponse','실제 관찰 응답',k.responses);functionalState()}
 el('functionalKind').onchange=functionalForm;el('functionalState').onchange=functionalState;functionalForm();
 function renderFunctionalHistory(){const root=el('functionalHistory');root.replaceChildren();for(const [i,r] of session.decision.functional.entries()){const row=make('div','#'+(i+1)+' · '+functionalText(r));row.className='trial';root.append(row)}if(!session.decision.functional.length)root.append(make('p','기록된 추가 기능검사 없음. 실시 여부는 검사자가 판단합니다.'));el('functionalAdd').disabled=locked||session.decision.functional.length>=J.maxFunctional}
 el('functionalAdd').onclick=()=>{if(!session||locked||submitted)return;try{if(session.decision.functional.length>=J.maxFunctional)throw Error('최대 기록 수에 도달했습니다.');const kind=el('functionalKind').value,k=J.functional[kind],status=el('functionalState').value,observed=status==='observed';const rec=J.functionalRecord({id:crypto.randomUUID(),kind,eye:el('functionalEye').value,method:el('functionalMethod').value,status,distanceCm:observed?value('functionalDistance'):null,correction:observed?el('functionalCorrection').value:null,values:observed?Object.fromEntries(Object.keys(k.fields).map(key=>[key,value('function_'+key,true)])):null,response:observed&&k.responses?el('functionalResponse').value:null,reason:observed?null:el('functionalReason').value});session.decision.functional.push(rec);renderAll();say('functionalMsg','추가 검사 원본을 기록했습니다. 진단·처방은 생성하지 않습니다.')}catch(e){say('functionalMsg',e.message)}};
 function chartText(run){const s=C.summary(run.trials);return run.type+' · '+(run.display?'환자용 별도 화면 · ':'')+run.calibration.distanceCm+' cm · 응답 '+s.n+'개 중 일치 '+s.correct+' · '+run.ended+' · 명목 시표 기록'}
 function renderStage(r){
  if(!session||!current)return;
  const st=step(),plan=P.inspect(session,st,r),root=el('stagePlan');root.replaceChildren();
  const labels={'check-prerequisite':'선행 기록 확인','review-evidence':'반복 응답 검토','recheck-response':'불확실 응답 재확인','record-context':'작업거리 확인','operator-confirmed':'검사자 확인됨',collect:'실제 검사 응답 수집'};
  root.append(make('strong',labels[plan.action]),make('p',plan.note));
  for(const item of plan.todo){const b=make('button',item.label);b.className='btn ghost small';b.type='button';b.disabled=locked;b.onclick=()=>choose(item.step);root.append(b)}
  if(plan.context)root.append(make('p','문진의 작업거리가 미확인 상태입니다. 실제 검사거리를 별도 기록하세요.'));
  if(plan.repeat){const b=make('button','직전 기록 조건 다시 불러오기');b.className='btn ghost small';b.type='button';b.disabled=locked;b.onclick=()=>{if(locked)return;if(el('trialAS'))fillRx('trialA',plan.repeat.a);if(el('trialBS'))fillRx('trialB',plan.repeat.b);say('stepMsg','기존 조건만 채웠습니다. 실제 재검사 후 응답을 기록하세요.')};root.append(b)}
  renderDecision(st);show('chartTools',st.type==='acuity');el('openChart').disabled=locked||session.chartRuns.length>=C.maxRuns;
  const history=el('chartHistory');history.replaceChildren(make('p','시표 원본과 실제 검사자가 확인한 소수시력은 분리됩니다.'));
  for(const run of session.chartRuns.filter(a=>a.step===current)){const details=make('details');details.append(make('summary',chartText(run)));for(const row of C.summary(run.trials).levels)details.append(make('div','명목 logMAR '+(row.level/10).toFixed(1)+' · 일치 '+row.correct+'/'+row.n+' · 불확실 '+row.unsure));history.append(details)}
 }
 function closeChart(){chartContext=null;el('chartDialog').close();el('chartFrame').removeAttribute('src')}
 el('openChart').onclick=()=>{if(!session||locked||submitted||step().type!=='acuity'||session.chartRuns.length>=C.maxRuns)return;const token=crypto.randomUUID();chartContext={token,session,step:current};el('chartFrame').src='chart.html?step='+encodeURIComponent(current)+'&token='+token;el('chartDialog').showModal()};
 el('closeChart').onclick=()=>{if(confirm('검안실에 추가하지 않은 시표 응답은 삭제됩니다. 닫을까요?'))closeChart()};
 el('chartDialog').addEventListener('cancel',e=>{e.preventDefault();el('closeChart').click()});
 window.addEventListener('message',e=>{const c=chartContext;if(!c||e.origin!==location.origin||e.source!==el('chartFrame').contentWindow||e.data?.type!=='BV_CHART_RUN'||e.data.token!==c.token||c.session!==session||c.step!==current||locked||submitted)return;try{const run=C.normalize(e.data.run);if(run.step!==current||session.chartRuns.length>=C.maxRuns||session.chartRuns.some(x=>x.id===run.id))throw Error('시표 기록을 확인하세요.');session.chartRuns.push(run);closeChart();renderAll();say('stepMsg','시표 응답 원본만 추가했습니다. 실제 검사 시력값은 검사자가 확인하여 입력하세요.')}catch(err){closeChart();say('stepMsg',err.message)}});
 function stepEye(id){return E.plan(session).find(s=>s.id===id)?.eye||'B'}
 function renderRoute(r){
  const info=R.inspect(session,r),root=el('routeNext');root.replaceChildren(make('p',info.next.why),make('p','기본 '+info.counts.requiredResolved+'/'+info.counts.required+' · 선택 '+info.counts.optionalResolved+'/'+info.counts.optional+' 검토'));
  if(info.next.step){const st=r.items.find(x=>x.id===info.next.step);if(st)root.append(make('strong',st.label+' · '+E.sides[st.eye]))}
  if(info.nearPrompt)root.append(make('p','근거리 용도/불편 기록: 근용 검사 추가 여부를 확인하세요.'));
  if(R.hasNear(session))root.append(make('p','근용 검사 포함: 검사자 선택'));
  else if(R.nearReviewed(session))root.append(make('p','근용 검사 해당 없음: 검사자 판단 기록'));
  const prompts=el('routePrompts');prompts.replaceChildren();
  for(const p of info.prompts){const b=make('button',p.label+' · '+E.sides[p.eye]+' · '+stateLabel[p.status]);b.className='btn ghost small';b.type='button';b.disabled=locked;b.onclick=()=>choose(p.step);const line=make('div');line.className='trial';line.append(b,make('p',p.notes.join(' / ')+(p.refs.length?' · 기록 '+p.refs.map(n=>'#'+n).join(', '):'')));prompts.append(line)}
  if(!info.prompts.length)prompts.append(make('p','현재 기록으로 표시할 선택검사 근거 없음. 검사자가 필요한 검사를 선택할 수 있습니다.'));
  el('routeGo').disabled=locked||!info.next.step;
  el('routeGo').onclick=()=>{if(!locked&&info.next.step)choose(info.next.step)};
  show('addNear',!R.hasNear(session));el('addNear').disabled=locked;
  show('declineNear',info.nearPrompt);el('declineNear').disabled=locked
 }
 el('addNear').onclick=()=>{if(locked||submitted||!session||R.hasNear(session))return;try{if(!confirm('검사자 판단으로 이번 검안에 근용 검사 항목을 추가할까요? 기존 원본은 유지합니다.'))return;session.route=R.addNear(session,R.needsNear(session)?'reported':'operator');renderAll();say('routeMsg','근용 검사 3개 항목 추가 · 기존 기록 유지.')}catch(e){say('routeMsg',e.message)}};
 el('declineNear').onclick=()=>{if(locked||submitted||!session)return;try{if(!confirm('근용 검사를 실시하지 않는다는 검사자 판단을 기록할까요? 이후 필요한 경우 추가할 수 있습니다.'))return;session.route=R.declineNear(session);renderAll();say('routeMsg','근용 검사 해당 없음 판단 기록.')}catch(e){say('routeMsg',e.message)}};
 function renderOptional(r){
  const root=el('optionalList');root.replaceChildren();const eligible=r.items.filter(x=>x.optional&&x.status==='missing');show('optionalPanel',eligible.length>0);
  const groups=new Map();for(const it of eligible){const family=it.id.slice(0,-2);if(!groups.has(family))groups.set(family,[]);groups.get(family).push(it)}
  for(const [family,rows] of groups){const label=make('label');label.className='checkline';const box=make('input');box.type='checkbox';box.value=family;box.disabled=locked;box.dataset.steps=rows.map(x=>x.id).join(',');box.onchange=()=>{el('skipSelected').disabled=locked||!root.querySelector('input:checked')};label.append(box,document.createTextNode(rows[0].label+' · '+rows.map(x=>E.sides[x.eye]).join('/')));root.append(label)}
  el('skipSelected').disabled=true
 }
 el('skipSelected').onclick=()=>{if(locked||submitted||!session)return;try{const eligible=new Set(E.report(session).items.filter(x=>x.optional&&x.status==='missing').map(x=>x.id)),ids=[...el('optionalList').querySelectorAll('input:checked')].flatMap(x=>x.dataset.steps.split(',')).filter(x=>eligible.has(x));if(!ids.length)return;
  if(!confirm(ids.length+'개 선택 검사에 대해 검사자가 해당 없음으로 판단했습니까? 실제 실시한 검사는 제외하지 마세요.'))return;
  append(ids.map(id=>{const st=E.plan(session).find(s=>s.id===id);return E.observation({step:id,elapsedMs:elapsed(),state:'deferred',response:null,a:null,b:null,value:null,reason:'not-indicated',method:'manual',distanceCm:null},st)}));renderAll();renderTrials();say('stepMsg',ids.length+'개 선택 검사에 검사자 판단 해당 없음을 기록했습니다.')
 }catch(e){say('stepMsg',e.message)}};
 function renderAll(){
  const r=E.report(session),list=el('steps');list.replaceChildren();
  say('progress',r.resolved+' / '+r.total+' 단계 확인');say('attemptCount',session.events.length+'개 시도 · 시표 '+session.chartRuns.length+'회 · 기능 '+session.decision.functional.length+'건');el('meter').max=r.total;el('meter').value=r.resolved;
  for(const i of r.items){const b=make('button');b.type='button';b.setAttribute('aria-current',String(i.id===current));b.append(make('span',i.label+' · '+E.sides[i.eye]),make('small',stateLabel[i.status]));b.onclick=()=>choose(i.id);b.disabled=locked;list.append(b)}
  const checks=el('checks');checks.replaceChildren();
  const flags=r.flags.filter(f=>f.reason!=='아직 기록되지 않았습니다.');
  if(r.next&&!flags.some(f=>f.step===r.next)){const i=r.items.find(j=>j.id===r.next);flags.unshift({step:i.id,label:i.label+' · '+E.sides[i.eye],reason:r.analysis?.open.some(f=>f.step===r.next)?'반복 응답·원본 확인 필요':'다음 미기록 단계'})}
  if(!flags.length)checks.append(make('p',r.ready?'계획 단계가 확인되었습니다. 검사자가 최종 결과를 검토하세요.':'확인 항목을 기록하세요.'));
  for(const f of flags){const row=make('div');row.className='check-item';const title=make(f.step?'button':'strong',f.label);if(f.step){title.onclick=()=>choose(f.step);title.disabled=locked}row.append(title,make('span',f.reason));checks.append(row)}
  renderEvidence(r.analysis);renderStage(r);renderFunctionalHistory();renderOptional(r);renderRoute(r);renderEasy(r);
  const prior=person?.previousFinal?.pair||person?.visits?.find(v=>v.record.final)?.record.final;
  const comparisons=[['이전 확정 처방',prior],['이번 타각검사',E.pair(session,'objective')],['이번 자각검사',E.pair(session,'subjective')]];
  el('comparison').replaceChildren(make('h3','도수 원본 비교'));
  for(const [label,p] of comparisons){const n=make('div',label+' · R '+rxText(p?.R)+' · L '+rxText(p?.L));n.className='trial';el('comparison').append(n)}
  const pairs=[['타각 → 자각',comparisons[1][1],comparisons[2][1]],['이전 → 자각',comparisons[0][1],comparisons[2][1]]];
  for(const [label,from,to] of pairs)for(const e of ['R','L']){
   const d=Q.delta(from?.[e],to?.[e]);if(!d)continue;
   const n=make('div',label+' · '+E.sides[e]+' · '+(d.equivalent?'동일 도수 표기':'SPH Δ '+signed(d.S)+' D / CYL Δ '+signed(d.C)+' D / 축차 '+(d.A===null?'해당 없음':d.A+'°')));
   n.className='trial';el('comparison').append(n)
  }
  if(pairs.some(([,a,b])=>a&&b))el('comparison').append(make('p','마이너스 원주 표기로 변환한 기록상 차이입니다. 임상 정상 범위나 권장 처방을 뜻하지 않습니다.'));
  const can=r.ready&&!el('pauseFinal').checked;show('finalFields',can);el('pauseFinal').disabled=!r.ready||locked;
  // No automatic dose copying and no hidden final prescription when incomplete.
 }
 // A CSV observation remains attributed to CSV when explicitly confirmed unchanged.
 const confirmCSV=make('button','가져온 원본을 대조 확인');confirmCSV.className='btn small ghost';confirmCSV.type='button';confirmCSV.id='confirmCsv';el('fileImport').append(confirmCSV);
 confirmCSV.onclick=()=>{
  if(locked||submitted||!session)return;try{const s=step(),idx=el('csvReading').value,o=idx===''?null:session.events[+idx];if(o?.method!=='csv'||o.state!=='continue'||o.step!==s.id)throw Error('이 단계에서 대조 확인할 파일 원본을 선택하세요.');
  append([E.observation({...o,elapsedMs:elapsed(),state:'confirmed'},s)]);renderAll();renderTrials();say('csvMsg','검사자가 대조 확인한 CSV 수치가 기록되었습니다.');if(!advanced)advanceEasy('원본과 대조 확인한 파일 수치를 기록했습니다.')}catch(e){say('csvMsg',e.message)}
 };
 for(const e of ['R','L'])rxFields(el('finalRx'),'final'+e,E.sides[e]);
 el('pauseFinal').onchange=renderAll;
 el('useSubjective').onclick=()=>{if(locked||submitted||!session||!E.report(session).ready)return;const p=E.pair(session,'subjective');if(!p)return;if(!confirm('확인된 자각 검사값만 최종 입력란에 복사합니다. 실제 최종 처방은 검사자가 확인·수정해야 합니다.'))return;fillRx('finalR',p.R);fillRx('finalL',p.L);say('reviewMsg','검사자가 확인한 기존 자각값을 초안으로 복사했습니다. 최종 도수와 ADD를 직접 확인하세요.')};
 function freeze(b){
  locked=b;if(b)instrumentUI.clear();
  for(const n of el('session').querySelectorAll('input,select,button'))if(!['save','edit','approved'].includes(n.id))n.disabled=b;
  el('hold').disabled=b;el('reset').disabled=saving;
  if(!b){instrumentUI.activate(current);el('decision').onchange();functionalState();renderAll()}
 }
 el('review').onclick=()=>{
  if(locked||submitted||!session)return;try{
   const protocol=E.normalize(session),r=E.report(protocol),objective=E.pair(protocol,'objective'),subjective=E.pair(protocol,'subjective');
   const final=r.ready&&!el('pauseFinal').checked?{R:readRx('finalR'),L:readRx('finalL')}:null;
   const rec=V.normalize({depth:null,objective,source:objective?E.source(protocol):null,subjective,final,ADD:final?value('finalAdd'):null,protocol});
   draft=person&&!demo?{requestId:crypto.randomUUID(),consentId:person.consentId,reviewed:true,record:rec}:null;
   say('summary',(person?name(person):'가상 기록 · 서버 저장 없음')+'\n'+r.resolved+'/'+r.total+' 단계 확인, '+protocol.events.length+'개 시도 · 시표 '+protocol.chartRuns.length+'회\n'+(final?'확정 도수: R '+rxText(final.R)+' / L '+rxText(final.L)+' · ADD '+rec.ADD:'검사 과정만 저장 · 기존 처방 유지')+'\n\n'+protocol.events.map((o,i)=>'#'+(i+1)+' '+o.step+' · '+summaryEvent(o)).join('\n')+'\n\n시표 원본 (임상 시력값 아님)\n'+protocol.chartRuns.map(chartText).join('\n')+'\n\n검사 범위 변경\n'+protocol.route.changes.map(c=>(c.type==='add-near'?'근용 추가':'근용 해당 없음')+' · '+R.reasons[c.reason]+' · 기록 '+c.atEvent+'건 이후').join('\n')+'\n\n검사 환경 기록\n'+protocol.decision.contexts.map(contextText).join('\n')+'\n\n기능 검사 원본\n'+protocol.decision.functional.map(functionalText).join('\n')+'\n\n검토 기록 ('+Q.policy+')\n'+r.analysis.issues.map(i=>i.id+' · '+(i.reviewed?Q.reasonLabels[i.reason]:'미검토')).join('\n'));
   pendingCsv=null;show('csvPreview',false);show('csvApply',false);show('reviewBox',true);show('approval',!!draft);show('save',!!draft);el('approved').checked=false;el('save').disabled=true;freeze(true);say('reviewMsg',draft?'저장할 원본과 대상 손님을 확인하세요.':'가상 미리보기입니다. 서버로 전송되지 않습니다.');
  }catch(e){say('reviewMsg',e.message)}
 };
 el('approved').onchange=()=>{el('save').disabled=!el('approved').checked||saving||submitted};
 el('edit').onclick=()=>{if(saving||submitted)return;draft=null;show('reviewBox',false);freeze(false)};
 el('save').onclick=async()=>{
  if(!draft||!person||saving||submitted||demo||!el('approved').checked)return;
  saving=true;el('save').disabled=el('edit').disabled=el('reset').disabled=el('approved').disabled=true;say('reviewMsg','저장 중…');
  try{const r=await request('/'+person.customer.id,{method:'POST',headers:{'Content-Type':'application/json','X-BV-Visit':'1'},body:JSON.stringify(draft)});person=r;renderPrevious();submitted=true;draft=null;say('reviewMsg','저장 완료 · 기록 #'+r.receipt.id+(r.receipt.exam_id?' · 확정 처방 반영':' · 기존 처방 유지'));show('reviewBox',false)}
  catch(e){say('reviewMsg',e.message+' 동일한 요청으로 재시도할 수 있습니다.');el('save').disabled=el('approved').disabled=false}
  finally{saving=false;el('reset').disabled=false}
 };
 window.addEventListener('pagehide',()=>{version++;csvVersion++;instrumentUI.clear();if(chartContext)closeChart();draft=person=session=pendingCsv=null;for(const n of document.querySelectorAll('input,select'))n.value='';for(const id of ['prior','summary','comparison','evidence','trials','state','functionalHistory','decisionDetail','contextInputs'])el(id).replaceChildren()});
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 setMode(false);start()
})();
