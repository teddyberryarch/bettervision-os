'use strict';
(()=>{
 const E=BVExam,V=BVVisit,el=id=>document.getElementById(id),show=(id,v)=>el(id).hidden=!v,say=(id,t)=>el(id).textContent=t;
 const make=(tag,v)=>{const n=document.createElement(tag);if(v!=null)n.textContent=v;return n};
 const options=(id,entries)=>{el(id).replaceChildren(...entries.map(([v,n])=>new Option(n,v)))};
 const stateLabel={missing:'미기록',review:'확인 필요',blocked:'보류',confirmed:'확인',excluded:'해당 없음'};
 const replyLabel={observed:'관찰값 기록',first:'첫 번째',second:'두 번째',same:'차이 없음',red:'빨간색',green:'초록색',balanced:'같음',unsure:'불확실'};
 const reasonLabel={'not-indicated':'해당 없음',unable:'검사 불가',equipment:'장비 확인',refer:'추가 평가 / 의뢰',other:'기타'};
 const rxText=v=>v?[v.S,v.C,v.A??'—'].join(' / '):'—';
 const url=new URL(location.href),target=url.searchParams.get('customer');
 let person=null,demo=false,session=null,current=null,t0=0,draft=null,saving=false,submitted=false,locked=false,version=0;
 const request=async(path,opts)=>{const r=await fetch('/api/optical-visits'+path,{cache:'no-store',...opts});const b=await r.json();if(!r.ok||!b.ok)throw Object.assign(Error(b.error||'서버 확인이 필요합니다.'),{code:r.status});return b};
 const name=p=>p.customer.name+' · '+p.customer.store+' · #'+p.customer.id;
 function rxFields(root,prefix,title){
  const fieldset=make('fieldset'),legend=make('legend',title),grid=make('div');grid.className='rx-fields';
  fieldset.append(legend,grid);
  for(const [field,label] of [['S','SPH (D)'],['C','CYL (D)'],['A','AXIS (°)']]){
   const l=make('label',label),i=make('input');i.id=prefix+field;i.inputMode='decimal';i.autocomplete='off';i.maxLength=9;i.placeholder='미입력';l.append(i);grid.append(l)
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
 function summaryEvent(o){return (o.state==='deferred'?'보류: '+reasonLabel[o.reason]:replyLabel[o.response]+' · '+(o.state==='confirmed'?'검사자 확인':'시도')+(o.a?' · A '+rxText(o.a):'')+(o.b?' · B '+rxText(o.b):'')+(o.value!==null?' · '+o.value:'')+(o.distanceCm!==null?' · 검사거리 '+o.distanceCm+' cm':''))+' · '+o.method+' · '+Math.floor(o.elapsedMs/1000)+'초'}
 function renderPrevious(){
  el('prior').replaceChildren();
  for(const row of person?.visits||[]){
   const d=make('details'),s=make('summary',new Date(row.created_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+(row.exam_id?' · 확정 처방':' · 검사 기록'));
   d.append(s,make('div','R '+rxText(row.record.final?.R)+' / L '+rxText(row.record.final?.L)));
   if(row.record.protocol){
    if(!row.exam_id&&row.consent_id===person.consentId&&!person.visits.some(v=>v.record.protocol?.resumeFrom===row.id)&&!session&&!submitted){
      const b=make('button','이 검사 이어서 기록');b.className='btn small ghost';b.type='button';b.onclick=()=>resume(row);d.append(b);
    }
    for(const o of row.record.protocol.events){const n=make('div',o.step+' · '+summaryEvent(o));n.className='trial';d.append(n)}
   }
   el('prior').append(d)
  }
  show('previous',!!person?.visits?.length)
 }
 async function start(){
  try{const r=await request('');for(const p of r.customers)el('client').append(new Option(p.name+' · '+p.tail+' (#'+p.id+')',p.id));show('chooser',true);say('state',r.store+' · 손님 선택 후 검사를 시작하세요.');if(target){el('client').value=target;if(el('client').value)await select()}}
  catch(e){say('state',e.message+' 실제 고객 자료를 입력하지 마세요.');show('demo',true);show('login',e.code===401)}
 }
 async function select(){
  const id=el('client').value,n=++version;person=null;show('setup',false);show('previous',false);el('prior').replaceChildren();if(!id)return;
  el('client').disabled=true;
  try{const p=await request('/'+id);if(n!==version)return;person=p;say('state',name(p)+' · 기록 동의 확인');renderPrevious();show('setup',true);show('reset',true)}
  catch(e){if(n===version){say('state',e.message);el('client').disabled=false}}
 }
 el('client').onchange=select;
 el('demo').onclick=()=>{if(person||session)return;demo=true;show('demo',false);show('reset',true);show('setup',true);say('state','가상 검안 · 어떤 값도 서버에 저장되지 않습니다.');el('use').value='far';el('glasses').value='no';el('near').value='no';el('objectiveMethod').value='autoref';el('begin').click()};
 el('reset').onclick=()=>{if(saving)return;if(confirm('현재 검사 화면을 지우고 새로 시작할까요? 저장된 기록은 남습니다.'))location.replace('guided-exam.html')};
 el('begin').onclick=()=>{
  if(session||(!person&&!demo))return;try{
   if(!el('use').value||!el('glasses').value||!el('near').value||!el('objectiveMethod').value)throw Error('문진 선택 항목을 확인하세요.');
   session={format:E.format,config:E.config({use:el('use').value,glasses:el('glasses').value==='yes',near:el('near').value==='yes',hold:el('hold').checked,complaints:[...el('complaints').querySelectorAll('input:checked')].map(n=>n.value),objectiveMethod:el('objectiveMethod').value,workingDistanceCm:value('workDistance',true)}),events:[],resumeFrom:null};
   t0=performance.now();for(const id of ['use','glasses','near','objectiveMethod','workDistance','begin'])el(id).disabled=true;
   for(const n of el('complaints').querySelectorAll('input'))n.disabled=true;
   show('session',true);current=E.steps(session.config)[0].id;renderAll();renderStep();
  }catch(e){say('setupMsg',e.message)}
 };
 el('hold').onchange=()=>{if(session&&!locked){session.config.hold=el('hold').checked;renderAll()}};
 function resume(row){
  if(session||!person||demo||submitted)return;
  try{
    const prior=E.normalize(row.record.protocol);session={...prior,resumeFrom:row.id};
    el('use').value=prior.config.use;el('glasses').value=prior.config.glasses?'yes':'no';el('near').value=prior.config.near?'yes':'no';
    el('objectiveMethod').value=prior.config.objectiveMethod;el('workDistance').value=prior.config.workingDistanceCm??'';el('hold').checked=prior.config.hold;
    for(const n of el('complaints').querySelectorAll('input')){n.checked=prior.config.complaints.includes(n.value);n.disabled=true}
    for(const id of ['use','glasses','near','objectiveMethod','workDistance','begin'])el(id).disabled=true;
    t0=performance.now()-(prior.events.at(-1)?.elapsedMs||0);current=E.report(session).next||E.steps(session.config)[0].id;
    show('session',true);renderAll();renderStep();say('setupMsg','기록 #'+row.id+'에서 이어서 검사합니다. 이전 시도는 변경하지 않습니다.');
  }catch(e){say('setupMsg',e.message)}
 }
 function step(){return E.steps(session.config).find(s=>s.id===current)}
 function choose(id){if(locked||submitted)return;current=id;renderAll();renderStep()}
 function renderStep(){
  const s=step(),root=el('stepInputs');root.replaceChildren();say('stepEye',E.sides[s.eye]);say('stepTitle',s.label);
  say('stepHint',s.type==='acuity'?'실제로 측정한 소수시력을 적으세요. 미측정은 보류로 기록합니다.':s.type==='compare'?'검사자가 실제 제시한 두 조건과 환자 응답을 기록합니다. 양안균형의 경우 A/B에 우안/좌안 조건을 기록합니다.':s.type==='color'?'검사자가 사용한 도수와 환자의 적녹 반응을 기록합니다.':s.type==='phoria'?'실제 사위 측정값(Δ). 외사위 +, 내사위 − 기준으로 기록합니다.':s.type==='add'?'검사자가 확인한 근용 가입도를 기록합니다.':'실제 검사·장비값을 기록합니다. 미측정값을 0으로 입력하지 마세요.');
  if(['rx','compare','color'].includes(s.type))rxFields(root,'trialA',s.type==='compare'?'조건 A':'실제 사용·관찰 도수');
  if(s.type==='compare')rxFields(root,'trialB','조건 B');
  if(['acuity','phoria','add'].includes(s.type)){const l=make('label',{acuity:'소수시력',phoria:'사위 (Δ)',add:'가입도 (D)'}[s.type]),i=make('input');i.id='trialValue';i.inputMode='decimal';i.autocomplete='off';i.placeholder='미입력';l.append(i);root.append(l);const d=make('label','실제 검사거리 (cm)'),di=make('input');di.id='distanceCm';di.inputMode='decimal';di.autocomplete='off';di.placeholder='미입력';d.append(di);root.append(d)}
  const replies={compare:['first','second','same','unsure'],color:['red','green','balanced','unsure']}[s.type]||['observed','unsure'];
  options('response',[['','선택'],...replies.map(k=>[k,replyLabel[k]])]);
  el('decision').value='continue';el('reason').value='';el('response').disabled=false;show('deferInputs',false);show('fileImport',s.id.startsWith('objective-'));say('stepMsg','');say('csvMsg','');
  renderTrials()
 }
 el('decision').onchange=()=>{const d=el('decision').value==='deferred';show('deferInputs',d);el('response').disabled=d;for(const input of el('stepInputs').querySelectorAll('input'))input.disabled=d};
 function renderTrials(){
  const list=el('trials');list.replaceChildren();
  for(const o of session.events.filter(v=>v.step===current)){const n=make('div',summaryEvent(o));n.className='trial';list.append(n)}
  if(!list.childNodes.length)list.append(make('p','아직 기록이 없습니다.'))
 }
 function elapsed(){return Math.max(session.events.at(-1)?.elapsedMs||0,Math.floor(performance.now()-t0))}
 function append(events){if(session.events.length+events.length>180)throw Error('최대 기록 수에 도달했습니다. 먼저 현재 검사를 저장하세요.');session.events.push(...events)}
 el('record').onclick=()=>{
  if(!session||locked||submitted)return;try{
   const s=step(),state=el('decision').value,deferred=state==='deferred';
   const o=E.observation({step:s.id,elapsedMs:elapsed(),state,response:deferred?null:el('response').value,a:!deferred&&el('trialAS')?readRx('trialA'):null,b:!deferred&&el('trialBS')?readRx('trialB'):null,value:!deferred&&el('trialValue')?value('trialValue'):null,reason:deferred?el('reason').value:null,method:'manual',distanceCm:!deferred&&el('distanceCm')?value('distanceCm'):null},s);
   append([o]);renderAll();renderTrials();say('stepMsg','시도 기록됨. '+(state==='confirmed'?'다음 확인 항목을 열 수 있습니다.':state==='deferred'?'보류 사유를 보존했습니다.':'필요하면 추가 시도를 기록하세요.'));
  }catch(e){say('stepMsg',e.message)}
 };
 el('next').onclick=()=>{if(!session||locked)return;const n=E.report(session).next;if(n)choose(n);else say('stepMsg','계획 단계 확인 완료. 최종 처방 검토로 이동하세요.')};
 el('objectiveCsv').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f||locked||!session)return;
  const active=session,selected=current;
  try{
   if(f.size>2048)throw Error('양쪽 눈 수치만 포함한 CSV를 사용하세요.');
   const r=V.csv(await f.text());if(active!==session||locked||selected!==current||submitted)return;
   const events=['R','L'].map(side=>E.observation({step:'objective-'+side,elapsedMs:elapsed(),state:'continue',response:'observed',a:r[side],b:null,value:null,reason:null,method:'csv',distanceCm:null},E.steps(session.config).find(s=>s.id==='objective-'+side)));
   append(events);renderAll();renderTrials();fillRx('trialA',r[step().eye]);el('response').value='observed';say('csvMsg','양쪽 원본 수치가 기록되었습니다. 직접 대조 확인하거나 원본 확인 버튼을 이용하세요.');
  }catch(err){say('csvMsg',err.message)}
 };
 function renderAll(){
  const r=E.report(session),list=el('steps');list.replaceChildren();
  say('progress',r.resolved+' / '+r.total+' 단계 확인');say('attemptCount',session.events.length+'개 시도 기록');el('meter').max=r.total;el('meter').value=r.resolved;
  for(const i of r.items){const b=make('button');b.type='button';b.setAttribute('aria-current',String(i.id===current));b.append(make('span',i.label+' · '+E.sides[i.eye]),make('small',stateLabel[i.status]));b.onclick=()=>choose(i.id);b.disabled=locked;list.append(b)}
  const checks=el('checks');checks.replaceChildren();
  const flags=r.flags.filter(f=>f.reason!=='아직 기록되지 않았습니다.');
  if(r.next&&!flags.some(f=>f.step===r.next)){const i=r.items.find(j=>j.id===r.next);flags.unshift({step:i.id,label:i.label+' · '+E.sides[i.eye],reason:'다음 미기록 단계'})}
  if(!flags.length)checks.append(make('p',r.ready?'계획 단계가 확인되었습니다. 검사자가 최종 결과를 검토하세요.':'확인 항목을 기록하세요.'));
  for(const f of flags){const row=make('div');row.className='check-item';const title=make(f.step?'button':'strong',f.label);if(f.step){title.onclick=()=>choose(f.step);title.disabled=locked}row.append(title,make('span',f.reason));checks.append(row)}
  const prior=person?.previousFinal?.pair||person?.visits?.find(v=>v.record.final)?.record.final;
  const comparisons=[['이전 확정 처방',prior],['이번 타각검사',E.pair(session,'objective')],['이번 자각검사',E.pair(session,'subjective')]];
  el('comparison').replaceChildren(make('h3','도수 원본 비교'));
  for(const [label,p] of comparisons){const n=make('div',label+' · R '+rxText(p?.R)+' · L '+rxText(p?.L));n.className='trial';el('comparison').append(n)}
  const can=r.ready&&!el('pauseFinal').checked;show('finalFields',can);el('pauseFinal').disabled=!r.ready||locked;
  // No automatic dose copying and no hidden final prescription when incomplete.
 }
 // A CSV observation remains attributed to CSV when explicitly confirmed unchanged.
 const confirmCSV=make('button','가져온 원본을 대조 확인');confirmCSV.className='btn small ghost';confirmCSV.type='button';confirmCSV.id='confirmCsv';el('fileImport').append(confirmCSV);
 confirmCSV.onclick=()=>{
  if(locked||submitted||!session)return;try{const s=step(),o=E.latest(session,s.id);if(o?.method!=='csv'||o.state!=='continue')throw Error('이 단계의 최신 시도가 가져온 CSV 값이어야 합니다.');
  append([E.observation({...o,elapsedMs:elapsed(),state:'confirmed'},s)]);renderAll();renderTrials();say('csvMsg','검사자가 대조 확인한 CSV 수치가 기록되었습니다.')}catch(e){say('csvMsg',e.message)}
 };
 for(const e of ['R','L'])rxFields(el('finalRx'),'final'+e,E.sides[e]);
 el('pauseFinal').onchange=renderAll;
 function freeze(b){
  locked=b;
  for(const n of el('session').querySelectorAll('input,select,button'))if(!['save','edit','approved'].includes(n.id))n.disabled=b;
  el('hold').disabled=b;el('reset').disabled=saving;
  if(!b){el('decision').onchange();renderAll()}
 }
 el('review').onclick=()=>{
  if(locked||submitted||!session)return;try{
   const protocol=E.normalize(session),r=E.report(protocol),objective=E.pair(protocol,'objective'),subjective=E.pair(protocol,'subjective');
   const final=r.ready&&!el('pauseFinal').checked?{R:readRx('finalR'),L:readRx('finalL')}:null;
   const rec=V.normalize({depth:null,objective,source:objective?E.source(protocol):null,subjective,final,ADD:final?value('finalAdd'):null,protocol});
   draft=person&&!demo?{requestId:crypto.randomUUID(),consentId:person.consentId,reviewed:true,record:rec}:null;
   say('summary',(person?name(person):'가상 기록 · 서버 저장 없음')+'\n'+r.resolved+'/'+r.total+' 단계 확인, '+protocol.events.length+'개 시도\n'+(final?'확정 도수: R '+rxText(final.R)+' / L '+rxText(final.L)+' · ADD '+rec.ADD:'검사 과정만 저장 · 기존 처방 유지')+'\n\n'+protocol.events.map(o=>o.step+' · '+summaryEvent(o)).join('\n'));
   show('reviewBox',true);show('approval',!!draft);show('save',!!draft);el('approved').checked=false;el('save').disabled=true;freeze(true);say('reviewMsg',draft?'저장할 원본과 대상 손님을 확인하세요.':'가상 미리보기입니다. 서버로 전송되지 않습니다.');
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
 window.addEventListener('pagehide',()=>{version++;draft=person=session=null;for(const n of document.querySelectorAll('input,select'))n.value='';for(const id of ['prior','summary','comparison','trials','state'])el(id).replaceChildren()});
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 start()
})();
