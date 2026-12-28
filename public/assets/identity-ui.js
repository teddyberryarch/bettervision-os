'use strict';
(()=>{
 const $=x=>document.getElementById(x),el=(tag,t)=>{const n=document.createElement(tag);if(t!==undefined)n.textContent=t;return n},page=document.body.dataset.page;
 let busy=false,last=null,intakeRequest=null,selfRequest=null,selfChartContext=null,selfRun=null;
 const show=(id,on)=>$(id).hidden=!on, date=t=>new Date(t).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
 async function req(p,b){const r=await fetch('/api/identity'+p,b?{method:'POST',headers:{'Content-Type':'application/json','X-BV-Identity':'1'},body:JSON.stringify(b)}:{}),j=await r.json();if(!r.ok||!j.ok)throw Object.assign(Error(j.error||'요청 실패'),{status:r.status});return j}
 function row(a,b){const n=el('div');n.className='master-item';const d=el('div');d.append(el('strong',a),el('p',b));n.append(d);return n}
 function action(label,fn){const b=el('button',label);b.className='btn small ghost';b.type='button';b.onclick=fn;return b}
 function invite(r){$('invite').textContent='계정 ID: '+r.username+'\n일회용 코드: '+r.code+'\n유효시간 '+r.expiresMinutes+'분';show('invite',true)}
 async function staff(){
  const r=await req('/staff');$('state').textContent='본사 관리자 · 개별 계정 관리';show('inviteCard',true);
  $('accounts').replaceChildren(...r.accounts.map(a=>{const n=row(a.username+' · '+(a.store||'본사'),a.permission+' / '+(!a.enabled?'비활성':a.activated?'활성':'초대 대기'));
   const controls=el('div');for(const [act,label] of [['disable','비활성화'],['reissue','초대 재발급']])controls.append(action(label,async()=>{if(busy||!confirm(a.username+' 계정 '+label+'하시겠습니까? 기존 세션이 종료됩니다.'))return;busy=true;try{const r=await req('/staff/action',{username:a.username,action:act});if(r.code)invite(r);else show('invite',false);await staff();$('feedback').textContent='처리 완료'}catch(e){$('feedback').textContent=e.message}finally{busy=false}}));n.append(controls);return n}));
  $('audit').replaceChildren(...r.audit.map(a=>row(a.actor+' · '+a.action,a.target+' · '+(a.store||'본사')+' · '+date(a.created_at))));
  if(!r.accounts.length)$('accounts').append(el('p','개별 직원 계정이 없습니다.'));
 }
 async function enroll(){
  const r=await fetch('/api/optical-visits').then(r=>r.json());if(!r.ok)throw Error(r.error||'매장 로그인 필요');
  $('customer').replaceChildren(new Option('고객 선택',''),...r.customers.map(c=>new Option(c.name+(c.tail?' · '+c.tail:''),c.id)));
  const hint=new URLSearchParams(location.search).get('customer');if(hint)$('customer').value=hint;
  $('state').textContent=r.store+' · 대면 고객 확인';show('inviteCard',true);await inbox()
 }
 async function inbox(){const r=await req('/feedback');$('inbox').replaceChildren(...r.items.map(x=>{const n=row(x.name+' · '+x.issue,'안경 #'+x.pair_id+' · '+date(x.created_at)+(x.seen_at?' · 확인함':' · 미확인'));if(!x.seen_at)n.append(action('읽음 표시',async()=>{try{await req('/feedback/seen',{id:x.id});await inbox()}catch(e){$('feedback').textContent=e.message}}));return n}));if(!r.items.length)$('inbox').append(el('p','수신한 착용 응답이 없습니다.'))}
 function intakeChoices(id,choices){const n=$(id);n.replaceChildren();for(const [k,v] of Object.entries(choices)){const l=el('label');l.className='master-check';const b=el('input');b.type='checkbox';b.value=k;l.append(b,document.createTextNode(' '+v));n.append(l)}}
 function intakeMark(id,values){for(const x of $(id).querySelectorAll('input'))x.checked=values.includes(x.value)}
 function intakeSelected(id){return [...$(id).querySelectorAll('input:checked')].map(x=>x.value)}
 function initIntake(){const P=BVPrevisit;$('previsitUse').replaceChildren(new Option('선택',''),...Object.entries(P.uses).map(([k,v])=>new Option(v,k)));intakeChoices('previsitSymptoms',P.symptoms);intakeChoices('previsitRisks',P.risks);
  $('previsitSymptoms').onchange=e=>{const x=e.target;if(!x.checked)return;for(const o of $('previsitSymptoms').querySelectorAll('input'))if(o!==x&&(['none','unsure'].includes(x.value)||['none','unsure'].includes(o.value)))o.checked=false};
 }
 function showIntake(pre){const f=pre?.form;$('previsitAge').value=f?.age??'';$('previsitUse').value=f?.use??'';$('previsitGlasses').value=f?(f.glasses?'yes':'no'):'';
  intakeMark('previsitSymptoms',f?.symptoms||[]);intakeMark('previsitRisks',f?.risk||[]);$('previsitRiskStatus').value=pre?.fresh&&!pre.consumed?f.riskStatus:'';
  $('previsitStatus').textContent=pre?('최근 문진 · '+date(pre.created_at)+(pre.consumed?' · 매장 검사에 연결됨':pre.fresh?' · 매장에서 불러올 수 있습니다.':' · 현재 상태를 확인 후 새로 보내 주세요.')):'문진을 미리 작성하면 매장에서 같은 질문을 반복하지 않습니다.';
  $('previsitDetails').open=!pre; 
 }
 function showEvidence(rows){$('selfEvidenceHistory').replaceChildren(...(rows||[]).map(x=>row(BVSelfEvidence.describe(x.evidence),date(x.created_at)+' · 자가 참고 원본 #'+x.id)))}
 function closeSelfChart(){selfChartContext=null;if($('selfChartDialog').open)$('selfChartDialog').close();$('selfChartFrame').removeAttribute('src')}
 function clearEvidence(){closeSelfChart();selfRun=selfRequest=null;$('selfFaceForm').reset();show('selfChartPending',false);$('selfEvidenceMsg').textContent='';$('selfEvidenceHistory').replaceChildren()}
 async function sendEvidence(evidence){const e=BVSelfEvidence.normalize(evidence),sig=JSON.stringify(e);if(selfRequest?.sig!==sig)selfRequest={sig,id:crypto.randomUUID()};await req('/customer/self-evidence',{requestId:selfRequest.id,evidence:e});selfRequest=null;await self();$('selfEvidenceMsg').textContent='매장에 참고 원본을 보냈습니다.'}
 async function self(){
  try{const r=await req('/customer/me');$('state').textContent=r.customer.name+'님 · '+r.customer.store;show('loginCard',false);show('selfCard',true);showIntake(r.previsit);showEvidence(r.selfEvidence);
   $('pairs').replaceChildren(...r.pairs.map(p=>row(p.frame,date(p.created_at)+' · '+p.lens)));
   $('pair').replaceChildren(new Option('안경 선택',''),...r.pairs.map(p=>new Option(p.frame+' · '+date(p.created_at),p.id)));$('history').replaceChildren(...r.feedback.map(f=>row(f.issue,date(f.created_at)+(f.seen_at?' · 매장 확인':' · 매장 확인 대기'))));
   if(!r.pairs.length)$('pairs').append(el('p','인도된 안경 기록이 없습니다.'));
  }catch(e){clearEvidence();$('previsitForm').reset();$('previsitStatus').textContent='';$('previsitMessage').textContent='';intakeRequest=null;show('selfCard',false);show('loginCard',true);$('state').textContent=e.status===401?'매장에서 발급받은 계정으로 로그인하세요.':e.message}
 }
 function form(id,fn){$(id).onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;try{await fn()}catch(e){(id==='previsitForm'?$('previsitMessage'):id==='selfFaceForm'?$('selfEvidenceMsg'):($('feedback')||$('state'))).textContent=e.message}finally{busy=false}}}
 if(page==='staff'){
  $('permission').onchange=()=>$('store').disabled=$('permission').value==='admin';
  form('staffForm',async()=>{const permission=$('permission').value,r=await req('/staff/invite',{username:$('username').value.trim(),permission,role:permission==='admin'?'hq':'store',store:permission==='admin'?null:$('store').value});invite(r);await staff();$('feedback').textContent='초대 발급 완료'});staff().catch(e=>$('state').textContent=e.message)
 }else if(page==='enroll'){
  form('customerForm',async()=>{if(!confirm('본인 확인 및 동의를 확인했습니까? 재발급 시 기존 계정 로그인 정보가 폐기됩니다.'))return;invite(await req('/invite-customer',{customerId:+$('customer').value}));$('feedback').textContent='초대 발급 완료'});enroll().catch(e=>$('state').textContent=e.message)
 }else if(page==='activate'){
  form('activateForm',async()=>{const r=await req('/activate',{username:$('username').value.trim(),code:$('code').value.trim(),password:$('pass').value});$('activateForm').reset();$('feedback').textContent='활성화 완료. '+(r.kind==='staff'?'직원':'고객')+' 로그인으로 이동하세요.'})
 }else{
  initIntake();
  form('selfFaceForm',async()=>{const val=id=>$(id).value===''?null:Number($(id).value);await sendEvidence({format:BVSelfEvidence.format,kind:'face',method:$('selfMethod').value,pdMm:val('selfPD'),faceWidthMm:val('selfFaceWidth')});$('selfFaceForm').reset()});
  $('selfChartOpen').onclick=()=>{if(busy||$('selfCard').hidden)return;const step=$('selfChartStep').value;if(!BVSelfEvidence.steps.includes(step))return;selfRun=null;show('selfChartPending',false);const token=crypto.randomUUID();selfChartContext={token,step};$('selfChartFrame').src='customer-chart.html?step='+step+'&token='+token;$('selfChartDialog').showModal()};
  $('selfChartClose').onclick=closeSelfChart;$('selfChartDialog').addEventListener('cancel',e=>{e.preventDefault();closeSelfChart()});
  addEventListener('message',e=>{const c=selfChartContext;if(!c||!$('selfChartDialog').open||e.origin!==location.origin||e.source!==$('selfChartFrame').contentWindow||e.data?.type!=='BV_CHART_RUN'||e.data.token!==c.token||$('selfCard').hidden)return;
   try{const x=BVSelfEvidence.normalize({format:BVSelfEvidence.format,kind:'chart',run:e.data.run});if(x.run.step!==c.step)throw Error('다른 시표 항목입니다.');selfRun=x;closeSelfChart();$('selfChartSummary').textContent=BVSelfEvidence.describe(x);show('selfChartPending',true)}catch(err){closeSelfChart();$('selfEvidenceMsg').textContent=err.message}
  });
  $('selfChartSend').onclick=async()=>{if(busy||!selfRun||$('selfCard').hidden)return;busy=true;try{await sendEvidence(selfRun);selfRun=null;show('selfChartPending',false)}catch(e){$('selfEvidenceMsg').textContent=e.message}finally{busy=false}};

  form('previsitForm',async()=>{
   const f=BVPrevisit.normalize({format:BVPrevisit.format,age:$('previsitAge').value===''?null:Number($('previsitAge').value),use:$('previsitUse').value,glasses:$('previsitGlasses').value==='yes',symptoms:intakeSelected('previsitSymptoms'),risk:intakeSelected('previsitRisks'),riskStatus:$('previsitRiskStatus').value});
   const sig=JSON.stringify(f);if(intakeRequest?.sig!==sig)intakeRequest={sig,id:crypto.randomUUID()};
   try{await req('/customer/previsit',{requestId:intakeRequest.id,form:f});intakeRequest=null;await self();$('previsitStatus').textContent='문진 전송 완료 · 매장 검안에서 그대로 불러옵니다.';}catch(e){$('previsitMessage').textContent=e.message}
  });
  form('loginForm',async()=>{try{await req('/customer/login',{username:$('username').value.trim(),password:$('pass').value});$('pass').value='';await self()}catch(e){$('state').textContent=e.message}});
  form('responseForm',async()=>{const v={pair:+$('pair').value,issue:$('issue').value},sig=JSON.stringify(v);if(last?.sig!==sig)last={sig,id:crypto.randomUUID()};await req('/customer/feedback',{...v,requestId:last.id});last=null;await self();$('feedback').textContent='매장에 전달했습니다.'});
  $('logout').onclick=async()=>{if(busy)return;busy=true;try{await req('/customer/logout',{});$('loginForm').reset();await self()}catch(e){$('state').textContent=e.message}finally{busy=false}};self()
 }
})();
