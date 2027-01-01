'use strict';
(()=>{
 const C=BVChart,$=id=>document.getElementById(id),show=(id,v)=>$(id).hidden=!v,say=(id,v)=>$(id).textContent=v;
 const selfMode=document.body.dataset.selfChart==='true';
 const q=new URLSearchParams(location.search),embedded=parent!==window&&C.validStep(q.get('step'))&&/^[a-f0-9-]{36}$/i.test(q.get('token')||'');
 const demoStation=!selfMode&&q.get('station')==='1'&&q.get('demo')==='1';
 const demoExample=demoStation&&!embedded&&$('demoCalibration');
 if($('chartDemoNotice'))show('chartDemoNotice',demoStation);
 if($('demoCalibration'))show('demoCalibration',!!demoExample);
 const steps=['unaided-R','unaided-L','habitual-R','habitual-L','corrected-R','corrected-L','corrected-B','near-va-B'];
 const names=['나안 우안','나안 좌안','기존 안경 우안','기존 안경 좌안','교정 우안','교정 좌안','교정 양안','근용 교정 양안'];
 $('step').replaceChildren(...steps.map((s,i)=>new Option(names[i],s)));if(embedded){$('step').value=q.get('step');$('step').disabled=true}
 for(let n=C.maxLevel;n>=C.minLevel;n--)$('level').append(new Option((n/10).toFixed(1),String(n)));$('level').value='5';
 const labels={right:'→','down-right':'↘',down:'↓','down-left':'↙',left:'←','up-left':'↖',up:'↑','up-right':'↗',unsure:'모르겠음'};
 let cal=null,signature=null,trials=[],pending=null,start=0,run=null,id=null,active=false,remote=null,remoteToken=null,remoteMeta=null,remoteSession=null,remoteSeq=0,remoteAck=false,displayMeta=null,lastPong=0,armTimer=0,presentTimer=0;
 const sig=()=>JSON.stringify([innerWidth,innerHeight,devicePixelRatio,visualViewport?.width,visualViewport?.height,visualViewport?.scale,screen.width,screen.height,screenX,screenY,!!document.fullscreenElement]);
 let localRefSig=sig();
 let profileData=null,profileDevice=null,profileLoaded=false,profileBusy=false;
 const profilePanel=$('profilePanel'),profileDemo=!!demoExample,P=typeof BVChartProfile!=='undefined'?BVChartProfile:null;
 const profileEnabled=!!profilePanel&&!!P&&!selfMode&&(profileDemo||q.get('demo')!=='1');
 const measuredFields=['widthMm','heightMm','distanceCm','luminance'];
 function clearMeasurements(){for(const key of measuredFields)$(key).value='';if($('demoCalibrationStatus'))show('demoCalibrationStatus',false);if(profileEnabled){profileLoaded=false;$('profileConfirm').checked=false;say('profileStatus','화면 또는 배율이 변경되면 기존 보정값을 다시 실측해야 합니다.');profileControls()}}
 if(demoExample){$('demoCalibration').onclick=()=>{
  if(active||!checkLocalReference())return;
  if(remote&&(!remoteMeta||remote.closed||Date.now()-lastPong>3000)){say('msg','환자 화면 연결을 확인한 다음 다시 눌러주세요.');return}
  if(profileEnabled){profileLoaded=false;$('profileConfirm').checked=false;profileControls()}
  for(const [key,v] of [['widthMm','52.9'],['heightMm','52.9'],['distanceCm','200'],['luminance','']])$(key).value=v;
  say('demoCalibrationStatus','소형 공간 200 cm 가상 보정값을 입력했습니다. 실제 사각형 크기·거리·휘도를 측정한 값이 아닙니다.');
  show('demoCalibrationStatus',true);say('msg','');
 };for(const key of measuredFields)$(key).addEventListener('input',()=>show('demoCalibrationStatus',false))}

 function checkLocalReference(){if(remote||$('setup').hidden)return true;const current=sig();if(current===localRefSig)return true;localRefSig=current;clearMeasurements();say('msg','화면 위치 또는 배율이 바뀌었습니다. 기준 사각형과 검사 거리를 다시 실측하세요.');return false}
 const value=(id,optional=false)=>{const x=$(id).value;if(optional&&x==='')return null;if(x==='')throw Error('실측값과 검사거리를 입력하세요.');return Number(x)};
 function profileDisplay(){
  if(remote){if(!remoteMeta||remote.closed||Date.now()-lastPong>3000)throw Error('환자 화면 연결을 다시 확인하세요.');return P.display({mode:'separate-window',...remoteMeta})}
  if(!checkLocalReference())throw Error('현재 화면의 사각형을 다시 실측하세요.');
  return P.display({mode:'local',width:innerWidth,height:innerHeight,dpr:devicePixelRatio,screenWidth:screen.width,screenHeight:screen.height,x:screenX,y:screenY,viewportWidth:visualViewport?.width??innerWidth,viewportHeight:visualViewport?.height??innerHeight,scale:visualViewport?.scale??1,fullscreen:!!document.fullscreenElement});
 }
 function profileValues(){return C.calibration({widthMm:value('widthMm'),heightMm:value('heightMm'),distanceCm:value('distanceCm'),dpr:profileDisplay().dpr,luminance:value('luminance',true)})}
 function profileControls(){if(!profileEnabled)return;$('profileLoad').disabled=profileBusy||!profileData||!$('profileSelect').value;$('profileSave').disabled=profileBusy||!profileData||!$('profileConfirm').checked}
 function profileList(chosen=''){const select=$('profileSelect');select.replaceChildren(new Option('선택',''),...(profileData?.profiles||[]).map(x=>new Option(x.name+' · '+(x.display.mode==='local'?'이 화면':'환자용 화면')+' · '+x.calibration.distanceCm+' cm',x.name)));select.value=chosen;profileControls()}
 async function profileRequest(body=null){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
  try{const path='/api/identity/pro/chart-profiles'+(body?'':'?deviceId='+encodeURIComponent(profileDevice)),res=await fetch(path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:{Accept:'application/json',...(body?{'Content-Type':'application/json','X-BV-Identity':'1'}:{})},...(body?{body:JSON.stringify(body)}:{})});const data=await res.json();if(!res.ok||data.ok!==true)throw Error(data.error||data.message||'검안 담당 매장 계정을 확인하세요.');return data}finally{clearTimeout(timer)}
 }
 async function initProfiles(){
  if(!profileEnabled)return;show('profilePanel',true);
  if(profileDemo){profileData={store:'가상 매장',account:'가상 검사자',profiles:[]};say('profileContext','가상 시연 · 설정은 이 화면에서만 유지됩니다.');profileList();return}
  try{const key='bv-chart-device-v1';let v=localStorage.getItem(key);if(!v){v=crypto.randomUUID();localStorage.setItem(key,v)}profileDevice=P.device(v);const data=await profileRequest();if(data.deviceId!==profileDevice||!Array.isArray(data.profiles))throw Error('기기 설정 원본을 확인하세요.');
   profileData={...data,profiles:data.profiles.map(x=>({...P.setting({name:x.name,display:x.display,calibration:x.calibration}),updated_at:x.updated_at}))};say('profileContext',data.store+' · 이 브라우저 '+profileDevice.slice(-8));profileList();say('profileStatus','이 매장과 이 검안 PC의 저장 설정만 표시합니다.');
  }catch(e){profileData=null;say('profileContext','저장 설정을 사용할 수 없습니다.');say('profileStatus','검안 담당 매장 계정/브라우저 저장 권한을 확인하세요. 직접 실측은 계속 가능합니다.');profileControls()}
 }
 if(profileEnabled){
  $('profileSelect').onchange=()=>{if($('profileSelect').value)$('profileName').value=$('profileSelect').value;profileControls()};
  $('profileConfirm').onchange=profileControls;
  for(const key of measuredFields)$(key).addEventListener('input',()=>{$('profileConfirm').checked=false;profileControls()});
  $('profileLoad').onclick=()=>{try{const p=profileData?.profiles.find(x=>x.name===$('profileSelect').value);if(!p)throw Error('불러올 설정을 선택하세요.');
   if(!P.matches(p.display,profileDisplay()))throw Error('저장 당시와 화면 또는 배율이 다릅니다. 현재 사각형과 거리를 새로 실측하세요.');
   for(const k of measuredFields)$(k).value=p.calibration[k]??'';$('profileName').value=p.name;profileLoaded=true;$('profileConfirm').checked=false;profileControls();say('profileStatus',(profileDemo?'가상 설정 · ':'저장한 설정 · ')+p.name+' 불러오기 완료. 실제 사각형·거리·휘도를 다시 확인한 뒤 시작하세요.');
  }catch(e){say('profileStatus',e.message)}};
  $('profileSave').onclick=async()=>{if(!profileData||profileBusy||!$('profileConfirm').checked)return;try{
   const p=P.setting({name:$('profileName').value.trim(),display:profileDisplay(),calibration:profileValues()});
   profileBusy=true;profileControls();
   let saved;
   if(profileDemo){if(profileData.profiles.length>=P.maxProfiles&&!profileData.profiles.some(x=>x.name===p.name))throw Error('설정은 최대 20개입니다.');saved=p}
   else{const r=await profileRequest({deviceId:profileDevice,expectedStore:profileData.store,expectedAccount:profileData.account,...p});if(r.store!==profileData.store||r.account!==profileData.account||r.deviceId!==profileDevice||r.profile?.name!==p.name)throw Error('저장 원본을 확인할 수 없습니다.');saved={...P.setting({name:r.profile.name,display:r.profile.display,calibration:r.profile.calibration}),updated_at:r.profile.updated_at}}
   profileData.profiles=[...profileData.profiles.filter(x=>x.name!==saved.name),saved].sort((a,b)=>a.name.localeCompare(b.name));profileList(saved.name);say('profileStatus',(profileDemo?'가상 설정 저장 (현재 화면만)':'설정을 이 매장·검안 PC에 저장했습니다.')+' · '+saved.name);
  }catch(e){say('profileStatus',e.message)}finally{profileBusy=false;profileControls()}};
  initProfiles();
 }
 function results(root){const s=C.summary(trials);$(root).replaceChildren();for(const t of s.levels){const x=document.createElement('div');x.textContent='명목 logMAR '+(t.level/10).toFixed(1)+' · 일치 '+t.correct+'/'+t.n+' · 불일치 '+t.incorrect+' · 불확실 '+t.unsure;$(root).append(x)}if(!s.n)$(root).textContent='아직 응답 없음'}
 function clearTarget(){clearTimeout(presentTimer);if(remote&&remoteSession)post('DISPLAY_BLANK',{session:remoteSession});pending=null;show('target',false);$('cancel').disabled=true;$('level').disabled=false;$('present').disabled=!active||trials.length>=C.maxTrials;for(const b of $('responses').children)b.disabled=true}
 function finish(ended){active=false;clearTimeout(armTimer);clearTarget();if(remote&&!remote.closed)post('DISPLAY_REFERENCE');remoteSession=null;show('run',false);show('done',true);run=null;if(trials.length)run=C.normalize({format:displayMeta?C.format2:C.format,strategy:C.strategy,id,step:$('step').value,type:$('type').value,calibration:cal,trials,ended,...(displayMeta?{display:displayMeta}:{})});say('finalInfo',(demoStation?'가상 시연 · ':'')+trials.length+'개 응답 · '+(ended==='display-changed'?'화면 변경으로 중단':ended==='operator-stop'?'검사자 중단':'수집 완료')+' · 임상 시력 판정 없음');results('finalResults');show('returnRun',embedded&&!!run)}
 function valid(){if(active&&(!remote&&sig()!==signature||remote&&(remote.closed||Date.now()-lastPong>3000))){finish('display-changed');say('msg','화면 정보가 달라져 시표를 숨겼습니다. 새 보정이 필요합니다.');return false}return active}
 function geometry(){if(!active)return;const t=C.target(cal,Number($('level').value)),panel=$('panel'),width=displayMeta?displayMeta.width:panel.clientWidth,height=displayMeta?displayMeta.height:panel.clientHeight;const levels=width>0&&height>0?C.renderableLevels(cal,width,height):[],fits=levels.includes(t.level);if($('rangeInfo'))say('rangeInfo',levels.length?'현재 화면에서 표시 가능한 명목 logMAR: '+(levels[0]/10).toFixed(1)+' ~ '+(levels.at(-1)/10).toFixed(1)+(levels.includes(0)?'':' · 0.0은 현재 화면에서 정확한 크기로 표시할 수 없음')+' · 임상 시력 판정 아님':'이 거리와 화면에서 표시 가능한 명목 크기가 없습니다. 실제 화면·거리 조건을 다시 확인하세요.');say('geometry','명목 크기 '+t.heightMm.toFixed(2)+' mm · '+t.bitmapW+' × '+t.bitmapH+' 화면 픽셀'+(fits?'':' · 화면에서 정확한 크기로 표시할 수 없음'));$('present').disabled=!fits||!!pending||trials.length>=C.maxTrials||!!remote&&!remoteAck;return fits?t:null}
 function refresh(){results('results');const s=C.suggestion(trials,Number($('level').value));say('hint',s.reason+' · 임상 판정 기준 아님');show('applySuggestion',s.kind.startsWith('offer-'));$('applySuggestion').onclick=()=>{if(valid()&&!pending){$('level').value=String(s.level);refresh();geometry()}};$('finish').disabled=$('stop').disabled=!trials.length;geometry()}
 $('calibrate').onclick=()=>{try{if(!checkLocalReference())return;if(profileEnabled&&profileBusy)throw Error('보정 설정 저장을 마친 뒤 시작하세요.');if(profileEnabled&&profileLoaded&&!$('profileConfirm').checked)throw Error('불러온 보정값은 실제 사각형·거리와 기록한 휘도를 다시 확인한 뒤 시작하세요.');if(remote&&(!remoteMeta||remote.closed||Date.now()-lastPong>3000))throw Error('환자 화면 연결을 다시 확인하세요.');cal=C.calibration({widthMm:value('widthMm'),heightMm:value('heightMm'),distanceCm:value('distanceCm'),dpr:remote?remoteMeta?.dpr:devicePixelRatio,luminance:value('luminance',true)});trials=[];id=crypto.randomUUID();active=true;displayMeta=remote?{mode:'separate-window',width:remoteMeta.width,height:remoteMeta.height,screenWidth:remoteMeta.screenWidth,screenHeight:remoteMeta.screenHeight}:null;remoteAck=!remote;remoteSeq=0;remoteSession=remote?id:null;start=performance.now();show('setup',false);show('done',false);show('run',true);show('panel',!remote);signature=sig();if(remote){lastPong=Date.now();post('DISPLAY_ARM',{calibration:cal,meta:remoteMeta,session:remoteSession});armTimer=setTimeout(()=>{if(active&&!remoteAck)finish('display-changed')},3500)};say('calInfo',(demoStation?'가상 시연 · 입력값 ':'')+cal.distanceCm+' cm · '+(demoStation?'사각형 입력 ':'실측 ')+cal.widthMm+' × '+cal.heightMm+' mm · 휘도 '+(cal.luminance===null?'미검증':cal.luminance+' cd/m² (입력값)'));$('responses').replaceChildren();for(const d of [...C.dirs($('type').value),'unsure']){const b=document.createElement('button');b.type='button';b.textContent=labels[d];b.dataset.response=d;b.disabled=true;b.onclick=()=>respond(d);$('responses').append(b)}say('msg','');clearTarget();refresh();if($('keyboardHint')){$('keyboardHint').textContent=$('type').value==='C'?'키보드: P 제시 · 방향키 4방향 · Q/E/Z/C 대각선 · U 모르겠음 · X 취소':'키보드: P 제시 · 방향키 응답 · U 모르겠음 · X 취소';}}catch(e){say('msg',e.message)}};
 function post(type,extra={}){if(remote&&!remote.closed)remote.postMessage({type,token:remoteToken,...extra},location.origin)}
 function clearRemote(){clearTimeout(armTimer);clearTimeout(presentTimer);if(remote&&!remote.closed)remote.close();remote=null;remoteMeta=null;remoteSession=null;remoteAck=false;localRefSig=sig();clearMeasurements();show('reference',true);show('localDisplay',false);$('calibrate').disabled=false;say('patientStatus','이 화면에서 보정·제시합니다.')}
 $('openPatient').onclick=()=>{if(active||selfMode)return;if(remote&&!remote.closed)remote.close();remoteToken=crypto.randomUUID();remoteMeta=null;clearMeasurements();remote=window.open('chart-display.html?token='+remoteToken+(q.get('station')==='1'?'&station=1'+(q.get('demo')==='1'?'&demo=1':''):''),'bvPatient_'+remoteToken,'popup,width=900,height=650');if(!remote){clearRemote();say('patientStatus','팝업이 차단되었습니다. 이 화면에서 다시 실측하고 보정할 수 있습니다.');return}show('reference',false);show('localDisplay',true);$('calibrate').disabled=true;say('patientStatus','환자용 팝업을 원하는 디스플레이로 이동한 후 팝업을 전체화면으로 전환한 다음 사각형을 실측하세요. 연결 대기 중.');};
 $('localDisplay').onclick=clearRemote;
 window.addEventListener('message',e=>{
  const m=e.data;if(!remote||e.source!==remote||e.origin!==location.origin||m?.token!==remoteToken)return;lastPong=Date.now();
  if(m.type==='DISPLAY_READY'&&!active){if(JSON.stringify(remoteMeta)!==JSON.stringify(m.meta))clearMeasurements();remoteMeta=m.meta;$('calibrate').disabled=false;say('patientStatus','환자 화면 연결됨 · '+remoteMeta.width+' × '+remoteMeta.height+(remoteMeta.fullscreen?' · 전체화면':' · 창 모드')+' · 팝업의 사각형을 실측하세요.');return}
  if(m.session!==remoteSession||!active)return;
  if(m.type==='DISPLAY_ARMED'){clearTimeout(armTimer);remoteAck=true;geometry();return}
  if(m.type==='DISPLAY_INVALID'||m.type==='DISPLAY_PONG'&&remoteAck&&(!m.active||JSON.stringify(m.meta)!==JSON.stringify(remoteMeta))){finish('display-changed');say('msg','환자 화면 연결 또는 보정 변경으로 수집을 중단했습니다.');return}
  if(m.type==='DISPLAY_SHOWN'&&pending&&m.seq===remoteSeq){clearTimeout(presentTimer);pending.shown=true;for(const b of $('responses').children)b.disabled=false}
 });
 setInterval(()=>{if(remote&&!remote.closed){post('DISPLAY_PING');if(active)valid()}else if(remote){if(active){finish('display-changed');say('msg','환자 화면이 닫혀 수집을 중단했습니다.')}else clearRemote()}else if(active)valid();else checkLocalReference()},400);
 window.addEventListener('pagehide',()=>{if(remote&&!remote.closed)remote.close()});
 $('present').onclick=()=>{if(!valid()||pending)return;const t=geometry();if(!t)return;const dirs=C.dirs($('type').value),v=new Uint8Array(1);crypto.getRandomValues(v);const d=dirs[v[0]%dirs.length];pending={level:t.level,direction:d,shown:!remote};$('present').disabled=$('level').disabled=true;$('cancel').disabled=false;
 if(remote){remoteSeq++;post('DISPLAY_PRESENT',{session:remoteSession,seq:remoteSeq,level:t.level,direction:d,chartType:$('type').value});presentTimer=setTimeout(()=>{if(active&&pending&&!pending.shown){finish('display-changed');say('msg','환자 화면 표시 확인이 없어 중단했습니다.')}},2500)}else{BVChartRender.draw($('target'),t,d,$('type').value);for(const b of $('responses').children)b.disabled=false};show('applySuggestion',false)};
 function respond(response){if(!valid()||!pending?.shown)return;try{trials.push(C.trial({n:trials.length+1,level:pending.level,direction:pending.direction,response,elapsedMs:Math.floor(performance.now()-start)},cal,$('type').value));clearTarget();refresh()}catch(e){say('msg',e.message)}}
 // Operator-only hotkeys. Never intercept typing, consumer self-tests, key repeat or modifiers.
 const keyResponses={ArrowRight:'right',ArrowDown:'down',ArrowLeft:'left',ArrowUp:'up',q:'up-left',e:'up-right',z:'down-left',c:'down-right',u:'unsure'};
 window.addEventListener('keydown',e=>{
  if(selfMode||!active||e.defaultPrevented||e.repeat||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||e.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])'))return;
  const key=e.key.length===1?e.key.toLowerCase():e.key;
  if(key==='p'&&!$('present').disabled){e.preventDefault();$('present').click();return}
  if(key==='x'&&!$('cancel').disabled){e.preventDefault();$('cancel').click();return}
  const response=keyResponses[key],button=[...$('responses').children].find(b=>b.dataset.response===response);
  if(response&&button&&!button.disabled&&pending?.shown){e.preventDefault();button.click()}
 });
 $('level').onchange=()=>{if(valid()&&!pending)refresh()};$('cancel').onclick=()=>{clearTarget();refresh()};$('finish').onclick=()=>{if(valid()&&trials.length)finish('completed')};$('stop').onclick=()=>{if(valid()&&trials.length)finish('operator-stop')};
 $('returnRun').onclick=()=>{if(embedded&&run){parent.postMessage({type:'BV_CHART_RUN',token:q.get('token'),run},location.origin);$('returnRun').disabled=true}};
 if(location.pathname==='/apps/exam/chart.html'&&!embedded){
   const back=document.createElement('button');back.type='button';back.className='secondary';back.textContent='검안실 홈';back.onclick=()=>{if((active||run)&&!confirm('현재 시표 수집 기록은 저장되지 않습니다. 검안실로 돌아갈까요?'))return;if(remote&&!remote.closed)remote.close();location.assign('/apps/exam/?role=exam'+(q.get('demo')==='1'?'&demo=1&sample=completed':'&resume=1'));};document.querySelector('header').append(back);
 }
 window.addEventListener('pagehide',()=>{if(remote&&!remote.closed)remote.close()});
 $('restart').onclick=()=>location.reload();window.addEventListener('resize',()=>active?valid():checkLocalReference());visualViewport?.addEventListener('resize',()=>active?valid():checkLocalReference());document.addEventListener('fullscreenchange',()=>active?valid():checkLocalReference());
})();

