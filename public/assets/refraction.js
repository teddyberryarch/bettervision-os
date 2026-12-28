'use strict';
(()=>{
 const el=id=>document.getElementById(id);
 const on=(id,fn)=>el(id).onclick=fn;
 const say=(id,s)=>el(id).textContent=s;
 const show=(id,yes)=>el(id).hidden=!yes;
 const base='/api/optical-visits', groups=['objective','subjective','final'];
 const fields=['S','C','A'],eyes=['R','L'];
 const labels=['타각','자각','최종'],place=['SPH','CYL','AXIS'];
 const url=new URL(location.href),target=url.searchParams.get('customer');
 let person=null,depth=null,source='manual',draft=null,requestId=null,version=0,writing=false,demo=false,dirty=false,submitted=false,opened=false;
 function make(tag,text){const n=document.createElement(tag);n.textContent=text;return n}
 for(const [i,g] of groups.entries()){
  const root=el(g);root.className='sides';
  for(const label of ['눈',...place])root.append(make('span',label));
  for(const eye of eyes){
   const title=eye==='R'?'우 R':'좌 L';root.append(make('span',title));
   for(const [j,k] of fields.entries()){
    const input=document.createElement('input');input.id=g+eye+k;
    input.setAttribute('aria-label',labels[i]+' '+title+' '+place[j]);input.placeholder='—';input.autocomplete='off';input.maxLength=9;
    input.type='text';if(j===2)input.inputMode='numeric';
    root.append(input);
   }
  }
 }
 function invalidate(){
  draft=null;requestId=null;el('verified').checked=false;el('saveV').disabled=true;
  show('preview',false);say('message','');
 }
 function changed(){invalidate();dirty=true;show('example',false)}
 function setPair(g,v){
  for(const eye of eyes)for(const k of fields)el(g+eye+k).value=v?.[eye]?.[k]??'';
 }
 function readPair(g){
  const v={R:{},L:{}};let any=false;
  for(const eye of eyes)for(const k of fields){
   const x=el(g+eye+k).value.trim().replace(/−/g,'-');
   if(x)any=true;v[eye][k]=x
  }
  return any?BVVisit.pair(v):null
 }
 function depthText(d){
  return 'TrueDepth · 시험값 '+d.samples+'프레임\n동공 간격 '+d.gapMM.toFixed(1)+' mm · 변동폭 '+d.rangeMM.toFixed(1)+' mm · 센서 거리 '+d.distanceMM.toFixed(0)+' mm\n모델 단면 (눈 아래 8 / 14 mm)\n폭 '+d.width8MM.toFixed(1)+' / '+d.width14MM.toFixed(1)+' mm · 중앙 돌출 '+d.relief8MM.toFixed(1)+' / '+d.relief14MM.toFixed(1)+' mm'+BVVisit.describe(d)
 }
 function display(v){
  const lines=v.depth?[depthText(v.depth)]:[];
  for(const [i,k] of groups.entries())if(v[k]){
   lines.push(labels[i]+(i===0?({csv:' · 파일',instrument:' · 장비 수신',mixed:' · 혼합 입력',manual:' · 수기'}[v.source]||' · 출처 미확인'):'')+'   SPH / CYL / AXIS');
   for(const e of eyes){const x=v[k][e];lines.push(e+'   '+x.S.toFixed(2)+' / '+x.C.toFixed(2)+' / '+(x.A===null?'—':x.A+'°'))}
  }
  if(v.final)lines.push('ADD '+v.ADD.toFixed(2)+' D · 최종 도수 갱신');
  else lines.push('검사 기록만 저장 · 기존 도수 유지');
  return lines.join('\n')
 }
 function setDepth(d){depth=d;say('depthV',d?depthText(d):'');show('removeV',!!d);el('rawV').value='';el('pasteV').open=false;say('depthNote','');changed()}
 function receive(raw){
  if(writing||submitted||demo||depth||el('review').disabled){say('depthNote','기존 측정값을 비우거나 새 기록에서 다시 시도하세요.');return false}
  try{if(typeof raw!=='string'||raw.length>4096)throw Error();setDepth(BVVisit.depth(JSON.parse(raw)));return true}
  catch{say('depthNote','BVDepth에서 한 번에 측정한 수치만 읽을 수 있습니다.');return false}
 }
 window.receiveBVFit=raw=>{
  if(opened)return false;
  show('visitBar',false);show('template',false);
  opened=receive(raw);return opened
 };
 on('clipV',async()=>{
  const n=version;try{const t=await navigator.clipboard.readText();if(n===version)receive(t)}
  catch{el('pasteV').open=true;say('depthNote','아래 칸에 수치를 직접 붙여넣으세요.')}
 });
 on('importV',()=>receive(el('rawV').value));on('removeV',()=>setDepth(null));
 function manual(){source='manual';say('sourceV','수기 입력')}
 el('entry').oninput=e=>{
  if(e.target.type==='file')return;
  if(e.target.id==='rawV')say('depthNote','확인 버튼을 누르면 입력한 수치를 검사합니다.');
  if(el('objective').contains(e.target))manual();
  if(el('subjective').contains(e.target))say('copyNote','자각값이 바뀌면 최종 도수를 다시 확인하세요.');
  changed()
 };
 on('template',()=>{
  const a=document.createElement('a');a.href='data:text/csv;charset=utf-8,'+encodeURIComponent('EYE,SPH,CYL,AXIS\r\nR,,,\r\nL,,,\r\n');a.download='BV-refraction.csv';a.click();
 });
 on('openV',()=>el('csvV').click());
 el('csvV').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  const n=version;
  el('review').disabled=true;
  try{
   if(f.size>2048)throw Error('양쪽 눈 수치만 있는 CSV를 사용하세요.');
   const v=BVVisit.csv(await f.text());if(n!==version||writing||submitted)return;
   setPair('objective',v);changed();source='csv';say('sourceV','검사 파일에서 오른눈과 왼눈을 읽었습니다. 양쪽 눈의 부호와 축을 확인하세요.')
  }catch(err){if(n===version){changed();say('sourceV','불러오지 못했습니다. 기존 값은 유지했습니다. '+err.message)}}finally{if(!submitted&&!writing)el('review').disabled=false}
 };
 on('useSubj',()=>{
  try{const v=readPair('subjective');if(!v)throw Error('자각검사값을 먼저 입력하세요.');
   if(Array.from(el('final').querySelectorAll('input')).some(x=>x.value))throw Error('이미 입력한 최종 도수를 덮어쓰지 않았습니다.');
   setPair('final',v);changed();say('copyNote','초안입니다. 양쪽 도수와 가입도를 확인하세요.')
  }catch(e){say('copyNote',e.message)}
 });
 async function request(path,opts){
  const response=await fetch(base+path,{cache:'no-store',...opts});
  const r=await response.json();if(!r.ok)throw Object.assign(Error(r.error||'불러오지 못했습니다.'),{code:response.status});return r
 }
 function historyV(r){
  const box=el('listV');box.replaceChildren();
  for(const row of r.visits){
   const d=make('details','');const summary=new Date(row.created_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+(row.exam_id?' · 최종 도수':' · 검사만');
   const p=make('div',display(row.record));p.className='values';d.append(make('summary',summary),p);
   if(row.exam_id&&parent===window&&!opened){
    const a=make('a','안경별 이력 연결');a.className='btn small ghost';a.href='eyewear.html?customer='+r.customer.id+'&visit='+row.id;d.append(a)
   }
   box.append(d)
  }
  show('prior',r.visits.length>0)
 }
 function nameOf(r){return r.customer.name+' · '+r.customer.store+' · #'+r.customer.id}
 async function select(){
  const id=el('client').value,n=++version;
  person=null;invalidate();lock(false);show('prior',false);el('listV').replaceChildren();
  if(!id){say('stateV','손님을 선택하세요.');return}
  el('client').disabled=true;say('stateV','매장과 동의 기록을 확인합니다.');
  try{
   const r=await request('/'+id);if(n!==version)return;
   person=r;say('stateV',nameOf(r)+' · 기록 동의 확인');el('profile').href='profile.html?id='+r.customer.id;el('eyewear').href='eyewear.html?customer='+r.customer.id;historyV(r);
   if(parent!==window)parent.postMessage({type:'BV_VISIT_READY',customer:r.customer.id},location.origin)
  }catch(e){if(n===version){say('stateV',e.message);el('client').disabled=false}}
 }
 el('client').onchange=select;
 async function start(){
  const n=version;
  try{
   const r=await request('');if(n!==version)return;
   for(const c of r.customers)el('client').append(new Option(c.name+' · '+c.tail+' (#'+c.id+')',c.id));
   show('chooser',true);say('stateV',r.store+' · 손님을 선택하세요.');
   if(target){el('client').value=target;if(el('client').value)await select();else say('stateV','선택한 손님이 이 매장에 없습니다.')}
  }catch(e){
   if(n!==version)return;
   say('stateV',(e.message||'연결을 확인하세요.')+' 실제 고객 정보는 입력하지 마세요. 화면에서만 비교할 수 있습니다.');
   show('login',e.code===401);show('example',!depth&&!opened&&parent===window)
  }
 }
 if(parent!==window)show('visitBar',false);
 let accepted=false;
 window.addEventListener('message',e=>{
  if(parent===window||e.origin!==location.origin||e.source!==parent||accepted||!person||e.data?.type!=='BV_EXAM_INPUT'||person.customer.id!==e.data.customer||dirty||submitted)return;
  const v=e.data;
  try{
   const a=v.objective?BVVisit.pair(v.objective):null,b=v.subjective?BVVisit.pair(v.subjective):null;
   setPair('objective',a);setPair('subjective',b);accepted=true;changed();
   if(v.add!==''&&Number.isFinite(Number(v.add))&&Number(v.add)>=0&&Number(v.add)<=4)el('addV').value=v.add;
   say('copyNote','검안 화면의 수치입니다. 확인 후 최종 도수를 따로 입력하세요.')
  }catch{say('copyNote','검안 화면에서 누락된 값과 축을 확인하세요.')}
 });
 on('example',()=>{
  if(person||writing||submitted||dirty)return;
  demo=true;show('example',false);
  setDepth(BVVisit.depth({format:'BV-FIT-2',landmarks:{nose:19,temples:142,leftEar:81,rightEar:83},samples:12,gapMM:62,distanceMM:410,rangeMM:0.8,width8MM:140,width14MM:138,relief8MM:6,relief14MM:7}));
  setPair('objective',BVVisit.csv('EYE,SPH,CYL,AXIS\nR,-1,-0.5,170\nL,-1,0,'));source='csv';
  setPair('subjective',{R:{S:-1,C:-0.25,A:170},L:{S:-1,C:0,A:null}});
  say('sourceV','예시 CSV · 가상 손님');say('stateV','가상 예시입니다. CRM에 저장되지 않습니다.');el('review').click()
 });
 function lock(b){
  for(const n of el('entry').querySelectorAll('button,input,textarea'))n.disabled=b;
  el('review').disabled=b;
 }
 on('review',()=>{
  try{
   invalidate();
   if(el('rawV').value.trim())throw Error('붙여 넣은 수치를 먼저 확인하거나 비우세요.');
   const objective=readPair('objective'),subjective=readPair('subjective'),final=readPair('final');
   if(!final&&el('addV').value)throw Error('최종 도수를 입력하거나 가입도를 비우세요.');
   const data=BVVisit.normalize({objective,source:objective?source:null,depth,subjective,final,ADD:final?el('addV').value:null});
   const allowed=person&&!demo;
   say('summaryV',(allowed?nameOf(person):'저장되지 않는 미리보기')+'\n\n'+display(data));
   say('message',allowed?'수치와 손님을 대조해 주세요.':'미리보기입니다. 서버에 전송하지 않습니다.');
   if(allowed){requestId=crypto.randomUUID();draft={requestId,record:data,consentId:person.consentId,reviewed:true}}
   show('preview',true);show('approve',!!allowed);show('saveV',!!allowed);lock(!!allowed);
   el('preview').scrollIntoView({block:'nearest'})
  }catch(e){say('message',e.message)}
 });
 on('editV',()=>{invalidate();lock(false)});
 el('verified').onchange=()=>{el('saveV').disabled=!el('verified').checked};
 on('saveV',async()=>{
  if(!person||!draft||demo||writing||submitted||!el('verified').checked)return;show('clearV',false);
  const id=person.customer.id;writing=true;
  for(const k of ['saveV','resetV','verified','editV'])el(k).disabled=true;
  say('message','저장 중입니다.');
  try{
   const r=await request('/'+id,{method:'POST',headers:{'Content-Type':'application/json','X-BV-Visit':'1'},body:JSON.stringify(draft)});
   submitted=true;historyV(r);el('prior').open=true;say('message','저장 완료 · 기록 #'+r.receipt.id+(r.receipt.exam_id?' · 최종 도수 반영':' · 기존 도수 유지'));
   show('preview',false);draft=null;
   if(parent!==window)parent.postMessage({type:'BV_VISIT_SAVED',customer:id},location.origin)
  }catch(e){say('message',e.message+' 동일한 요청으로 다시 시도할 수 있습니다.');for(const k of ['saveV','verified','editV'])el(k).disabled=false}
  finally{writing=false;el('resetV').disabled=false}
 });
 on('resetV',()=>show('clearV',true));on('cancelReset',()=>show('clearV',false));
 on('doReset',()=>{if(!writing)location.replace('refraction.html')});
 window.addEventListener('pagehide',()=>{version++;person=draft=depth=null;document.querySelectorAll('input,textarea').forEach(x=>x.value='');for(const i of ['summaryV','depthV','listV','client','stateV'])el(i).replaceChildren()});
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 start()
})();
