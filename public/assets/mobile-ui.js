'use strict';
(()=>{
 const M=BVMobile,P=BVPrevisit,S=BVSelfEvidence,$=id=>document.getElementById(id);
 const cfg=window.BV_APP_CONFIG||{},q=new URLSearchParams(location.search),demo=!!cfg.demo||q.get('demo')==='1',combined=demo&&(cfg.switchRoles===true||q.get('lab')==='1');const entryRole=location.pathname.match(/^\/apps\/(customer|store|exam)\/$/)?.[1],requestedRole=entryRole||cfg.role||q.get('role');let station=requestedRole==='exam',role=station?'store':M.role(requestedRole);
 const completedSample=demo&&(combined||!!entryRole)&&q.get('sample')==='completed',ordersSample=demo&&requestedRole==='store'&&q.get('sample')==='orders';
 const webInstall=!cfg.demo&&!window.ReactNativeWebView&&['http:','https:'].includes(location.protocol)&&window.isSecureContext;
 let installPrompt=null;
 const installRole=()=>station?'exam':customer?'customer':'store';
 function mountInstallManifest(){
  if(!webInstall||demo||!entryRole)return;
  const link=document.createElement('link');link.rel='manifest';link.href='/apps/'+installRole()+'.webmanifest';document.head.append(link);
  const touch=document.createElement('link');touch.rel='apple-touch-icon';touch.href='/apps/'+installRole()+'-192.png';document.head.append(touch);
 }
 window.addEventListener('beforeinstallprompt',e=>{if(webInstall&&!demo&&entryRole){e.preventDefault();installPrompt=e}});
 window.addEventListener('appinstalled',()=>{installPrompt=null;status('기기 설치가 완료되었습니다. 앱 아이콘으로 실행하세요.')});
 function installed(){return matchMedia('(display-mode: standalone)').matches||navigator.standalone===true}
 function deviceCard(){
  if(!webInstall)return '';
  const installText=entryRole&&installed()?'독립 앱 창으로 실행 중입니다.':'브라우저 설치 기능을 사용하면 역할별 앱 아이콘으로 바로 실행할 수 있습니다. 온라인 서버 연결이 필요합니다.';
  const control=(demo||!entryRole)?'<a class="btn secondary full" href="/apps/'+installRole()+'/" target="_blank" rel="noopener">설치용 파일럿 화면 열기</a>':installed()?'':button('이 기기에 앱 설치','install-app','secondary full');
  return card('기기 설치',notice(installText)+control+(station?button('검안실 전체화면','station-fullscreen','secondary full'):''));
 }
 const mock=demo?M.demo({seed:role==='store',completed:completedSample,ordersSample}):null,request=M.transport({mock}),paths=M.paths;
 let customer=role==='customer';mountInstallManifest();const tabSet=()=>customer?[['home','홈'],['catalog','제품'],['prepare','방문 준비'],['records','내 안경'],['account','계정']]:station?[['home','검안실'],['customers','고객'],['workflow','검안'],['account','계정']]:[['home','매장'],['customers','고객'],['workflow','업무'],['care','사후관리'],['account','계정']];
 const stationToday=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
 const FACE_PATH='/api/identity/pro/face-reference',FACE_CONTEXT='bv.mobile.staffFaceContext.v1',FACE_REF='bv.mobile.staffFaceRef.v1';
 const state={faceReference:null,faceDraft:null,faceReadFailed:false,handoffs:null,orderFilter:'all',proMatch:null,registrationPolicy:null,proExamToday:null,proExamError:false,stationArrivalDate:null,page:'home',profile:null,staff:null,catalog:null,selected:null,detail:null,inbox:[],bookings:[],liveCare:null,liveCRM:null,chart:null,pending:null,search:'',busy:false,customerLoading:false,proDepth:null,syncProblem:false,staffBookingDate:null,bookingLoading:false,bookingDate:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'})};
 let scanCandidate=null;if(customer&&q.get('scan')==='1'){try{const raw=sessionStorage.getItem('bv.mobile.photoCandidate.v1');sessionStorage.removeItem('bv.mobile.photoCandidate.v1');const ref=JSON.parse(raw||'null');if(ref&&(entryRole==='customer'?Object.keys(ref).length===6&&ref.entry==='scoped'&&ref.mode===(demo?'demo':'live'):Object.keys(ref).length===4)&&Number.isFinite(ref.face)&&ref.face>=120&&ref.face<=155&&Number.isFinite(ref.pd)&&ref.pd>=35&&ref.pd<=95&&['ruler','iris'].includes(ref.method)&&Number.isFinite(ref.at)&&Date.now()>=ref.at&&Date.now()-ref.at<=120000)scanCandidate={face:ref.face,pd:ref.pd,method:ref.method};}catch{}const u=new URL(location.href);u.searchParams.delete('scan');history.replaceState(null,'',u.href)}
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const fmt=v=>v?new Date(v).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'미기록';
 const text=(v)=>esc(v),badge=v=>'<span class="pill">'+text(v)+'</span>',card=(title,body)=>'<section class="card"><h2>'+text(title)+'</h2>'+body+'</section>';
 const lead=(title,subtitle)=>'<div class="lead"><h1>'+text(title)+'</h1><p class="muted">'+text(subtitle)+'</p></div>';
 const button=(label,action,klass='')=>'<button type="button" class="'+klass+'" data-action="'+esc(action)+'">'+text(label)+'</button>';
 const tile=(title,sub,action)=>'<button class="tile" type="button" data-action="'+esc(action)+'"><span><strong>'+text(title)+'</strong><small>'+text(sub)+'</small></span><span class="arrow">›</span></button>';
 const field=(label,inner)=>'<label>'+text(label)+inner+'</label>';
 const input=(name,type='text',v='',add='')=>'<input name="'+esc(name)+'" type="'+esc(type)+'" value="'+esc(v)+'" '+add+'>';
 const select=(name,options,value='',placeholder='선택')=>'<select name="'+esc(name)+'" required><option value="">'+text(placeholder)+'</option>'+Object.entries(options).map(([k,v])=>'<option value="'+esc(k)+'" '+(String(value)===k?'selected':'')+'>'+text(v)+'</option>').join('')+'</select>';
 const choices=(name,options,selected=[])=>Object.entries(options).map(([k,v])=>'<label class="choice"><input type="checkbox" name="'+esc(name)+'" value="'+esc(k)+'" '+(selected.includes(k)?'checked':'')+'>'+text(v)+'</label>').join('');
 const form=(name,content,label)=>'<form data-form="'+name+'">'+content+'<button class="full" type="submit">'+text(label)+'</button></form>';
 const notice=(m,ok=false)=>'<div class="hint '+(ok?'ok':'')+'">'+text(m)+'</div>';
 const line=(a,b)=>'<div class="line"><strong>'+text(a)+'</strong><div class="stamp">'+text(b)+'</div></div>';
 const demoOrderCard=o=>o?card('안경 진행 상황',badge(o.status)+line(o.frame,o.size+' · '+o.lens)+line('가상 주문 #'+o.id,fmt(o.created_at))+(o.quoteRef?line('연결 견적',o.quoteRef.no):'')):card('안경 진행 상황','진행 중인 가상 주문이 없습니다.');
 const orderCards=p=>demo?demoOrderCard(p?.demoOrder):card('안경 진행 상황',(p?.orders||[]).map(o=>line(o.frame+' · '+(o.displayStatus||o.status),(o.lens||'렌즈 미기록')+' · 주문 #'+o.id+' · '+fmt(o.created_at))+(o.quoteRef?line('연결 견적',o.quoteRef.no):'')).join('')||'진행 기록이 없습니다.');
 const ownBookings=p=>demo?p?.demoBookings||[]:p?.bookings||[];
 const followupButton=(x,kind,record,label)=>Number.isInteger(x.customer_id)&&x.customer_id>0?button(label,Number.isInteger(record)&&record>0?'followup:'+x.customer_id+':'+kind+':'+record:'choose:'+x.customer_id,'secondary full'):'';
 const deskSource=k=>['booking','pickup','quote','exam'].includes(k);
 function sourceCard(){
  const f=state.followup;if(!f)return '';
  if(!deskSource(f.kind))return card('후속 관리 기준',line(f.kind==='pair'?'안경 #'+f.id:'착용 확인 #'+f.id,state.focusPair?'연결된 안경 #'+state.focusPair+' · 주문 #'+state.orderChoice:'연결된 주문 원본 없음 · 다른 주문을 자동 선택하지 않습니다.')+button('사후관리로 돌아가기','tab:care','secondary full'));
  const x=state.sourceRecord;if(!x)return card('업무 원본',notice('선택한 원본을 확인할 수 없습니다.'));
  if(f.kind==='exam')return card('선택 검안 원본',line('검안 원본 #'+x.id,(x.exam_id?'확정':'미확정')+' · '+fmt(x.created_at))+notice('이 기록의 원본만 선택했습니다. 기존 주문·결제·도수를 자동 변경하지 않습니다.')+button('당일 검안 목록으로 돌아가기','tab:home','secondary full'));
  const title={booking:'방문 예약',pickup:'상품 상담',quote:'저장된 견적'}[f.kind];
  const detail=f.kind==='booking'?[x.date,x.time,x.purpose,x.status]:f.kind==='pickup'?[x.date,x.items,x.status]:[x.no,BVConsumer.money(Number(x.total)),x.status,'유효 '+(x.valid_until||'미기록')];
  if(f.kind==='quote'){const linked=BVCustomerJourney.quoteOrders(state.journey,x.id);return card('업무 원본',line(title+' #'+x.id,detail.filter(Boolean).join(' · '))+notice(!state.journey?'가공 원본을 조회하지 못했습니다. 업무 정보를 새로고침하세요.':linked.length?'해당 견적에 실제 연결된 가공 기록 '+linked.length+'건입니다. 다른 주문을 자동 선택하지 않습니다.':'연결된 가공 기록이 없습니다. 견적 테와 등록 조합을 확인해 새 가공 검토를 만들 수 있습니다.')+linked.map(o=>line('연결 주문 #'+o.id,o.frame+' · '+o.status)+button('연결 주문 #'+o.id+' 업무 열기','quote-order:'+o.id,state.orderChoice===o.id?'full':'secondary full')).join('')+button('선택 견적 연결 · 가공 검토','open:/master-order.html?customer='+state.detail.customer.id+'&quote='+x.id,'full')+button('접객 목록으로 돌아가기','tab:desk','secondary full'))}
  return card('업무 원본',line(title+' #'+x.id,detail.filter(Boolean).join(' · '))+notice(state.focusPair?'원본 안경 #'+state.focusPair+' · 주문 #'+state.orderChoice+'만 연결했습니다.':'기존 가공 주문과 자동 연결하지 않습니다. 새 업무로 확인하세요.')+button('접객 목록으로 돌아가기',f.kind==='booking'?'tab:bookings':'tab:desk','secondary full'));
 }
 const bookingRows=(list=[],staff=false)=>list.length?list.map(b=>line('예약 #'+b.id+' · '+(b.purpose||'안경 상담'),(staff&&b.name?b.name+' · ':'')+b.date+' '+b.time+' · '+(b.status||'예약 접수'))+(staff&&!demo&&!b.customer_id?notice('기존 예약 · 고객 계정 미연결'):'')+(b.status==='예약 접수'&&(!staff||demo||b.customer_id)?button(staff?'방문 확인':'예약 취소',staff?'checkin:'+b.id:'cancel-booking:'+b.id,'secondary full'):'')+(staff&&b.status==='매장 방문'&&Number.isInteger(b.customer_id)&&b.customer_id>0?button('예약 고객 업무',demo?'choose:'+b.customer_id:'followup:'+b.customer_id+':booking:'+b.id,'full')+button('방문 일정 완료','complete-booking:'+b.id,'secondary full'):'')).join(''):'<p class="muted">예약 기록이 없습니다.</p>';
 const caseRows=(list=[],staff=false)=>list.length?list.map(x=>line(x.reason+' · '+x.status,'A/S #'+x.id+' · 안경 #'+x.pair_id+' · '+fmt(x.updated_at))+(staff&&x.status!=='완료'?button({'접수':'상담 확인','확인':'방문 안내','방문 안내':'처리 완료'}[x.status],'case-next:'+x.id,'secondary full'):'')).join(''):'접수 내역이 없습니다.';
 const favoritesOf=p=>demo?p?.demoFavorites||[]:p?.favorites||[];
 const casesOf=p=>demo?p?.demoCases||[]:p?.cases||[];
 const liveCases=(rows=[],staff=false)=>rows.length?rows.map(x=>line((staff?x.name+' · ':'')+x.reason+' · '+x.status,'A/S #'+x.id+(x.pair_id?' · 안경 #'+x.pair_id:'')+' · '+fmt(x.updated_at))+(staff?followupButton(x,'pair',x.pair_id,'A/S 고객 이력'):'')+(staff&&x.status==='접수'?button('상담 확인','case-progress:'+x.id+':확인','secondary full'):staff&&x.status==='확인'?button('방문 안내','case-progress:'+x.id+':방문 안내','secondary full'):staff&&x.status==='방문 안내'?form('case-close',input('id','hidden',x.id)+field('종결 원인',fixedSelect('cause',['검안','가공','피팅','추천']))+field('실제 조치 내용',input('action','text','','maxlength="300" required')),'처리 완료'):'')).join(''):'접수 내역이 없습니다.';
 const careRows=(rows=[],staff=false)=>rows.length?rows.map(x=>line((staff?x.name+' · ':'')+'착용 확인 · '+x.status,'#'+x.id+' · '+x.due_date+(x.comfort?' · '+x.comfort:'')+(x.judge?' · '+x.judge:''))+(staff?followupButton(x,'care',x.id,'착용 확인 고객 이력'):'')+(staff&&x.comfort==='불편'&&!x.judge?form('care-judge',input('id','hidden',x.id)+field('안경사 판별',fixedSelect('judge',['적응 중','다시 맞춤'])),'판별 저장'):!staff&&x.status==='예정'?form('care-response',input('id','hidden',x.id)+field('착용 상태',fixedSelect('comfort',['편함','불편']))+choices('issue',{'먼 곳':'먼 곳','흘러내림':'흘러내림','가까운 곳':'가까운 곳','기타':'기타'}),'착용 확인 보내기'):'')).join(''):'예정된 착용 확인이 없습니다.';
 const crmRows=(rows=[])=>rows.map(x=>card(x.name,line('고객 분류',x.seg||'미분류')+line('관심 상품',x.favorites.join(' · ')||'없음')+line('열린 A/S',x.open_cases+'건')+line('최근 연락',fmt(x.last_contact))+form('crm-segment',input('id','hidden',x.id)+field('분류 변경',fixedSelect('segment',['신규','단골','재방문'],x.seg)),'분류 저장')+form('crm-contact',input('id','hidden',x.id)+field('실제 연락 사유',fixedSelect('reason',['착용 상태 확인','검사일 안내','재피팅 안내','기타 상담']))+field('연락 방법',fixedSelect('how',['통화','방문']))+field('결과',input('result','text','','maxlength="60" required')),'연락 기록 저장')+button('고객 업무 이력','choose:'+x.id,'secondary full'))).join('')||card('고객','현재 기록 동의가 있는 고객이 없습니다.');
 const fixedSelect=(name,a,value='')=>select(name,Object.fromEntries(a.map(x=>[x,x])),value);
 const status=(m)=>{$('message').textContent=m||''};
 const signed=()=>customer?!!state.profile:state.staff?.role==='store';
 // Revalidate the shared customer record on entry, rather than showing a previous session snapshot.
 const liveCustomerPage=()=>!demo&&customer&&signed()&&['home','records','bookings','booking','updates','cases','prepare','favorites','catalog','recommend','quotes','pickup','measurement'].includes(state.page);
 const customerRefreshControl=()=>!demo&&customer&&signed()&&['home','records','bookings','updates','cases'].includes(state.page);
 const retry=M.submissionManager(request),drafts=M.formDrafts();
 const draftWrites={intake:['intake',paths.intake],face:['face',paths.evidence],booking:['reservation',paths.reservations],'shop-pickup':['pickup',paths.pickups],case:['case',paths.customerAS]};
 const pendingDraft=kind=>draftWrites[kind]?retry.pending(...draftWrites[kind]):false;
 const submit=async(kind,payload,path)=>{const r=await retry.send(kind,payload,path);const name=Object.keys(draftWrites).find(k=>draftWrites[k][0]===kind&&draftWrites[k][1]===path);if(name)drafts.clear(name);return r};
 const customerScope=p=>p?.customer?(demo?'synthetic-customer':typeof p.accountScope==='string'&&/^[a-f0-9]{64}$/.test(p.accountScope)?p.accountScope:null):null;
 function updateDraftHint(f){
  const kind=f.dataset.form,exists=drafts.get(kind);let hint=f.querySelector('[data-draft-hint]');
  if(!exists){hint?.remove();return}
  if(!hint){hint=document.createElement('div');hint.className='hint';hint.dataset.draftHint='1';f.append(hint)}
  hint.replaceChildren(document.createTextNode(pendingDraft(kind)?'전송 결과 미확인 · 같은 내용으로 다시 전송해 확인하세요.':'임시 입력 · 현재 앱 세션에서만 유지되며 아직 매장에 전송되지 않았습니다.'));
  const btn=document.createElement('button');btn.type='button';btn.className='secondary full';btn.dataset.action=(pendingDraft(kind)?'draft-restore:':'draft-clear:')+kind;btn.textContent=pendingDraft(kind)?'미확인 요청의 입력 복원':'임시 입력 지우기';hint.append(btn);
 }
 function captureDraft(f){if(!customer||!signed()||!f||!drafts.accepts(f.dataset.form))return;if(!pendingDraft(f.dataset.form))drafts.capture(f.dataset.form,new FormData(f).entries());updateDraftHint(f)}
 function restoreDraftFields(f){const data=drafts.get(f.dataset.form);if(data)for(const el of f.elements){
   if(!Object.hasOwn(data,el.name))continue;const vals=data[el.name];if(el.type==='checkbox'||el.type==='radio')el.checked=vals.includes(el.value);
   else if(el.tagName==='SELECT'&&el.multiple){for(const o of el.options)o.selected=vals.includes(o.value)}
   else el.value=vals[0]??'';
  }updateDraftHint(f)
 }
 function restoreDrafts(){if(customer&&signed())for(const f of $('screen').querySelectorAll('form[data-form]'))if(drafts.accepts(f.dataset.form))restoreDraftFields(f)}
 const shop=BVConsumerUI({state,esc,lead,card,button,tile,line,notice,field,input,select,form,fmt,badge,signPrompt,favoritesOf,demo,request,paths,submit,pull,render,goto,status,getDraft:kind=>drafts.get(kind),clearDraft:kind=>drafts.clear(kind)});
 const pro=BVProUI({state,esc,lead,card,button,tile,line,notice,field,input,form,fmt,badge,demo,request,paths,bookingRows,render,goto,status,isStore:()=>!customer&&signed()});
 function goto(page){if(station&&!['home','customers','workflow','depth-review','account','guide'].includes(page))return;if(!tabSet().some(x=>x[0]===page)&&!['booking','bookings','invite','measurement','depth-review','chart','stage','guide','favorites','settings','updates','cases','ops','inventory','orders','crm','recommend','tryon','quotes','pickup','careinfo','desk','supply','finance','notices','register'].includes(page))return;state.proDepth=null;state.proMatch=null;if(page==='register')state.registrationPolicy=null;if(page==='orders'){state.liveOrders=null;state.livePickups=null;state.orderFilter='all'}state.page=page;if(!customer&&!station&&page==='home')state.search='';state.customerLoading=liveCustomerPage();if(!customer&&page==='bookings'){state.bookingLoading=true;state.bookings=[]}if(!customer&&page==='desk'){state.deskBookings=null;state.proOverview=null}if(!demo&&!customer){if(['workflow','invite','depth-review'].includes(page)){state.detail=null;state.journey=null;state.invite=null}if(page==='care'){state.liveCare=null;state.inbox=[]}if(page==='crm')state.liveCRM=null;if(page==='orders'){state.liveOrders=null;state.livePickups=null}}status('');render();window.scrollTo(0,0);return loadPage()}
 function previewLink(){
  if(!webInstall||!entryRole)return '';
  const home='/apps/'+entryRole+'/';
  if(demo)return '<a class="btn secondary full" href="'+home+'">실제 파일럿 화면으로 돌아가기</a>';
  if(signed()||!['home','account'].includes(state.page))return '';
  return '<a class="btn secondary full" href="'+home+'?demo=1&amp;sample=completed">로그인 없이 가상 시연</a>';
 }
 function render(){
  $('brand').textContent=customer?'BETTERVISION':station?'BETTERVISION EXAM':'BETTERVISION PRO';document.title=$('brand').textContent;
  $('mode').textContent=demo?'가상 데이터 · 오프라인 시연':signed()?(customer?state.profile.customer.store:state.staff.store)+' · 파일럿':customer?'파일럿 · 비회원 이용':'파일럿 · 로그인 전';
  $('tabs').innerHTML=tabSet().map(([key,label])=>'<button class="'+(state.page===key?'active':'')+'" data-action="tab:'+key+'" type="button">'+text(label)+'</button>').join('');
  $('roleSwitch').hidden=!combined;$('roleSwitch').innerHTML=combined?'<span>'+text(completedSample?'완료된 고객 여정 · 합성 예시':'통합 시연 · 실제 서버 미사용')+'</span><div class="row">'+button('소비자 앱','switch:customer',customer?'':'secondary')+button('매장 앱 PRO','switch:store',customer||station?'secondary':'')+button('검안 앱 EXAM','switch:exam',station?'':'secondary')+'</div>'+button('테스트 방법','tab:guide','secondary full'):'';
  $('screen').innerHTML=(demo?notice('합성 데이터만 사용합니다. 실제 고객·검안·예약·판매를 입력하지 마세요.'):notice('격리 파일럿 전용 · 자동 처방 및 실측 정확도 검증 전입니다.'))+previewLink()+proReturnControl()+(!demo&&state.syncProblem?notice(customer?'서버 연결이 끊겼습니다. 최근 확인한 기록만 표시하며, 변경 여부는 연결 복구 후 새로고침해 확인하세요.':'매장 권한 확인에 실패했습니다. 고객 업무 정보를 숨겼습니다. 계정에서 다시 확인하세요.'):'' )+(state.customerLoading&&customer?'<div role="status" class="hint">최신 고객 기록을 확인하는 중입니다.</div>':(customerRefreshControl()?button('기록 새로고침','refresh','secondary full'):'')+(demo&&state.page==='guide'?guide():customer?consumer():store()));restoreDrafts();
 }
 function guide(){return lead('데모 테스트 방법','개발자 계정 없이 하나의 화면에서 전체 고객 여정을 시험합니다.')+card('1. 소비자 앱',line('방문 준비','용도·기존 안경·불편 사항 선택 → 문진 보내기')+line('자가측정','방법 선택, 가상 PD 63mm·얼굴 폭 140mm 입력 → 참고 원본 보내기')+line('제품·예약','관심 상품 저장 → 매장 방문 예약 → 예약 신청')+button('소비자 앱 시작','switch:customer','full'))+card('2. 매장 앱 PRO',line('예약 및 고객','예약 확인 → 방문 확인 → 고객 선택')+line('업무','사전 문진 확인 → 현재 단계 열기 → 7단계 완료')+line('운영','매장 홈 → 운영 관리 → 주문/재고/CRM 확인')+button('매장 앱 시작','switch:store','full'))+card('3. 검안 앱 EXAM',line('검사실','고객 선택 → 검안 화면 열기 → 시력·굴절 검사 입력 항목 확인')+line('시표','검안실 홈 → 디지털 시표 → 환자 화면 열기')+button('검안 앱 시작','switch:exam','full'))+card('4. 인도 후 확인',line('소비자 앱','내 안경 → 새 안경 표시 → 착용 후기 및 A/S 접수')+line('매장 앱','사후관리 → 상담 확인/방문 안내/처리 완료')+line('소비자 앱','A/S 상태 및 알림 내역 확인'))+notice('화면 위 앱 버튼으로 전환하면 입력한 가상 데이터가 유지됩니다. 새로고침하면 모두 초기화됩니다. 실제 안경 처방이나 거래를 입력하지 마세요.');}
 function signPrompt(){return card('계정 연결', '<p class="muted">매장에서 발급한 계정으로 로그인하세요.</p>'+button('로그인','tab:account','full'))}
 function account(){
  const who=customer?state.profile?.customer:state.staff;
  if(who)return lead('내 계정',who.name||who.username||'직원')+card('연결된 계정',line('소속 매장',who.store)+(customer?'':line('권한',who.permission||'확인 필요'))+(customer?(demo?button('알림 설정','tab:settings','secondary full'):'')+button('활동 내역','tab:updates','secondary full'):'')+button('새로고침','refresh','secondary full')+button('로그아웃','logout','full'))+deviceCard();
  return lead('로그인',customer?'매장 초대 계정으로 시작하세요.':'개별 매장 직원 계정을 사용합니다.')+card('로그인',
   (demo?button('가상 계정으로 시작','demo-login','full'):'')+
   form('login',field('아이디',input('username','text','','autocomplete="username" required'))+field('비밀번호',input('password','password','','autocomplete="current-password" required')),'로그인'))+
   card('초대 계정 활성화',form('activate',field('아이디',input('username','text','','required'))+field('초대 코드',input('code','text','','required'))+field('새 비밀번호',input('password','password','','autocomplete="new-password" required')),'계정 활성화'))+deviceCard();
 }
 function consumer(){
  const extra=shop.page(state.page);if(extra!==null)return extra;
  const p=state.profile,pre=p?.previsit,record=p?.pairs||[];
  if(state.page==='account')return account();
  if(state.page==='home'&&!p)return lead('나에게 맞는 안경','가입 없이 얼굴 크기와 제품을 확인하세요.')+
   '<section class="card hero"><h2>나에게 맞는 안경테 찾기</h2><p>사진으로 얼굴 폭을 확인하고 크기 후보를 살펴보세요.</p>'+button('얼굴 촬영·측정','face-camera','full')+button('측정값으로 테 후보 찾기','tab:recommend','secondary full')+'</section>'+
   card('제품 탐색',button('제품 보기','tab:catalog','full')+button('견적 계산기','tab:quotes','secondary full'))+
   card('매장 방문',notice('예약이나 계정 없이 방문 상담이 가능합니다.')+button('방문 전 준비','tab:prepare','full'))+
   card('내 안경 기록',notice('내 검안·구매 기록을 확인할 때만 계정을 연결하세요.')+button('내 기록 연결','tab:account','secondary full'));
  if(state.page==='home')return lead(p?p.customer.name+'님, 안녕하세요.':'나에게 맞는 안경','안경을 고르고, 맞추고, 착용한 뒤까지 이어지는 기록.')+
   '<section class="card hero"><h2>나에게 맞는 안경테 찾기</h2><p>정면과 측면 사진으로 얼굴 크기와 착용 상태를 확인하고 후보를 좁힙니다.</p>'+button('얼굴 촬영·측정','face-camera','full')+button('측정값으로 테 후보 찾기','tab:recommend','full')+'</section>'+
   '<section class="card"><h2>방문 전 준비</h2><p>'+(pre?text(pre.consumed?'이전 문진이 매장 검안에 연결되었습니다.':pre.fresh?'최근 작성한 문진을 매장에서 확인할 수 있습니다.':'이전 문진을 확인하고 변경사항을 보내 주세요.'):'생활용도와 불편함을 미리 전하면 같은 질문을 반복하지 않습니다.')+'</p>'+button('문진 및 자가측정','tab:prepare','full')+'</section>'+
   '<div class="grid">'+card('내 안경','<div class="itemnum">'+record.length+'</div><small>확인 가능한 인도 안경</small>'+button('기록 보기','tab:records','secondary full'))+card('방문 예약','<p>검안 · 피팅 · 픽업</p>'+button('예약하기','tab:booking','secondary full'))+'</div>'+
   card('제품 탐색','<p class="muted">등록된 상품을 둘러보세요.</p>'+button('제품 보기','tab:catalog','full')+(p?button('관심 상품 ('+favoritesOf(p).length+')','tab:favorites','secondary full'):'') )+(p?orderCards(p)+card('내 예약',bookingRows(ownBookings(p))+button('예약 관리','tab:bookings','secondary full')):'')+(p?card('구매 후 관리',button('A/S 및 상담','tab:cases','full')+button('활동 내역','tab:updates','secondary full')):'')+shop.home()+(!p?signPrompt():'');
  if(state.page==='catalog'){
   const a=state.catalog?.catalog||[],items=Array.isArray(a)?a:Object.values(a);
   return lead('제품','매장에서 실제 착용과 렌즈 적합성을 확인하세요.')+(!state.catalog?card('상품 불러오기',button('다시 시도','refresh','full')):items.length?items.map(x=>card(x.name||x.sku||'등록 상품',(demo?'<div class="product-visual '+(x.sku==='DEMO-02'?'design':x.sku==='DEMO-03'?'atelier':'')+'">'+text(x.cat)+'</div>':'')+badge(x.cat||x.category||'아이웨어')+line('상품 코드',x.sku||'미등록')+(x.list_price||x.price?line('표시 가격',Number(x.list_price||x.price).toLocaleString('ko-KR')+'원'):'')+(demo?line('소재 · 피팅',x.material+' · '+x.fit)+line('사이즈',x.sizes.join(' / '))+(''):'')+(p?button(favoritesOf(p).includes(x.sku)?'관심 상품 해제':'관심 상품 저장','favorite:'+x.sku,'secondary full'):'')+button('매장 방문 예약','tab:booking','secondary full'))).join(''):card('상품','등록 상품이 없습니다.'));
  }
  if(state.page==='booking'){
   if(!p)return lead('매장 방문 안내','예약 없이 방문 상담이 가능합니다.')+card('바로 방문',notice('사용 중인 안경이 있다면 가져오세요. 매장에서 필요한 질문과 측정을 한 번만 진행합니다.')+button('방문 전 준비','tab:prepare','full'))+card('온라인 예약 (선택)',notice('예약을 내 기록과 연결하려면 계정이 필요합니다.')+button('계정 연결','tab:account','secondary full'));
   const stores=state.catalog?.stores||[],opt=Object.fromEntries(stores.map(s=>typeof s==='string'?[s,s]:[s.id||s.name,s.name||s.id]));
   return lead('방문 예약','매장과 방문 시간을 정합니다.')+card('예약 정보',form('booking',(demo?field('매장',select('store',opt,p.customer.store)):line('등록 매장',p.customer.store)+notice('연결된 고객 계정의 이름과 연락처를 재사용합니다.'))+field('날짜',input('date','date',state.bookingDate,'required'))+field('시간',input('time','time','14:00','step="1800" required'))+button('시간 정원 확인','check-booking','secondary full')+'<div id="bookingAvailability" aria-live="polite" class="stamp">예약 정원만 확인합니다. 매장 영업시간·휴무일은 별도 확인이 필요합니다.</div>'+field('방문 목적',select('purpose',{'신규 안경':'신규 안경','검안 상담':'검안 상담','피팅·A/S':'피팅·A/S','픽업':'픽업'},'신규 안경'))+(demo?field('연락처',input('phone','tel','00000000000','required autocomplete="tel"')):''),'예약 신청'))+card('내 예약',bookingRows(ownBookings(p)));
  }
  if(state.page==='bookings')return lead('내 예약','예약부터 내 안경 인도까지 확인합니다.')+(p?card('예약 내역',bookingRows(ownBookings(p))+button('새 예약','tab:booking','full')):signPrompt());
   if(state.page==='favorites')return lead('관심 상품','저장한 상품은 로그인한 본인과 소속 매장의 상담 담당자가 확인할 수 있습니다.')+(p?card('저장한 제품',favoritesOf(p).map(sku=>{const cat=state.catalog?.catalog||[],x=(Array.isArray(cat)?cat:Object.values(cat)).find(y=>y.sku===sku);return line(x?.name||sku,x?.cat||sku)+button('관심 상품 해제','favorite:'+sku,'secondary full')}).join('')||'저장한 상품이 없습니다.')+button('제품 탐색','tab:catalog','full'):signPrompt());
  if(state.page==='settings'&&demo)return lead('알림 설정','가상 설정만 저장하며 실제 알림은 발송되지 않습니다.')+(p?card('알림 수신',form('settings',choices('pref',{reminder:'예약 및 안경 인도 안내',productNews:'제품 소식'},Object.keys(p.demoPrefs||{}).filter(k=>p.demoPrefs[k])),'설정 저장')):signPrompt());
   if(state.page==='updates')return lead(demo?'알림 내역':'활동 내역',demo?'현재 가상 상태를 모아 보여줍니다. 푸시 알림은 아닙니다.':'계정의 예약·주문·A/S 상태를 확인합니다. 실제 푸시 알림은 미연동입니다.')+(p?card('방문 일정',bookingRows(ownBookings(p)))+orderCards(p)+card('A/S 진행 상황',demo?caseRows(casesOf(p)):liveCases(casesOf(p)))+card('착용 후기',(p.feedback||[]).map(x=>line(x.issue,x.seen_at?'매장 확인 완료':'확인 대기')).join('')||'보낸 후기 없음'):signPrompt());
  if(state.page==='cases')return lead('A/S 및 상담','본인의 인도 안경을 선택해 매장에 요청합니다.')+(p?card('새 상담 접수',record.length?form('case',field('내 안경',select('pair',Object.fromEntries(record.map(x=>[x.id,x.frame+' (#'+x.id+')']))))+field('상담 유형',fixedSelect('reason',['피팅 조정','렌즈 불편','프레임 수리','기타 상담'])),'A/S 접수'):'인도된 안경이 없습니다.')+(!demo?card('7일째 착용 확인',careRows(p.aftercare)):'')+card('상담 진행 현황',(demo?caseRows(casesOf(p)):liveCases(casesOf(p)))):signPrompt());
  if(state.page==='prepare'){
   if(!p)return lead('방문 전 준비','회원가입이나 앱 설치는 필수가 아닙니다.')+card('그대로 방문하세요',notice('사용 중인 안경이 있으면 가져오세요. 사용 용도와 불편한 점은 매장에서 한번 확인합니다.')+button('얼굴 촬영·측정 (선택)','face-camera','secondary full')+button('제품 보기 (선택)','tab:catalog','secondary full'))+card('온라인 예약 (선택)',button('예약 안내','tab:booking','secondary full'));
   const f=pre?.form||{},info=pre?(pre.consumed?'이전 문진은 매장 검안에 연결되었습니다.':pre.fresh?'매장에서 불러올 수 있는 문진입니다.':'이전 답변을 바뀐 내용만 확인해 다시 제출하세요.'): '첫 방문 문진을 작성하세요.';
   return lead('방문 전 준비','나이·생활용도·현재 불편을 한 번만 작성합니다.')+card('사전 문진',notice(info,!!pre?.fresh&&!pre.consumed)+form('intake',field('나이 (선택)',input('age','number',f.age??'','min="0" max="130"'))+field('주 사용 용도',select('use',P.uses,f.use))+field('기존 안경 지참',select('glasses',{yes:'예',no:'아니오'},typeof f.glasses==='boolean'?(f.glasses?'yes':'no'):''))+'<fieldset><legend>현재 불편한 점</legend>'+choices('symptoms',P.symptoms,f.symptoms)+'</fieldset><fieldset><legend>확인이 필요한 증상·상태</legend>'+choices('risk',P.risks,f.risk)+'</fieldset>'+field('위 항목 응답',select('riskStatus',{answered:'현재 상태 확인함',unsure:'잘 모르겠음'},pre?.fresh&&!pre.consumed?f.riskStatus:'')),'문진 보내기'))+
   card('자가측정','<p class="muted">직접 잰 값·기기 추정값은 안경사 실측과 분리합니다.</p>'+button('자가측정 기록','tab:measurement','full')+button('자가 시표 실험','tab:chart','secondary full'));
  }
  if(state.page==='measurement'){
   if(!p)return lead('얼굴 측정','사진은 기기에서만 분석합니다. 로그인은 필요하지 않습니다.')+card('얼굴 크기 참고',button('얼굴 촬영·측정 열기','face-camera','full')+button('측정값으로 테 후보 찾기','tab:recommend','secondary full'));
   const recent=p.selfEvidence||[];
   return lead('얼굴 측정','사진·자가측정은 참고용이며 처방·안경사 실측값이 아닙니다.')+card('카메라·사진 측정',notice('정면·좌우 사진, 얼굴 폭 및 동공 간격 참고값을 확인합니다. 사진은 기기 안에서만 분석하며 자동 전송하지 않습니다.')+button('얼굴 촬영·측정 열기','face-camera','full')+button('내 사이즈 추천','tab:recommend','secondary full'))+card('측정 기록 보내기',form('face',field('측정 방법',select('method',S.methods))+field('PD (mm, 선택)',input('pdMm','number','','step="0.1" min="30" max="100"'))+field('얼굴 폭 (mm, 선택)',input('faceWidthMm','number','','step="0.1" min="70" max="250"')),'참고 원본 보내기'))+
    card('기존 BVDepth 결과 확인','<p class="muted">BVDepth 0.7의 BV1 코드 3개 또는 BF1 코드 1개, 혹은 BV-FIT-1/2 JSON을 입력하세요. 현재 화면에서만 참고하며 서버 전송·저장이나 PD/얼굴 폭 자동 환산은 하지 않습니다.</p>'+form('depth',field('원본 JSON 파일','<input type="file" name="depthFile" accept=".json,application/json">')+field('또는 BV1 / BF1 코드·JSON 붙여 넣기','<textarea name="raw" autocomplete="off" spellcheck="false" placeholder="BV1 코드 3개 / BF1 코드 1개 / JSON"></textarea>'),'원본 확인')+(state.depth?'<div class="line" id="consumerDepthPreview"><strong>'+text('최근 확인 결과 · '+state.depth.source)+'</strong><div>'+text(state.depth.format)+'</div>'+depthPreview(state.depth)+button('참고 결과 지우기','depth-clear','secondary full')+'</div>':''))+
    card('최근 참고 기록',recent.length?recent.map(x=>line(S.describe(x.evidence),fmt(x.created_at)+' · 원본 #'+x.id)).join(''):'전송한 기록이 없습니다.');
  }
  if(state.page==='chart'){
   if(!p)return signPrompt();
   return lead('자가 시표','실험 응답만 수집하며 시력이나 도수를 판정하지 않습니다.')+card('응답 기록',(demo?notice('가상 응답을 만들어 전달 과정을 시연합니다. 실제 시표·시력 판정은 하지 않습니다.'): '')+form('chart',field('검사 항목',select('step',{'unaided-R':'나안 우안','unaided-L':'나안 좌안','habitual-R':'현용 우안','habitual-L':'현용 좌안'})),demo?'가상 응답 생성':'시표 실험 열기')+(state.chart?line(S.describe(state.chart),'응답 원본 · 전송 전')+button('응답 보내기','send-chart','full'):''));
  }
  if(state.page==='records'){
   if(!p)return lead('내 안경','구매하고 인도된 안경과 착용 후기를 확인합니다.')+signPrompt();
   return lead('내 안경','매장에서 확인한 인도 기록만 표시합니다.')+shop.records()+orderCards(p)+card('사후관리',button('A/S 및 상담','tab:cases','full'))+(record.length?record.map(x=>card(x.frame||'안경 #'+x.id,line(x.lens||'렌즈 미기록',fmt(x.created_at))+'<p class="muted">안경 #'+esc(x.id)+' · 인도 기록</p>'+form('feedback','<input type="hidden" name="pair" value="'+esc(x.id)+'">'+field('착용 상태',select('issue',Object.fromEntries(['편함','흘러내림','코 눌림','귀 눌림','관자놀이 압박','먼 곳 불편','가까운 곳 불편','기타 불편'].map(x=>[x,x])))),'매장에 착용 상태 보내기'))).join(''):card('안경 기록','인도 기록이 없습니다.'))+card('보낸 착용 후기 · A/S 상담',(p.feedback||[]).map(x=>line(x.issue,fmt(x.created_at)+(x.seen_at?' · 매장 확인':' · 매장 확인 대기'))).join('')||'아직 보낸 후기가 없습니다.')+button('재방문 예약','tab:booking','secondary full');
  }
  return '';
 }
 function examRecordRows(rows=[],stationView=false){
  if(!rows.length)return stationView?'확정 검안 기록 없음':'확정 또는 실제 검안 기록 없음';
  const num=v=>Number.isFinite(v)?String(v):'미기록';
  const eye=(label,e)=>line(label,'SPH '+num(e?.S)+' D · CYL '+num(e?.C)+' D · AX '+(e?.A==null?'—':num(e.A)+'°'));
  return rows.map(x=>{
   const final=x.record?.final,confirmed=!!x.exam_id;
   const title=confirmed?'확정 기록 #'+x.id:(stationView?'미확정 기록 #'+x.id:'검사 기록 #'+x.id+' · 미확정');
   const summary=line(title,fmt(x.created_at));
   if(!confirmed)return summary+notice('검사 기록만 저장 · 기존 최종 도수 유지');
   if(!final||!Number.isFinite(final.R?.S)||!Number.isFinite(final.R?.C)||!Number.isFinite(final.L?.S)||!Number.isFinite(final.L?.C))return summary+notice('확정 도수 원본 확인 필요');
   return summary+'<details data-exam-visit="'+esc(x.id)+'"><summary>확정 도수 보기</summary>'+eye('우안 (R)',final.R)+eye('좌안 (L)',final.L)+line('가입도 ADD',Number.isFinite(x.record.ADD)?num(x.record.ADD)+' D':'미기록')+notice('저장된 안경사 확정 기록 · 자동 산출값 아님')+'</details>'
  }).join('')
 }
 function sharedFaceGroup(record){if(!record)return null;try{return BVConsumer.frontGroup(record.widthMm)}catch{return null}}
 function proFrameCard(d){
   const shared=state.faceReference?.customerId===d.customer.id?state.faceReference.reference?.record:null,group=sharedFaceGroup(shared);
   const saved=state.proMatch?.customerId===d.customer.id?state.proMatch:null,ref=M.matchPrefill(d,'self'),m=saved?.inputs||{face:'',temple:'',pd:''};
   return card('테 추천 및 상담',notice('얼굴 치수 기준 참고 후보입니다. 안경사 실측·검안·실착 확인을 대신하지 않으며, 이 조회는 측정값이나 처방을 저장하지 않습니다.')+(ref?line('고객 자가측정 참고',[ref.face!=null?'얼굴 폭 '+ref.face+' mm':'',ref.pd!=null?'PD '+ref.pd+' mm':''].filter(Boolean).join(' · '))+button('자가측정 참고값 불러오기','pro-match-prefill','secondary full'):'')+(shared?line('EXAM·PRO 사진 참고',shared.widthMm.toFixed(1)+' mm · '+(group?group.front+' / '+group.size+' 참고 후보':'등록 범위 밖 · 실착 확인'))+(group?button('공통 사진 참고값으로 후보 준비','pro-match-shared','secondary full')+notice('템플과 사진에 없는 PD는 비워 둡니다. 별도 실측 후 후보 조회를 하세요.'):''):'')+form('pro-frame-match',field('얼굴 폭 (mm)',input('face','number',m.face,'min="120" max="155" step="0.1" required'))+field('템플 길이 (mm)',input('temple','number',m.temple,'min="130" max="155" step="0.1" required'))+field('PD 참고 (mm)',input('pd','number',m.pd,'min="30" max="100" step="0.1" required')),'테 후보 조회')+(saved?.result?'<div id="proMatchResult">'+line('조회 치수 기준',BVConsumer.size(m.face,m.temple)+' · 얼굴 폭 '+m.face+' mm · 템플 '+m.temple+' mm · PD '+m.pd+' mm')+notice('입력을 변경하면 다시 조회하세요. 후보만 표시하며 재고와 처방 적합성은 별도 확인합니다.')+(saved.result.items.length?saved.result.items.map(x=>line(x.name,x.sku+' · '+(x.level||'참고 후보')+' · '+(x.why||[]).join(' · ')+(BVConsumer.price(x)?' · '+BVConsumer.money(BVConsumer.price(x)):''))+(!demo&&Number.isInteger(x.lv)&&x.lv<2?button('이 후보로 견적 검토','pro-match-quote:'+x.sku,'secondary full'):'')).join(''):'<p>등록 상품 중 참고 후보가 없습니다.</p>')+'</div>':'')+(!demo?button('고객 견적서 열기','open:/quote.html?customer='+d.customer.id,'secondary full'):''));
  }
  function orderQueue(){
   const all=state.liveOrders,stages=M.orderStages;
   if(!Array.isArray(all))return card('가공 주문 목록',notice('주문 조회 중'));
   const keys=['all',...Object.keys(stages)],rows=all.filter(x=>state.orderFilter==='all'||M.orderStage(x)===state.orderFilter);
   const options=Object.fromEntries(keys.map(k=>[k,(k==='all'?'전체':stages[k])+' ('+all.filter(x=>k==='all'||M.orderStage(x)===k).length+')']));
   return card('가공 주문 목록',notice((demo?'가상 주문 시연 · 실제 가공 기록을 변경하지 않습니다. ':'최근 최대 100건 · ' )+'가공 작업 확인과 피팅·인도 원본을 구분합니다.')+field('업무 상태 필터','<select id="orderQueueFilter">'+Object.entries(options).map(([k,label])=>'<option value="'+esc(k)+'" '+(k===state.orderFilter?'selected':'')+'>'+esc(label)+'</option>').join('')+'</select>')+(rows.length?rows.map(x=>{
    const stage=M.orderStage(x),next=M.orderNext(x),label=stage==='made'?'피팅 기록 열기':stage==='fitted'||stage==='delivered'?'인도·안경 이력 열기':'가공 지시서 열기';
    return '<div class="line" data-order-row="'+esc(x.id)+'">'+badge(stages[stage])+line(x.frame+' · '+x.name,'주문 #'+x.id+' · '+(x.lens||'렌즈 미기록'))+line('고객 앱 표시',x.displayStatus||x.progress||'진행 기록 미확인')+line('매장 작업 상태',x.status||'미기록')+(x.quoteRef?line('연결 견적',x.quoteRef.no)+(!demo?button('원본 견적 업무 열기','followup:'+x.customer_id+':quote:'+x.quoteRef.id,'secondary full'):''):'')+(next?form('workorder-progress',input('customerId','hidden',x.customer_id)+input('orderId','hidden',x.id)+input('from','hidden',x.status)+input('to','hidden',next)+'<label class="choice"><input type="checkbox" name="confirmed" required>'+esc(next==='가공 중'?'실제 가공 작업을 시작했음을 확인':'실제 가공 작업이 끝났음을 확인')+'</label>',next==='가공 중'?'가공 시작 기록':'가공 완료 기록'):'')+(demo?button('고객 업무로 이동','choose:'+x.customer_id,'full'):button(label,'order-next:'+x.customer_id+':'+x.id,'full')+button('주문 고객 업무','choose-order:'+x.customer_id+':'+x.id,'secondary full'))+'</div>';
   }).join(''):'<p>해당 상태의 주문이 없습니다.</p>'));
  }
  function store(){
  if(state.page==='account')return account();
  if(!signed())return lead(station?'검안실 로그인':'매장 운영',station?'안경사 검안 전용 단말 · 매장 계정으로 로그인하세요.':'같은 고객의 접객부터 사후관리까지 연결합니다.')+signPrompt();
  if(!demo&&state.page==='inventory')return lead('상품 및 재고','웹 OS의 현재 매장 재고를 그대로 조회합니다.')+card('현재 재고',state.liveStock?(state.liveStock.length?state.liveStock.map(x=>line(x.name+' · '+x.sku,'재고 '+x.stock+'개')).join(''):'조회된 재고가 없습니다.'):notice('재고 조회 중'))+button('새로고침','refresh','secondary full');
  if(station&&state.staff.permission!=='optical')return lead('검안실 접근 제한','검안 전용 안경사 계정으로 로그인해야 합니다.')+card('계정 확인',button('계정','tab:account','full'))+deviceCard();
  if(state.staff.permission!=='optical')return lead('운영 담당','고객·검안·피팅 접근 제한 계정입니다.')+card('허용 업무',button('등록 상품·재고','tab:inventory','full')+button('외부 POS 대조','open:/pos-connector.html','secondary full')+button('계정','tab:account','secondary full'));
  const extra=pro.page(state.page);if(extra!==null)return extra;
  if(station&&state.page==='home')return lead('검안실',state.staff.store+' · 검사자 전용')+'<section class="card hero"><h2>안면 측정 · 시력검사</h2><p>고객을 한 번 선택하면 안면 측정과 검안 업무에 같은 기록을 사용합니다.</p>'+button('검사할 고객 선택','tab:customers','full')+'</section>'+card('안면 측정',tile('얼굴 촬영·측정','고객 선택 없이도 사진 참고 수치를 확인','face-camera'))+handoffCard()+stationNewCard()+stationArrivalCard()+card('검안 장비',tile('디지털 시표','매장·검안 PC별 화면/거리 보정 설정 · 별도 환자 화면 제어','station-chart'))+card('검사 순서',line('01 · 사전 문진 및 기록 확인','기존 고객 입력은 재사용')+line('02 · 기존 안경 및 시력 검사','렌즈미터 · 나안 · 현용')+line('03 · 굴절검사','타각 · 자각 · 교정시력')+line('04 · 양안시 · 근용','검사자 판단에 따라 필요한 검사만')+line('05 · 결과 확인','기존 OS 검안 모듈에서 검사자가 확인·저장'))+deviceCard();
   if(state.page==='register'&&!station){
   const p=state.registrationPolicy;
   return lead('신규 고객 등록',state.staff.store+' · 예약 없이 방문한 고객')+(p?card('기본 정보 및 기록 동의',form('pro-register',notice(demo?'실제 개인정보가 아닌 가상 이름·번호만 입력하세요.':'이름·연락처와 고객이 확인한 동의만 기록합니다. 이전에 등록한 고객은 먼저 검색하세요.')+field('고객 이름',input('name','text','','required maxlength="60" autocomplete="off"'))+field('연락처',input('phone','tel','','required maxlength="24" inputmode="tel" placeholder="010-0000-0000" autocomplete="off"'))+line('동의 문구 버전',p.version)+'<label class="choice"><input type="checkbox" name="required" required>'+esc(p.requiredText)+'</label><label class="choice"><input type="checkbox" name="marketing">'+esc(p.marketingText)+'</label>'+notice(demo?'가상 등록은 서버로 전송하지 않습니다.':'고객에게 동의 문구를 설명하고 직접 동의한 경우에만 체크하세요. 파일럿 문구이며 정식 운영 전 법률 검토가 필요합니다.'),'등록하고 고객 업무 시작')):card('동의 문구 불러오기',notice('현재 매장의 동의 문구를 확인한 뒤 등록할 수 있습니다.')+button('다시 불러오기','tab:register','secondary full')))+button('기존 고객 검색','tab:customers','secondary full')+(!demo?button('기존 고객 동의 갱신','open:/profile.html','secondary full'):'');
  }
  if(state.page==='home')return lead('오늘의 매장',state.staff.store)+
   '<section class="card hero"><h2>고객 업무 시작</h2><p>기록이 필요한 고객만 찾거나 등록합니다. 고객 앱 가입은 필요하지 않습니다.</p>'+input('search','search',state.search,'id="customerSearch" placeholder="이름 또는 전화번호 끝 4자리" autocomplete="off"')+'<div id="customerList" class="list">'+customerRows()+'</div>'+button('고객 선택','tab:customers','secondary full')+button('신규 고객 등록','tab:register','full')+'</section>'+
   '<div class="grid">'+card('방문 예약',button('예약 확인','tab:bookings','full'))+card('가공·픽업',button('가공 주문','tab:orders','full'))+'</div>'+
   pro.home()+handoffCard()+pro.examTodayCard()+
   card('안면 측정 및 검안실',tile('얼굴 촬영·측정','공통 안면 사진 참고 분석','face-camera')+tile('검안실 EXAM 열기','같은 기기에서 검사자 화면 열기','open-station'))+
   card('착용 확인',button('확인할 후기','tab:care','secondary full'))+card('운영 도구','<div class="list">'+(demo?tile('운영 관리','CRM · 상품·재고 · 주문 현황','tab:ops'):tile('고객 CRM','고객 분류 · 관심 상품 · 실제 연락 기록','tab:crm')+tile('상품 및 재고','공통 DB 재고 조회','tab:inventory')+tile('외부 POS 대조','결제 기능은 별도','open:/pos-connector.html'))+'</div>');
  if(state.page==='customers')return lead('고객 선택',demo?'매장의 고객을 확인해 이전 자료를 연결합니다.':'기록 동의가 유효한 고객만 표시합니다.')+card('고객 검색',input('search','search',state.search,'id="customerSearch" placeholder="이름 또는 전화번호 끝자리"')+'<div id="customerList" class="list">'+customerRows()+'</div>'+(station?'':button('신규 고객 등록','tab:register','full')+(!demo?button('기존 고객 동의 확인','open:/profile.html','secondary full'):button('고객 CRM','tab:crm','secondary full'))));
  if(state.page==='ops'&&demo){const o=mock.operations();return lead('운영 관리','가상 업무 진행 상태와 상품 재고를 확인합니다.')+'<div class="grid">'+card('접수된 예약','<div class="itemnum">'+o.bookingCount+'</div>'+button('예약 보기','tab:bookings','secondary full'))+card('미완료 A/S','<div class="itemnum">'+o.caseCount+'</div>'+button('사후관리 보기','tab:care','secondary full'))+card('상품 재고','<div class="itemnum">'+o.stock.items.reduce((n,x)=>n+x.count,0)+'</div>'+button('재고 관리','tab:inventory','secondary full'))+'</div>'+card('주문·고객 관리',tile('주문 현황','가공 및 인도 상태','tab:orders')+tile('CRM','고객 분류와 다음 관리','tab:crm'))+card('외부 POS',notice('결제·매출 전표는 외부 POS 연동 우선입니다. 가상 데모에서 실제 결제를 하지 않습니다.'))+pro.home();}
  if(state.page==='inventory'&&demo){const st=mock.stock(),opts=Object.fromEntries(st.items.map(x=>[x.sku+'|'+x.size,x.name+' · '+x.size]));return lead('상품 및 재고','가상 SKU와 사이즈별 수량 및 증감을 확인합니다.')+card('현재 재고',st.items.map(x=>line(x.name+' · '+x.size,'재고 '+x.count+'개 · '+x.sku)).join(''))+card('가상 재고 조정',form('stock',field('상품·사이즈',select('item',opts))+field('수량 변경',select('delta',{'1':'+1 입고','-1':'-1 조정'})),'재고 반영'))+card('재고 이동 이력',st.log.slice().reverse().map(x=>line(x.sku+' · '+x.size+' · '+(x.delta>0?'+':'')+x.delta,x.reason+' · '+fmt(x.created_at))).join('')||'이동 이력이 없습니다.')+button('운영 관리','tab:ops','secondary full');}
  if(state.page==='orders'&&demo)return lead('주문 현황','가상 고객의 주문·가공·피팅·인도 기록입니다.')+orderQueue()+card('상품 상담 요청',pro.pickupRows(state.livePickups||[]))+button('고객 업무 시작','tab:customers','full')+button('운영 관리','tab:ops','secondary full');
  if(state.page==='crm'&&demo){const c=mock.operations().crm;return lead('고객 CRM','가상 고객 1명의 관계 관리 정보를 정리합니다.')+card('가상 고객',line('고객 #101','테스트점')+line('현재 분류',c.segment)+line('다음 관리',c.next)+form('crm',field('고객 분류',fixedSelect('segment',['신규','상담 중','인도 고객','재방문 고객'],c.segment))+field('다음 관리',fixedSelect('next',['방문 안내','착용 상태 확인','재피팅 안내','상담 완료'],c.next)),'CRM 저장')+button('고객 업무 이력','choose:101','secondary full'))+button('운영 관리','tab:ops','secondary full');}
   if(state.page==='crm'&&!demo)return lead('고객 CRM','기존 OS 고객 분류와 연락 기록을 사용합니다. 실제 발송은 하지 않습니다.')+(state.liveCRM?card('재방문 확인 대상',(state.liveCRM.recall||[]).map(x=>line(x.name+' · '+x.due,x.reasons.map(r=>r.text).join(' / '))+(Number.isInteger(x.id)&&x.id>0?button('재방문 고객 업무','choose:'+x.id,'secondary full'):'')).join('')||'현재 대상 없음')+crmRows(state.liveCRM.customers):card('고객 불러오기',button('다시 시도','refresh','full')));
  if(state.page==='bookings')return lead('방문 예약',demo?'소비자 앱에서 신청한 가상 예약을 확인합니다.':'같은 매장 계정에 연결된 예약과 기존 예약을 확인합니다.')+card('일정 조회',state.bookingLoading?notice('예약 일정을 불러오는 중입니다.'):form('booking-filter',field('방문 날짜',input('date','date',state.staffBookingDate||state.bookingDate,'required')),'선택 날짜 조회')+button('전체 예약','booking-all','secondary full'))+card(state.staffBookingDate?'방문 예정 및 완료 · '+state.staffBookingDate:'방문 예정 및 완료',(state.bookingLoading?notice('조회 중'):bookingRows(state.bookings,true))+button('고객 선택','tab:customers','full'));
  if(state.page==='orders'&&!demo)return lead('가공 주문','웹 OS의 지시서 및 실제 연결된 피팅·인도 기록을 조회합니다.')+card('상품 상담 요청',pro.pickupRows(state.livePickups||[]))+orderQueue()+button('주문 새로고침','refresh','secondary full')+button('고객 업무 선택','tab:customers','full');
  if(state.page==='stage'&&demo&&state.detail)return stageScreen();
  if(state.page==='depth-review'){
   if(!state.detail)return lead('TrueDepth 원본 검토',state.selected?'고객 기록 동의를 확인하는 중입니다.':'먼저 고객을 선택하세요.')+button('고객 선택','tab:customers','full');
   const d=state.detail,preview=state.proDepth;
   return lead('TrueDepth 원본 검토',d.customer.name+'님 · 고객 #'+d.customer.id)+card('기존 BVDepth 결과 확인',notice('BVDepth 0.7의 BV1 코드 3개·BF1 코드 1개 및 BV-FIT-1/2 JSON을 각각 원본 형식으로 검토합니다. 자동 PD·얼굴 폭 환산, 처방 또는 서버 저장은 하지 않습니다.')+form('pro-depth',field('원본 JSON 파일','<input type="file" name="depthFile" accept=".json,application/json">')+field('또는 BV1 / BF1 코드·JSON 붙여 넣기','<textarea name="raw" autocomplete="off" spellcheck="false" placeholder="BV1 코드 3개 / BF1 코드 1개 / JSON"></textarea>'),'원본 확인')+(preview?'<div class="line" id="proDepthPreview"><strong>'+text('최근 확인 결과 · '+preview.source)+'</strong><div>'+text(preview.format)+'</div>'+depthPreview(preview)+button('참고 결과 지우기','pro-depth-clear','secondary full')+'</div>':''))+card('안경사 실측',notice('원본 확인은 실측 완료가 아닙니다. 기존 안면 측정 화면에서 교차 확인하고 실측값만 별도로 기록하세요. 고객 변경·화면 이동 시 참고 결과를 지웁니다.')+button('기존 안면 측정 열기','open:/measure.html?customer='+d.customer.id,'full'))+button('고객 업무로 돌아가기','tab:workflow','secondary full');
  }
  if(state.page==='workflow'){   if(!state.detail)return lead('고객 업무',state.selected?'고객의 기록 동의와 업무 원본을 확인하는 중입니다.':'먼저 고객을 선택하세요.')+(state.selected?notice('안전한 조회가 완료되면 업무 정보가 표시됩니다.'):button('고객 선택','tab:customers','full'));
   const d=state.detail,r=M.review(d.previsit,d.selfEvidence),latest=d.visits?.find(x=>x.exam_id&&x.record?.final),steps=M.staffLinks(d.customer.id,latest?.id,null),selectedExam=state.followup?.kind==='exam'?state.sourceRecord:null,journey=!demo&&state.journey?BVCustomerJourney.derive(selectedExam?{...state.journey,visits:[selectedExam,...(state.journey.visits||[]).filter(x=>x.id!==selectedExam.id)]}:state.journey,state.orderChoice||'new',undefined,state.focusPair,selectedExam?.id??null):null;
    if(station)return lead(d.customer.name+'님','검안실 · 고객 #'+d.customer.id+' · '+d.customer.store)+'<section class="card hero"><h2>시력검사 및 굴절검사</h2><p>검안 화면에서 나안·현용·교정시력, 타각·자각, 양안시 및 근용 검사를 기록합니다.</p>'+button('검안 화면 열기','station-exam','full')+'</section>'+staffFaceCard(d)+stationArrivalSource()+card('소비자 사전 문진',r.pre?line('주 용도',P.uses[r.pre.form.use])+line('기존 안경',r.pre.form.glasses?'지참':'미지참')+line('불편',r.pre.form.symptoms.map(x=>P.symptoms[x]).join(' · ')||'미기록')+line('주의 사항',r.pre.form.risk.map(x=>P.risks[x]).join(' · ')||(r.pre.form.riskStatus==='unsure'?'확인 필요':'고객 신고 없음'))+notice('검안 모듈에서 고객 확인 후 최신 사전 문진을 불러옵니다.'):'연결된 문진 없음')+card('자가측정 참고',notice(r.label)+(r.self.map(x=>line(x.description,'원본 #'+x.id)).join('')||'참고 원본 없음')+button('TrueDepth 원본 검토','tab:depth-review','secondary full')+(!demo?button('안경사 안면 실측','open:/measure.html?customer='+d.customer.id,'secondary full'):''))+card('시표 및 검사 기록',button('디지털 시표 · 환자 화면','station-chart','full')+(!demo?button('검안 기록 새로고침','refresh','secondary full'):'')+examRecordRows(d.visits||[],true))+button('검사할 고객 변경','tab:customers','secondary full');
   return lead(d.customer.name+'님','고객 #'+d.customer.id+' · '+d.customer.store)+proQuickCard(d)+staffFaceCard(d)+(!demo?button('업무 정보 새로고침','refresh','secondary full'):'')+(!demo?sourceCard():'')+(!demo&&state.orderMissing?notice('선택한 주문 #'+state.orderMissing+' 원본이 확인되지 않습니다. 다른 주문을 자동 선택하지 않았습니다.'):'')+card('앱에서 미리 입력한 정보',r.pre?badge(r.pre.available?'현재 문진 · 불러오기 가능':d.previsit.consumed?'이미 연결된 문진':'재확인 필요')+line('용도',P.uses[r.pre.form.use])+line('기존 안경',r.pre.form.glasses?'지참':'미지참')+line('불편',r.pre.form.symptoms.map(x=>P.symptoms[x]).join(' · '))+line('주의 사항',r.pre.form.risk.map(x=>P.risks[x]).join(' · ')|| (r.pre.form.riskStatus==='unsure'?'확인 필요':'고객 신고 없음'))+line('원본 #'+r.pre.id,fmt(r.pre.created_at)): '아직 연결된 문진이 없습니다.')+
    card('고객 자가측정 · 시표 참고',notice(r.label)+ (r.self.map(x=>line(x.description,'원본 #'+x.id+' · '+fmt(x.created_at))).join('')||'최근 참고 원본이 없습니다.'))+
    card('TrueDepth 및 안면 측정',notice('기존 BVDepth 원본은 참고 검토용이며 안경사 측정·검안 기록과 분리합니다.')+button('TrueDepth 원본 검토','tab:depth-review','full'))+
    proFrameCard(d)+card('실제 매장 검안',examRecordRows(state.followup?.kind==='exam'&&state.sourceRecord?[state.sourceRecord,...(d.visits||[]).filter(x=>x.id!==state.sourceRecord.id)]:d.visits||[]))+
    (demo?card('매장 가상 실측·검안 기록',(d.demoProfessional||[]).map(x=>line(x.kind,x.kind==='가상 안면 실측'?'PD '+x.pd+'mm · 얼굴 폭 '+x.width+'mm':x.note)).join('')||'가상 단계 진행 전')+demoOrderCard(d.demoOrder)+card('고객 관심 상품',(d.demoFavorites||[]).map(x=>line(x,'소비자 앱에서 선택')).join('')||'관심 상품 없음')+card('CRM',line('고객 분류',d.demoCRM?.segment||'신규')+line('다음 관리',d.demoCRM?.next||'방문 안내')+button('CRM 관리','tab:crm','secondary full')):'')+
    card('고객 업무 흐름',(demo?notice('가상 업무 단계 확인 — 실제 기록이나 처방을 생성하지 않습니다.'):'<p class="muted">기존 검안·가공·피팅 모듈을 같은 고객 정보와 세션으로 엽니다. 주문은 원본 ID가 확인된 경우에만 연결합니다.</p>')+
    (journey?field('진행 건 선택','<select id="journeyOrder"><option value="new">새 업무 / 검안 기준</option>'+journey.orders.map(o=>'<option value="'+esc(o.id)+'" '+(String(state.orderChoice)===String(o.id)?'selected':'')+'>#'+esc(o.id)+' · '+esc(o.frame)+'</option>').join('')+'</select>')+'<div class="list">'+journey.stages.map((x,i)=>x.href?tile((i+1)+'. '+x.label,x.detail,'open:/'+x.href):line((i+1)+'. '+x.label,x.detail+' · 먼저 앞 단계 기록 연결')).join('')+'</div>':demo?'<div class="row"><strong>'+d.demoStage+' / 7 완료</strong></div><div class="journey-progress"><i style="width:'+Math.round(100*d.demoStage/7)+'%"></i></div><div class="list">'+steps.map(([n,path],i)=>i===d.demoStage?tile(n,'현재 단계 · 입력 및 확인','advance:'+i):line(n,i<d.demoStage?'가상 확인 완료':'앞 단계 완료 후 진행')).join('')+'</div>':notice('업무 원본 연결을 조회할 수 없습니다. 기존 고객 이력에서 진행하세요.')+button('고객 이력 열기','open:/profile.html?id='+d.customer.id,'full')))+button('고객 견적서','open:/quote.html?customer='+d.customer.id,'secondary full')+button('고객 앱 초대','tab:invite','secondary full')+button('고객 다시 선택','tab:customers','secondary full');
  }
  if(state.page==='invite')return lead('고객 앱 연결','본인 확인과 기록 동의를 완료한 고객에게만 계정을 발급합니다.')+(state.detail?card(state.detail.customer.name+'님',notice('새 초대 발급은 기존 고객 계정 세션을 종료합니다. 확인 후 진행하세요.')+button('일회용 초대 발급','issue-invite','full')+(state.invite?line(state.invite.username,state.invite.code)+'<p>유효기간 '+text(state.invite.expiresMinutes)+'분</p>':'')):button('고객 선택','tab:customers','full'));
  if(state.page==='care')return lead('사후관리','고객이 보낸 착용 후기 및 상담을 확인합니다.')+(demo?card('A/S 상담',caseRows(mock.operations().cases,true)):card('A/S 상담',state.liveCare?liveCases(state.liveCare.cases,true):'불러오는 중')+card('7일째 착용 확인',state.liveCare?careRows(state.liveCare.aftercare,true):'불러오는 중'))+card('착용 후기',state.inbox.length?state.inbox.map(x=>line(x.name+' · '+x.issue,fmt(x.created_at)+(x.seen_at?' · 확인 완료':' · 확인 대기'))+(x.seen_at?'':button('확인 처리','seen:'+x.id,'secondary full'))+(!demo?followupButton(x,'pair',x.pair_id,'후기 고객 이력'):'')).join(''):'받은 후기가 없습니다.')+card('안경별 후속 관리',button('고객 선택 후 이력 보기','tab:customers','full'));
  return '';
 }
 function stageScreen(){
  const d=state.detail,n=d.demoStage,steps=M.staffLinks(d.customer.id,null,null),check=label=>field(label,'<input type="checkbox" name="confirmed" required>');let body='';
  if(n===0)body=notice('소비자 사전 문진은 이미 연결되어 있습니다. 문진 재입력 없이 변경 사항만 확인합니다.')+check('가상 고객 본인 확인 및 기록 동의 확인');
  if(n===1)body=notice('연결된 자가측정값은 참고만 합니다. 아래 가상 매장 실측값은 별도 기록됩니다.')+field('가상 매장 PD (mm)',input('pd','number','64','step="0.1" min="30" max="100" required'))+field('가상 매장 얼굴 폭 (mm)',input('width','number','142','step="0.1" min="70" max="250" required'));
  if(n===2)body=notice('실제 검안·처방은 기존 웹 OS 검안 모듈로 진행합니다. 데모는 검안 완료 상태만 기록합니다.')+check('가상 검안 완료 확인');
  if(n===3)body=notice('가상 제품 및 렌즈 선택 · 실제 주문이나 결제는 생성하지 않습니다.')+field('프레임',select('sku',{'DEMO-01':'가상 클래식 프레임','DEMO-02':'가상 디자인 프레임','DEMO-03':'가상 아틀리에 프레임'},d.demoFavorites?.[0]||'DEMO-01'))+field('사이즈',select('size',{S:'S',M:'M',L:'L','맞춤':'맞춤'},'M'))+field('렌즈',select('lens',{'단초점':'단초점','누진':'누진','렌즈 상담':'렌즈 상담'},'단초점'));
  if(n===4)body=demoOrderCard(d.demoOrder)+field('피팅 상태',select('fit',{'피팅 완료':'피팅 완료','추가 조정 필요':'추가 조정 필요'},'피팅 완료'));
  if(n===5)body=demoOrderCard(d.demoOrder)+notice('인도 완료 후 소비자 앱 내 안경 기록에 나타납니다.')+check('가상 안경 인도 완료 확인');
  if(n===6)body=notice('소비자가 내 안경에서 불편을 입력하면 매장 사후관리로 전달됩니다.')+check('후속 관리 안내 확인');
  return lead(steps[n]?.[0]||'가상 업무 완료',d.customer.name+' · 시연 단계 '+Math.min(n+1,7)+'/7')+(n<7?card('가상 업무 입력',form('stage',body,'가상 단계 완료')):notice('전체 가상 고객 업무 완료',true))+button('업무 목록으로','tab:workflow','secondary full');
 }
 function arrivalsNow(){return station&&signed()&&state.staff.permission==='optical'&&state.stationArrivalDate===stationToday()?M.stationArrivals(state.bookings,state.list,state.stationArrivalDate,state.staff.store):[]}
 function stationNewCard(){
  const day=stationToday(),ready=state.stationArrivalDate===day,rows=ready?M.stationNewCustomers(state.list,day):[];
  return card('오늘 신규 등록 고객',notice('같은 매장의 오늘 등록 기록입니다. 방문 확인 및 검안 완료 여부는 별도입니다.')+(ready?(rows.length?'<div class="list">'+rows.map(x=>tile(x.name,'등록 '+fmt(x.created_at)+' · 고객 #'+x.id,'choose:'+x.id)).join('')+'</div>':'<p class="muted">오늘 새로 등록한 고객이 없습니다.</p>'):'<p class="muted">매장 고객 목록을 새로 확인하세요.</p>')+button('등록 고객 새로고침','refresh-station-arrivals','secondary full'));
 }
 function stationArrivalCard(){
  const day=stationToday(),ready=state.stationArrivalDate===day,rows=ready?arrivalsNow():[];
  return card('오늘 방문 확인 고객 · '+day,notice('PRO에서 방문 처리한 고객입니다. 검안 대기 또는 완료 상태를 의미하지 않습니다.')+(ready?(rows.length?'<div class="list">'+rows.map(x=>tile(x.name,x.time+' · '+(x.purpose||'방문 상담')+' · 예약 #'+x.bookingId,'station-arrival:'+x.bookingId+':'+x.customerId)).join('')+'</div>':'<p id="stationArrivalStatus" class="muted">오늘 방문 확인된 연결 고객이 없습니다.</p>'):'<p id="stationArrivalStatus" class="muted">오늘 방문 목록을 새로 확인하세요.</p>')+button('방문 고객 새로고침','refresh-station-arrivals','secondary full'));
 }
 function stationArrivalSource(){
  const x=state.sourceRecord;
  return state.followup?.kind==='booking'&&x?card('선택한 방문 원본',line('방문 예약 #'+x.id,[x.date,x.time,x.purpose,x.status].filter(Boolean).join(' · '))):'';
 }
 function customerRows(){const query=state.search.trim();if(state.page==='home'&&!query)return '<p class="muted">이름이나 전화번호 끝자리로 기존 고객을 찾으세요.</p>';const digits=query.replace(/[^0-9]/g,''),phoneQuery=/^[0-9\s-]+$/.test(query)?digits.slice(-4):null;const a=(state.list||[]).filter(x=>!query||String(x.name).includes(query)||phoneQuery&&String(x.tail).includes(phoneQuery));return a.map(x=>tile(x.name,'전화 끝 '+(x.tail||'미기록')+' · #'+x.id,'choose:'+x.id)).join('')||'<p class="muted">조회된 고객이 없습니다.</p>'}
 function handoffItems(){const q=state.handoffs;return q?.date===stationToday()&&q.store===state.staff?.store?q.items:[]}
 function handoffBooking(){const b=state.followup?.kind==='booking'&&state.sourceRecord;return b&&b.date===stationToday()&&b.status==='매장 방문'?M.id(b.id):null}
 function handoffCard(){
  const q=state.handoffs,valid=q?.date===stationToday()&&q.store===state.staff?.store,rows=handoffItems(),wait=rows.filter(x=>x.status==='waiting');
  const items=(station?wait:rows).map(x=>station?tile(x.name+' · 검안 전달 대기','고객 #'+x.customerId+' · 전달 #'+x.id+(x.bookingId?' · 예약 #'+x.bookingId:''),'handoff-receive:'+x.id+':'+x.customerId):line(x.name+' · '+(x.status==='waiting'?'검안 전달 대기':'검안실에서 인계 확인'),'고객 #'+x.customerId+' · 전달 #'+x.id)+(x.status==='waiting'?button('전달 취소','handoff-cancel:'+x.id+':'+x.customerId,'secondary'):'')).join('');
  return '<div id="handoffQueue">'+card('검안 전달 대기 · '+stationToday(),notice(demo?'가상 인계입니다. 실제 고객이나 검안 기록은 변경하지 않습니다.':'직원이 전달한 요청만 표시합니다. 인계 확인은 검안 완료가 아닙니다.')+(valid?(items||'<p class="muted">'+(station?'검안 대기 요청이 없습니다.':'오늘 전달된 요청이 없습니다.')+'</p>'):'<p class="muted">검안 전달 목록 확인 중 또는 조회 실패</p>')+(q?.truncated?notice('최신 최대 100건 · 목록이 일부 표시됩니다.'): '')+button('검안 전달 목록 새로고침','handoff-refresh','secondary full'))+'</div>';
 }
 function staffFaceCard(d){
  const draft=state.faceDraft?.customerId===d.customer.id?state.faceDraft:null,saved=state.faceReference?.customerId===d.customer.id?state.faceReference.reference:null,r=draft?.record||saved?.record;
  const mm=x=>Number.isFinite(x)?x.toFixed(1)+' mm':'미측정';
  return card('안면 측정 · 공통 참고값',r?(line('얼굴 폭',mm(r.widthMm))+line('PD 참고',mm(r.pdMm))+line('왼쪽 눈꼬리–귀 / 오른쪽',mm(r.leftMm)+' / '+mm(r.rightMm))+(r.format==='BV-FACE-REF-2'?line('중앙점 기준 화면 좌·우 폭',mm(r.imageLeftMm)+' / '+mm(r.imageRightMm))+line('코 폭 사진 참고',mm(r.noseWidthMm)):'')+line('프런트 규격 참고',sharedFaceGroup(r)?sharedFaceGroup(r).front+' / '+sharedFaceGroup(r).size:'등록 범위 밖 · 실착 확인')+line('측정 방식',(r.method==='ruler'?'사진 속 자':'홍채 가정')+' · '+(r.basis==='marked'?'직접 표시':'자동 윤곽'))+notice(draft?'아직 저장하지 않은 사진 참고값입니다.':('최근 공유 참고값 · '+fmt(saved.created_at)))):notice(state.faceReadFailed?'공유 값 조회 실패 · 업무 정보 새로고침으로 다시 확인하세요.':'정면 사진으로 얼굴 폭을 측정합니다. 좌우 측면은 필요할 때만 추가하세요.')+
   (draft?button('이 고객에게 참고값 저장','save-face-reference','full')+button('임시 참고값 지우기','discard-face-reference','secondary full'):'')+
   button('얼굴 촬영·측정','face-camera',station?'full':'secondary full')+notice('사진은 전송하지 않습니다. 사진 참고값은 제작·검안 확정값과 별개입니다.'));
 }
 function proQuickCard(d){
  const booking=handoffBooking(),row=handoffItems().find(x=>x.customerId===d.customer.id&&x.bookingId===booking);
  return card('지금 할 업무',line('선택 고객',d.customer.name+' · 고객 #'+d.customer.id)+(booking?line('오늘 방문 예약','#'+booking):'')+
   (row?line('검안 요청',row.status==='waiting'?'검안실에 전달됨 · 대기 중':'검안실에서 인계 확인됨')+(row.status==='waiting'?button('전달 취소','handoff-cancel:'+row.id+':'+row.customerId,'secondary full'):''):button('검안실로 전달','handoff-send','full'))+
   (!demo?button('안경사 안면 실측','open:/measure.html?customer='+d.customer.id,'secondary full'):'')+button('검안실 EXAM 열기','open-station','secondary full'));
 }
 let handoffEpoch=0;
 async function loadHandoffs(updateOnly=false){
  if(customer||!signed()||state.staff?.permission!=='optical'||!['home','workflow'].includes(state.page))return false;
  const epoch=++handoffEpoch,key=staffKey(state.staff),page=state.page,st=station,day=stationToday();
  const current=()=>epoch===handoffEpoch&&!customer&&station===st&&state.page===page&&staffKey(state.staff)===key&&stationToday()===day;
  try{const r=await request(paths.examHandoffs);if(!current())return false;
   if(r?.ok!==true||r.store!==state.staff.store||r.date!==day||!Array.isArray(r.items)||r.items.length>100||typeof r.truncated!=='boolean'||r.items.some(x=>!Number.isInteger(x.id)||x.id<1||!Number.isInteger(x.customerId)||x.customerId<1||(x.bookingId!==null&&(!Number.isInteger(x.bookingId)||x.bookingId<1))||typeof x.name!=='string'||!['waiting','received'].includes(x.status)))throw Error('검안 전달 원본을 확인하세요.');
   state.handoffs=r;
  }catch(e){if(!current())return false;if(e.status===401||e.status===403){clearStaffView();state.staff=null;render();return false}state.handoffs=null}
  if(updateOnly&&current()&&$('handoffQueue'))$('handoffQueue').outerHTML=handoffCard();
  return current()&&state.handoffs!==null;
 }
 const staffKey=u=>u?JSON.stringify([u.username,u.store,u.permission,u.role]):'';
 function clearResume(all=false){try{if(all){sessionStorage.removeItem(FACE_CONTEXT);sessionStorage.removeItem(FACE_REF);sessionStorage.removeItem(M.resumeKeyFor(false));sessionStorage.removeItem(M.resumeKeyFor(true))}else sessionStorage.removeItem(M.resumeKeyFor(station))}catch{}}
 function proReturnHint(){if(demo||!station||!signed())return null;try{return M.readResume(sessionStorage.getItem(M.resumeKeyFor(false)),staffKey(state.staff))}catch{return null}}
 function proReturnControl(){return proReturnHint()?button('매장 업무로 돌아가기','return-pro','secondary full'):''}

 function rememberResume(){if(demo||customer||!signed())return;const r=M.makeResume({scope:staffKey(state.staff),page:state.page==='depth-review'?'workflow':state.page,customer:state.selected,order:state.orderChoice,followup:state.followup});try{if(r)sessionStorage.setItem(M.resumeKeyFor(station),JSON.stringify(r));else clearResume()}catch{}}
 async function resumeOnEntry(){
  if(demo||customer)return false;
  const requested=q.get('resume')==='1'||performance.getEntriesByType('navigation')[0]?.type==='back_forward';
  let facePacket=null;try{if(q.get('faceRef')==='1'){facePacket=JSON.parse(sessionStorage.getItem(FACE_REF)||'null');const context=JSON.parse(sessionStorage.getItem(FACE_CONTEXT)||'null');if(JSON.stringify(context)!==JSON.stringify(facePacket?.context))facePacket=null;}sessionStorage.removeItem(FACE_CONTEXT);sessionStorage.removeItem(FACE_REF);}catch{facePacket=null}
  if(q.has('resume')||q.has('faceRef')){const url=new URL(location.href);url.searchParams.delete('resume');url.searchParams.delete('faceRef');history.replaceState(null,'',url.href)}
  let raw=null;try{if(requested)raw=sessionStorage.getItem(M.resumeKeyFor(station))}catch{}clearResume();
  const hint=M.readResume(raw,staffKey(state.staff));if(!hint||!signed())return false;
  if(hint.page==='workflow'){if(state.staff.permission!=='optical')return false;state.selected=hint.customer;state.orderChoice=hint.order;state.followup=hint.followup;state.focusPair=null}
  await goto(hint.page);
  if(facePacket&&hint.page==='workflow'&&state.detail?.customer.id===hint.customer&&state.selected===hint.customer&&facePacket.context?.id===hint.customer&&facePacket.context.scope===staffKey(state.staff)&&facePacket.context.role===(station?'exam':'store')&&Date.now()-facePacket.at>=0&&Date.now()-facePacket.at<=300000){try{state.faceDraft={customerId:hint.customer,record:M.normalizeFaceRef(facePacket.record),requestId:M.uuid()};render();status('사진 참고값을 가져왔습니다. 고객을 확인하고 저장하세요.')}catch{status('사진 참고값을 확인할 수 없습니다.')}}
  return true;
 }
 function clearStaffView(keepSelection=false){
  handoffEpoch++;Object.assign(state,{faceReference:null,faceDraft:null,faceReadFailed:false,handoffs:null,proMatch:null,registrationPolicy:null,proExamToday:null,proExamError:false,stationArrivalDate:null,list:[],inbox:[],bookings:[],staffBookingDate:null,deskBookings:null,detail:null,journey:null,invite:null,sourceRecord:null,liveStock:null,liveOrders:null,liveCare:null,liveCRM:null,livePickups:null,proOverview:null,proDepth:null});
  if(!keepSelection)Object.assign(state,{selected:null,orderChoice:'new',orderMissing:null,followup:null,focusPair:null,proDate:null,search:''});
 }
 async function refreshSelected(){
  const id=state.selected,key=staffKey(state.staff);
  if(customer||!id||state.staff?.permission!=='optical')return;
  const current=()=>!customer&&state.selected===id&&staffKey(state.staff)===key;
  state.faceReference=null;state.faceReadFailed=false;if(state.faceDraft?.customerId!==id)state.faceDraft=null;
  state.proDepth=null;state.proMatch=null;state.detail=null;state.journey=null;state.invite=null;state.sourceRecord=null;render();
  try{
   const d=await request(M.visitPath(id));if(!current())return;
   if(d.customer?.id!==id||d.customer?.store!==state.staff.store)throw Error('고객과 매장 원본이 일치하지 않습니다.');
   let journey=null;
   if(!demo){try{const j=await request(M.visitPath(id)+'/eyewear');if(j.customer?.id!==id)throw Error('고객 업무 원본 확인 필요');journey=j}catch(e){if([401,403,409].includes(e.status))throw e;}}
   if(!current())return;
   let source=null;
   if(state.followup&&deskSource(state.followup.kind)){
    const f=state.followup,r=await request(paths.proEntry+'?'+new URLSearchParams({kind:f.kind,id:f.id,customerId:id}));
    if(r.kind!==f.kind||r.customerId!==id||r.record?.id!==f.id)throw Error('선택한 업무 원본을 확인할 수 없습니다.');source=r.record;
   }
   if(!current())return;
   if(!demo){try{const f=await request(FACE_PATH+'?customerId='+id);if(!current())return;if(f.customerId!==id)throw Error('고객 참고값 확인');state.faceReference={customerId:id,reference:f.reference?{...f.reference,record:M.normalizeFaceRef(f.reference.record)}:null}}catch(e){if(!current())return;if([401,403,409].includes(e.status))throw e;state.faceReadFailed=true}}
   if(!current())return;
   state.detail=d;state.journey=journey;state.sourceRecord=source;state.orderMissing=null;
   if(state.followup){const f=state.followup,kind=deskSource(f.kind)?'pair':f.kind,ref=deskSource(f.kind)?(f.kind==='pickup'?source?.mobile_pair_id:null):f.id;const focus=journey&&ref?BVCustomerJourney.followupSelection(journey,kind,ref):{order:'new',pair:null};const linked=f.kind==='quote'?BVCustomerJourney.quoteOrders(journey,source?.id):[];state.orderChoice=linked.some(o=>o.id===Number(state.orderChoice))?Number(state.orderChoice):focus.order;state.focusPair=focus.pair}
   else if(journey&&state.orderChoice===null)state.orderChoice=BVCustomerJourney.derive(journey).order?.id||'new';
   else if(journey&&state.orderChoice!=='new'&&!journey.orders.some(o=>String(o.id)===String(state.orderChoice))){state.orderMissing=state.orderChoice;state.orderChoice='new'}
   render();
  }catch(e){if(current()){state.selected=null;state.detail=null;state.journey=null;state.invite=null;state.sourceRecord=null;state.orderChoice='new';state.followup=null;state.focusPair=null;render();status(e.message)}}
 }
 async function pull(){
  if(customer){try{const next=await request(paths.me);if(customerScope(state.profile)!==customerScope(next)){retry.clear();closeChartIfOpen();Object.assign(state,{shop:null,chart:null,depth:null,scanRef:null})}drafts.setScope(customerScope(next));state.profile=next;state.syncProblem=false}catch(e){if(!demo&&e.status===0){state.syncProblem=true;status(e.message)}else{state.profile=null;state.syncProblem=false;retry.clear();drafts.setScope(null);closeChartIfOpen();Object.assign(state,{shop:null,chart:null,depth:null,scanRef:null});if(e.status!==401&&!demo)status(e.message)}}}
  else {
   let r;try{r=await request(paths.staffMe)}catch(e){clearStaffView();state.staff=null;state.syncProblem=true;status('매장 권한을 확인할 수 없습니다. 연결 후 다시 확인하세요.');return}
   const next=r.authOn&&r.user?.role==='store'?r.user:null;
   if(!next||staffKey(state.staff)!==staffKey(next)){clearStaffView();retry.clear()}
   state.staff=next;state.syncProblem=false;
   if(!r.authOn&&!demo)status('인증이 켜진 격리 OS가 필요합니다.');
   if(next?.permission==='optical'){
    try{const stationDate=station?stationToday():null,bookingDate=stationDate||(state.page==='bookings'?state.staffBookingDate:null);
     const [customers,inbox,bookings]=await Promise.all([request(paths.staffCustomerList),request(paths.inbox),request((demo?paths.booking+'?store='+encodeURIComponent(next.store):paths.staffReservations)+(bookingDate?(demo?'&':'?')+'date='+encodeURIComponent(bookingDate):''))]);
     if(customer||staffKey(state.staff)!==staffKey(next))return;
     if(stationDate&&customers.store!==next.store)throw Error('매장 고객 목록 원본을 확인하세요.');
     Object.assign(state,{list:customers.customers,inbox:inbox.items,bookings:bookings.bookings||[],stationArrivalDate:stationDate});if(['home','workflow'].includes(state.page))await loadHandoffs();
    }catch(e){if(staffKey(state.staff)!==staffKey(next))return;clearStaffView();if(e.status===401||e.status===403){state.staff=null;retry.clear()}status(e.message)}
   }
  }
 }
 async function loadPage(){
  try{if(!customer&&!station&&state.page==='register'){
    if(!signed()||state.staff?.permission!=='optical')throw Error('매장 검안 담당 계정으로 로그인하세요.');
    const key=staffKey(state.staff),p=await request(paths.proRegister);
    if(!signed()||state.page!=='register'||staffKey(state.staff)!==key)return;
    if(p?.ok!==true||p.store!==state.staff.store||typeof p.version!=='string'||typeof p.requiredText!=='string'||typeof p.marketingText!=='string')throw Error('동의 문구 원본을 확인하지 못했습니다.');
    state.registrationPolicy=p;render();return;
   }if(liveCustomerPage()){state.customerLoading=true;render();try{await pull()}finally{state.customerLoading=false;render()}}if(!customer&&state.page==='bookings'){state.bookingLoading=true;state.bookings=[];render();try{await pull()}finally{state.bookingLoading=false;render()}return;}if(!customer&&state.page==='orders'){
   state.liveOrders=null;state.livePickups=null;render();await pull();if(!signed()||state.staff.permission!=='optical'){render();return}const key=staffKey(state.staff);
   const [pickups,orders]=await Promise.all([request(paths.staffPickups),request(paths.workorders)]);if(!customer&&state.page==='orders'&&staffKey(state.staff)===key){state.livePickups=pickups.pickups;state.liveOrders=orders.items;render()}return;
  }if(!customer&&!demo&&['care','crm'].includes(state.page)){
   const page=state.page;state[page==='care'?'liveCare':'liveCRM']=null;if(page==='care')state.inbox=[];render();await pull();
   if(!signed()||state.staff.permission!=='optical'){render();return}const key=staffKey(state.staff);
   const data=await request(page==='care'?paths.care:paths.crm);if(!customer&&state.page===page&&staffKey(state.staff)===key){state[page==='care'?'liveCare':'liveCRM']=data;render()}return;
  }if(!customer&&!demo&&['workflow','invite','depth-review'].includes(state.page)){await pull();if(signed()&&state.staff.permission==='optical'&&state.selected)await refreshSelected();else render();return}if((['catalog','favorites','recommend','quotes','pickup'].includes(state.page)||demo&&state.page==='booking')&&!state.catalog){state.catalog=await request(paths.catalog);if(customer){try{state.trend=await request('/api/trend')}catch{state.trend=null}}render()}else if(!customer&&signed()&&!demo&&state.page==='inventory'){state.liveStock=(await request(paths.inventory+'?store='+encodeURIComponent(state.staff.store))).items;render()}else if(!customer&&signed()&&state.page==='orders'&&state.staff.permission==='optical'){state.livePickups=(await request(paths.staffPickups)).pickups;if(!demo)state.liveOrders=(await request(paths.workorders)).items;render()}else if(!customer&&signed()&&!demo&&state.staff.permission==='optical'&&state.page==='crm'){state.liveCRM=await request(paths.crm);render()}else if(!customer&&signed()&&['home','customers','care','bookings'].includes(state.page)){await pull();if(!demo&&state.page==='care')state.liveCare=await request(paths.care);render()}if(!customer&&signed()&&!station&&['home','desk','supply','finance','notices','ops'].includes(state.page))await pro.load()}catch(e){status(e.message)}
 }
 function depthPreview(result){
  const v=result.values;
  if(result.format==='BV1')return line('동공 간격 참고 중앙값',v.medianGapMM.toFixed(1)+' mm')+line('3회 간격 변동',v.gapRangeMM.toFixed(1)+' mm')+line('촬영 거리 차이',v.distanceRangeMM+' mm')+(result.duplicate?notice('동일한 측정 코드가 포함되어 있습니다. 독립된 3회 실측인지 재확인하세요.'):'')+notice('주시 조건이 달라 원거리 PD 또는 정확도 판정에 사용할 수 없습니다.')+'<pre>'+esc(JSON.stringify({values:v},null,2))+'</pre>';
  if(result.format==='BF1')return line('8 mm 아래 단면',v.width8MM.toFixed(1)+' mm · 중앙 돌출 '+v.relief8MM.toFixed(1)+' mm')+line('14 mm 아래 단면',v.width14MM.toFixed(1)+' mm · 중앙 돌출 '+v.relief14MM.toFixed(1)+' mm')+notice('단면 안면 형상 참고이며 안경사 얼굴 폭 실측값이 아닙니다.')+'<pre>'+esc(JSON.stringify({values:v},null,2))+'</pre>';
  return '<pre>'+esc(JSON.stringify({values:v,landmarks:result.landmarks},null,2))+'</pre>';
 }
 async function readDepthForm(d){const file=d.get('depthFile'),hasFile=!!file&&typeof file.text==='function'&&file.size>0,pasted=String(d.get('raw')??'');if(hasFile&&pasted.trim())throw Error('파일 또는 붙여 넣기 중 하나만 선택하세요.');if(hasFile&&file.size>M.depthInputMax)throw Error('BVDepth JSON 크기는 256KB 이하로 제한합니다.');return {...M.depthReviewText(hasFile?await file.text():pasted),source:hasFile?'원본 파일':'붙여넣기'}}
 function readNull(v){return v===''?null:Number(v)}
 async function handleForm(f){
  const d=new FormData(f),v=k=>String(d.get(k)??''),kind=f.dataset.form;
  if(kind==='login'){await request(customer?paths.login:paths.staffLogin,customer?{username:v('username').trim(),password:v('password')}:{username:v('username').trim(),pass:v('password')});await pull();state.page='home';render();status(signed()?'로그인 완료':'매장 계정인지 확인하세요.');if(!customer&&signed()&&!station)await pro.load();return}
  if(kind==='activate'){await request(paths.activate,{username:v('username').trim(),code:v('code').trim(),password:v('password')});f.reset();status('활성화 완료 · 로그인하세요.');return}
  if(customer&&((kind==='shop-quick-match'&&state.page==='recommend')||(kind==='shop-quote'&&state.page==='quotes'))){await shop.handle(kind,d);drafts.clear(kind);render();return}
  if(!signed())throw Error('로그인이 필요합니다.');
   if(kind==='workorder-progress'){
    if(customer||station||state.page!=='orders'||state.staff?.permission!=='optical'||!d.has('confirmed'))throw Error('실제 작업 확인 및 매장 계정이 필요합니다.');
    const customerId=M.id(v('customerId')),orderId=M.id(v('orderId')),from=v('from'),to=v('to'),x=state.liveOrders?.find(o=>o.id===orderId&&o.customer_id===customerId);
    if(!x||x.status!==from||M.orderNext(x)!==to)throw Error('현재 주문 상태를 다시 확인하세요.');
    const key=staffKey(state.staff),r=await request(paths.workorderProgress,{customerId,orderId,from,to,confirmed:true});
    if(customer||state.page!=='orders'||staffKey(state.staff)!==key||r?.orderId!==orderId||r.status!==to)throw Error('가공 기록 결과를 다시 조회하세요.');
    await loadPage();status((demo?'가상 ':'')+to+' 기록 완료');return;
   }
   if(kind==='pro-frame-match'){
     if(customer||station||state.page!=='workflow'||state.staff?.permission!=='optical'||state.detail?.customer.id!==state.selected)throw Error('매장 담당 계정과 고객을 확인하세요.');
     const customerId=state.selected,key=staffKey(state.staff),inputs={face:Number(v('face')),temple:Number(v('temple')),pd:Number(v('pd'))};
     state.proMatch=null;$('proMatchResult')?.remove();const result=await request(paths.proFrameMatch,{customerId,...inputs});
     if(customer||station||state.page!=='workflow'||state.selected!==customerId||state.detail?.customer.id!==customerId||staffKey(state.staff)!==key)throw Error('고객 또는 담당 매장 계정이 변경되었습니다.');
     if(result?.ok!==true||result.customerId!==customerId||result.store!==state.staff.store||result.reference!==true||!Array.isArray(result.items))throw Error('테 후보 원본을 확인하지 못했습니다.');
     state.proMatch={customerId,inputs,result};render();status('참고 테 후보 조회 완료');return;
    }
    if(kind==='pro-register'){
    if(customer||station||state.page!=='register'||state.staff?.permission!=='optical'||!state.registrationPolicy||!d.has('required'))throw Error('고객의 기록 동의와 담당 매장 계정을 확인하세요.');
    const key=staffKey(state.staff),p=state.registrationPolicy,r=await request(paths.proRegister,{name:v('name').trim(),phone:v('phone').trim(),required:true,marketing:d.has('marketing'),version:p.version});
    if(!signed()||state.page!=='register'||staffKey(state.staff)!==key||r?.ok!==true||r.store!==state.staff.store)throw Error('등록 결과를 확인하세요. 기존 고객 검색으로 확인할 수 있습니다.');
    const id=M.id(r.customerId);M.id(r.consentId);f.reset();state.registrationPolicy=null;
    state.selected=id;state.detail=null;state.journey=null;state.invite=null;state.sourceRecord=null;state.followup=null;state.focusPair=null;state.orderChoice='new';state.search='';
    if(demo){await pull();if(staffKey(state.staff)!==key)throw Error('매장 계정을 확인하세요.');await refreshSelected();if(state.detail)await goto('workflow')}
    else await goto('workflow');
    status(state.detail?.customer.id===id?(demo?'가상 고객 등록 완료':'신규 고객 등록 및 동의 기록 완료'):'등록 결과는 고객 검색에서 확인하세요.');return;
   }
   if(customer&&await shop.handle(kind,d)){if(['shop-match','shop-quote'].includes(kind)){drafts.clear(kind);render()}return;}
  if(!customer&&await pro.handle(kind,d))return;
  if(kind==='intake'){const b=P.normalize({format:P.format,age:readNull(v('age')),use:v('use'),glasses:v('glasses')==='yes',symptoms:d.getAll('symptoms'),risk:d.getAll('risk'),riskStatus:v('riskStatus')});await submit('intake',{form:b},paths.intake);await pull();render();status('문진 전송 완료 · 매장 검안에서 불러올 수 있습니다.')}
  if(kind==='face'){const e=S.normalize({format:S.format,kind:'face',method:v('method'),pdMm:readNull(v('pdMm')),faceWidthMm:readNull(v('faceWidthMm'))});await submit('face',{evidence:e},paths.evidence);await pull();render();status('자가 참고 원본 전송 완료.')}
  if(kind==='depth'){if(!customer||state.page!=='measurement')throw Error('소비자 계정에서 확인하세요.');const scope=customerScope(state.profile);state.depth=null;$('consumerDepthPreview')?.remove();const result=await readDepthForm(d);if(!customer||state.page!=='measurement'||scope!==customerScope(state.profile)||!signed())throw Error('소비자 계정을 다시 확인하세요.');state.depth=result;render();status('BVDepth 참고 원본 확인 완료. 서버에 전송하지 않았습니다.')}
  if(kind==='pro-depth'){
   if(customer||state.page!=='depth-review'||state.staff?.permission!=='optical'||!state.detail||state.detail.customer.id!==state.selected)throw Error('검안 담당 계정과 고객을 확인하세요.');
   const id=state.selected,key=staffKey(state.staff);state.proDepth=null;$('proDepthPreview')?.remove();const result=await readDepthForm(d);
   await pull();if(!customer&&state.selected===id&&staffKey(state.staff)===key)await refreshSelected();
   if(customer||state.page!=='depth-review'||state.selected!==id||staffKey(state.staff)!==key||state.detail?.customer.id!==id)throw Error('고객과 기록 동의를 다시 확인하세요.');
   state.proDepth=result;render();status('BVDepth 참고 원본 확인 완료. 서버에 전송하지 않았습니다.');return;
  }
  if(kind==='feedback'){await submit('feedback:'+v('pair'),{pair:M.id(v('pair')),issue:v('issue')},paths.feedback);await pull();render();status('매장에 착용 상태를 보냈습니다.')}
  if(kind==='case'&&demo&&customer){const x=mock.createCase(v('pair'),v('reason'));drafts.clear('case');await pull();render();status('가상 A/S 접수 완료 #'+x.id);return}
   if(kind==='case'&&!demo&&customer){const r=await submit('case',{pair:M.id(v('pair')),reason:v('reason')},paths.customerAS);await pull();render();status('A/S 접수 완료 #'+r.id);return}
   if(kind==='care-response'&&!demo&&customer){await request(paths.aftercareResponse,{id:M.id(v('id')),comfort:v('comfort'),issues:d.getAll('issue')});await pull();render();status('착용 확인을 매장에 보냈습니다.');return}
   if(kind==='case-close'&&!demo&&!customer){await request(paths.asProgress,{id:M.id(v('id')),stage:'완료',cause:v('cause'),action:v('action')});await loadPage();status('A/S 종결 완료');return}
   if(kind==='care-judge'&&!demo&&!customer){await request(paths.careJudge,{id:M.id(v('id')),judge:v('judge')});await loadPage();status('착용 확인 판별 저장 완료');return}
   if(kind==='crm-segment'&&!demo&&!customer){await request(paths.crmSegment,{customerId:M.id(v('id')),segment:v('segment')});await loadPage();status('고객 분류 저장 완료');return}
   if(kind==='crm-contact'&&!demo&&!customer){await request(paths.crmContact,{customerId:M.id(v('id')),reason:v('reason'),how:v('how'),result:v('result')});await loadPage();status('실제 연락 기록 저장 완료');return}
  if(kind==='settings'&&demo&&customer){const p=d.getAll('pref');mock.settings({reminder:p.includes('reminder'),productNews:p.includes('productNews')});await pull();render();status('가상 알림 설정 저장 완료');return}
  if(kind==='stock'&&demo&&!customer){const [sku,size]=v('item').split('|'),delta=Number(v('delta'));mock.adjustStock(sku,size,delta,delta===1?'가상 입고':'가상 재고 조정');render();status('가상 재고 반영 완료');return}
  if(kind==='crm'&&demo&&!customer){mock.crmUpdate(v('segment'),v('next'));if(state.selected)state.detail=await request(M.visitPath(state.selected));render();status('가상 CRM 저장 완료');return}
  if(kind==='booking-filter'&&!customer){state.staffBookingDate=v('date');state.bookingLoading=true;state.bookings=[];render();try{await pull()}finally{state.bookingLoading=false;render()}if(state.staffBookingDate===v('date')&&signed()&&!state.syncProblem)status('일정 조회 완료 · '+state.staffBookingDate);return}
  if(kind==='booking'){state.bookingDate=v('date');const r=demo?await request(paths.booking,{store:v('store'),date:v('date'),time:v('time'),name:state.profile.customer.name,phone:v('phone'),purpose:v('purpose')}):await submit('reservation',{date:v('date'),time:v('time'),purpose:v('purpose')},paths.reservations);drafts.clear('booking');await pull();render();status('예약 접수 #'+(r.booking?.id||'확인')+' · '+v('date')+' '+v('time'))}
  if(kind==='stage'&&demo&&!customer&&state.detail){const n=state.detail.demoStage,result=mock.advance(n,{confirmed:d.has('confirmed'),pd:v('pd'),width:v('width'),sku:v('sku'),size:v('size'),lens:v('lens'),fit:v('fit')},state.selected);state.detail=await request(M.visitPath(state.selected));goto('workflow');status(result.stage===n?'가상 피팅 조정 필요 · 다시 진행하세요.':'가상 단계 확인 완료 · 실제 기록 저장 안 됨');return}
  if(kind==='chart'){const step=v('step');if(!S.steps.includes(step))throw Error('시표 항목을 확인하세요.');if(demo){state.chart=S.normalize({format:S.format,kind:'chart',run:{format:BVChart.format,strategy:BVChart.strategy,id:M.uuid(),step,type:'E',calibration:{widthMm:60,heightMm:60,distanceCm:40,dpr:3,luminance:null},trials:[{n:1,level:10,direction:'up',response:'up',elapsedMs:1000},{n:2,level:10,direction:'left',response:'unsure',elapsedMs:2000}],ended:'completed'}});render();return}state.pending={step,token:M.uuid()};$('chartFrame').src='/customer-chart.html?step='+encodeURIComponent(step)+'&token='+state.pending.token;$('chartDialog').showModal()}
 }
 function closeChart(){state.pending=null;$('chartDialog').close();$('chartFrame').removeAttribute('src')}
 $('chartClose').onclick=closeChart;
 $('chartDialog').addEventListener('cancel',closeChart);
 window.addEventListener('message',e=>{const c=state.pending;if(!c||e.source!==$('chartFrame').contentWindow||e.origin!==location.origin||e.data?.type!=='BV_CHART_RUN'||e.data.token!==c.token)return;try{const x=S.normalize({format:S.format,kind:'chart',run:e.data.run});if(x.run.step!==c.step)throw Error('시표 항목이 다릅니다.');state.chart=x;closeChart();render()}catch(err){closeChart();status(err.message)}});
 async function action(a){
  if(a==='discard-face-reference'){state.faceDraft=null;render();return}
  if(a==='save-face-reference'){
   const d=state.faceDraft,id=state.selected,key=staffKey(state.staff);if(demo||customer||!signed()||state.staff?.permission!=='optical'||state.page!=='workflow'||d?.customerId!==id||state.detail?.customer.id!==id)throw Error('현재 고객과 사진 참고값을 확인하세요.');
   const r=await request(FACE_PATH,{customerId:id,requestId:d.requestId,record:M.normalizeFaceRef(d.record)});
   if(state.selected!==id||staffKey(state.staff)!==key||r.customerId!==id||!r.reference||state.page!=='workflow')throw Error('저장 결과를 해당 고객에서 확인하세요.');
   state.faceReference={customerId:id,reference:{...r.reference,record:M.normalizeFaceRef(r.reference.record)}};state.faceDraft=null;state.faceReadFailed=false;render();status('사진 참고값을 저장했습니다. PRO와 EXAM에서 함께 확인합니다.');return;
  }
  if(a==='handoff-refresh'){if(customer||!signed()||state.staff?.permission!=='optical'||state.page!=='home')throw Error('매장 계정을 확인하세요.');await loadHandoffs(true);return}
  if(a==='handoff-send'){
   if(customer||station||!signed()||state.staff?.permission!=='optical'||state.page!=='workflow'||state.detail?.customer.id!==state.selected)throw Error('현재 고객을 먼저 확인하세요.');
   const id=state.selected,key=staffKey(state.staff),bookingId=handoffBooking();
   const r=await request(paths.examHandoffs,{action:'send',customerId:id,bookingId});
   if(customer||station||state.selected!==id||state.page!=='workflow'||staffKey(state.staff)!==key||r?.customerId!==id||r.bookingId!==bookingId||!['waiting','received'].includes(r.status))throw Error('전달 결과를 다시 확인하세요.');
   await loadHandoffs();render();status(r.status==='received'?'검안실에서 이미 인계 확인했습니다.':'검안실에 전달했습니다.');return
  }
  if(a.startsWith('handoff-receive:')||a.startsWith('handoff-cancel:')){
   const receive=a.startsWith('handoff-receive:');
   if(customer||!signed()||state.staff.permission!=='optical'||station!==receive||!['home','workflow'].includes(state.page)||receive&&state.page!=='home')throw Error('검안 전달 업무 권한을 확인하세요.');
   const [,rid,cid]=a.split(':'),requestId=M.id(rid),customerId=M.id(cid),key=staffKey(state.staff),row=handoffItems().find(x=>x.id===requestId&&x.customerId===customerId&&x.status==='waiting');
   if(!row)throw Error('최신 전달 목록을 확인하세요.');
   let r;try{r=await request(paths.examHandoffs,{action:receive?'receive':'cancel',customerId,requestId})}catch(e){await loadHandoffs();render();throw e}
   if(staffKey(state.staff)!==key||r?.requestId!==requestId||r.customerId!==customerId||r.bookingId!==row.bookingId||r.status!==(receive?'received':'cancelled'))throw Error('전달 결과를 다시 확인하세요.');
   await loadHandoffs();
   if(receive){state.selected=customerId;state.detail=null;state.journey=null;state.invite=null;state.sourceRecord=null;state.orderChoice='new';state.followup=!demo&&row.bookingId?{kind:'booking',id:row.bookingId}:null;state.focusPair=null;if(demo){await refreshSelected();if(state.detail)await goto('workflow')}else await goto('workflow');if(state.detail?.customer.id===customerId)status('인계 확인 · 검사 전 고객 본인을 대조하세요.');}
   else{render();status('검안 전달을 취소했습니다.')}return;
  }
  if(a==='pro-match-shared'){
   if(customer||station||state.page!=='workflow'||!signed()||state.staff?.permission!=='optical'||state.detail?.customer.id!==state.selected||state.faceReference?.customerId!==state.selected)throw Error('현재 고객의 공유 참고값을 확인하세요.');
   const ref=M.normalizeFaceRef(state.faceReference.reference?.record);if(!sharedFaceGroup(ref))throw Error('사진 폭이 등록 규격 범위 밖입니다. 실측 후 후보를 비교하세요.');
   state.proMatch={customerId:state.selected,inputs:{face:ref.widthMm,temple:'',pd:ref.pdMm??''},result:null};render();status('공통 사진 참고값을 불러왔습니다. 템플 길이와 미측정 PD는 실측해서 입력하세요.');return;
  }
  if(a==='pro-match-prefill'){
    if(customer||station||state.page!=='workflow'||!signed()||state.detail?.customer.id!==state.selected)throw Error('선택 고객을 확인하세요.');const ref=M.matchPrefill(state.detail,'self');if(!ref)throw Error('자가측정 참고값이 없습니다.');const f=$('screen').querySelector('form[data-form=pro-frame-match]');if(!f)return;const inputs={face:ref.face??f.elements.face.value,temple:f.elements.temple.value,pd:ref.pd??f.elements.pd.value};state.proMatch={customerId:state.selected,inputs,result:null};render();status('자가측정 참고값을 불러왔습니다. 템플 길이는 별도 입력하세요.');return;
   }
   if(a.startsWith('pro-match-quote:')){
    if(customer||station||demo||state.page!=='workflow'||!signed()||state.detail?.customer.id!==state.selected||state.proMatch?.customerId!==state.selected)throw Error('현재 상담 고객과 후보를 확인하세요.');const sku=a.slice(16);if(!state.proMatch.result?.items.some(x=>x.sku===sku&&Number.isInteger(x.lv)&&x.lv<2))throw Error('조회된 후보만 선택하세요.');rememberResume();location.assign('/quote.html?customer='+M.id(state.selected)+'&candidate='+encodeURIComponent(sku));return;
   }
   if(a==='refresh-pro-exam'){if(customer||station||!signed()||state.staff.permission!=='optical'||state.page!=='home')throw Error('매장 PRO 계정 전용입니다.');if(await pro.loadExamToday())status('오늘 검안 목록 조회를 완료했습니다.');else status('검안 목록을 확인하지 못했습니다. 다시 조회하세요.');return}
  if(a.startsWith('pro-exam:')){
   if(customer||station||demo||!signed()||state.staff.permission!=='optical'||state.page!=='home')throw Error('매장 PRO 계정 전용입니다.');
   const [,rid,cid]=a.split(':'),recordId=M.id(rid),customerId=M.id(cid),key=staffKey(state.staff),find=()=>pro.examRows()?.some(x=>x.id===recordId&&x.customerId===customerId);
   if(!find())throw Error('오늘의 검안 원본을 먼저 확인하세요.');
   if(!await pro.loadExamToday()||staffKey(state.staff)!==key||!find())throw Error('검안 원본 또는 동의가 변경됐습니다. 목록을 다시 확인하세요.');
   state.selected=customerId;state.detail=null;state.journey=null;state.invite=null;state.sourceRecord=null;state.followup={kind:'exam',id:recordId};state.focusPair=null;state.orderChoice='new';await goto('workflow');return
  }
  if(a==='refresh-station-arrivals'){if(!station||!signed()||state.staff.permission!=='optical')throw Error('검안 담당 계정 전용입니다.');state.stationArrivalDate=null;render();await pull();render();if(state.stationArrivalDate===stationToday())status('오늘 방문 고객 조회를 완료했습니다.');return}
  if(a.startsWith('station-arrival:')){
   if(!station||!signed()||state.staff.permission!=='optical')throw Error('검안 담당 계정 전용입니다.');
   const [,bid,cid]=a.split(':'),bookingId=M.id(bid),customerId=M.id(cid),key=staffKey(state.staff);
   const find=()=>arrivalsNow().find(x=>x.bookingId===bookingId&&x.customerId===customerId);
   if(!find())throw Error('오늘의 방문 원본을 먼저 확인하세요.');
   state.stationArrivalDate=null;render();await pull();render();
   if(staffKey(state.staff)!==key||!find())throw Error('방문 상태 또는 기록 동의가 변경됐습니다. 목록을 다시 확인하세요.');
   state.selected=customerId;state.detail=null;state.journey=null;state.invite=null;state.sourceRecord=null;state.orderChoice='new';state.followup=demo?null:{kind:'booking',id:bookingId};state.focusPair=null;
   if(demo){await refreshSelected();if(state.detail)await goto('workflow')}else await goto('workflow');return
  }

  if(a==='return-pro'){if(!proReturnHint())throw Error('복귀할 매장 업무가 없거나 만료되었습니다.');if(state.customerLoading||state.pending||$('chartDialog').open)throw Error('현재 작업을 완료한 뒤 매장 업무로 돌아가세요.');clearResume();location.assign('/apps/store/?resume=1');return}

  if(a==='install-app'){
   if(!webInstall||demo||!entryRole)throw Error('설치용 파일럿 화면에서 실행하세요.');
   if(installed()){status('이미 독립 앱 창으로 실행 중입니다.');return}
   if(!installPrompt){status('Windows/Android: Chrome 또는 Edge/Brave의 메뉴 → 앱 설치(또는 사이트를 앱으로 설치). iPhone/iPad: Safari 공유 → 홈 화면에 추가. 브라우저에서 설치 메뉴를 확인하세요.');return}
   const prompt=installPrompt;installPrompt=null;await prompt.prompt();const choice=await prompt.userChoice;status(choice?.outcome==='accepted'?'설치 요청을 수락했습니다. 기기 앱 목록을 확인하세요.':'설치를 취소했습니다. 브라우저 메뉴에서 다시 설치할 수 있습니다.');return;
  }
  if(a==='station-fullscreen'){
   if(!station)throw Error('검안실 전용 기능입니다.');
   if(document.fullscreenElement){await document.exitFullscreen();return}
   if(!document.fullscreenEnabled||!document.documentElement.requestFullscreen){status('브라우저 전체화면(F11) 또는 설치된 앱 창을 사용하세요.');return}
   await document.documentElement.requestFullscreen();return;
  }
  if(a.startsWith('switch:')&&combined){retry.clear();drafts.setScope(null);station=a==='switch:exam';role=station?'store':M.role(a.slice(7));customer=role==='customer';state.page='home';state.staffBookingDate=null;state.deskBookings=null;state.shop=null;state.scanRef=null;state.proOverview=null;state.handoffs=null;handoffEpoch++;state.livePickups=null;state.detail=null;state.selected=null;state.depth=null;state.proDepth=null;state.search='';await request(customer?paths.login:paths.staffLogin,{});await pull();render();window.scrollTo(0,0);status('앱 전환 완료 · 같은 가상 고객 데이터를 공유합니다.');if(!customer&&!station)await pro.load();return}
  if(a.startsWith('tab:'))return goto(a.slice(4));
  if(a==='booking-all'&&!customer&&signed()){state.staffBookingDate=null;state.bookingLoading=true;state.bookings=[];render();try{await pull()}finally{state.bookingLoading=false;render()}if(signed()&&!state.syncProblem)status('전체 일정 조회 완료');return}
  if(a==='check-booking'&&customer&&signed()){
   const f=$('screen').querySelector('form[data-form=booking]'),out=$('bookingAvailability');if(!f||!out)return;
   const d=new FormData(f),date=String(d.get('date')||''),time=String(d.get('time')||'');out.textContent='정원 확인 중…';
   try{const r=await request(paths.availability+'?'+new URLSearchParams({date,time}));const current=new FormData(f);if(!f.isConnected||current.get('date')!==date||current.get('time')!==time)return;
    if(r.date!==date||r.time!==time||!Number.isInteger(r.remaining)||!Number.isInteger(r.cap)||r.remaining<0||r.remaining>r.cap)throw Error('예약 정원 응답을 확인하세요.');
    out.textContent=date+' '+time+' · '+(r.remaining?'잔여 정원 '+r.remaining+'명':'정원 마감')+' (조회 시점 기준, 확정은 예약 신청 후 · 영업시간 별도 확인)';
   }catch(e){if(f.isConnected){out.textContent='정원을 확인하지 못했습니다. 다시 확인하세요.';status(e.message)}}return;
  }
  if(a.startsWith('draft-clear:')||a.startsWith('draft-restore:')){if(!customer||!signed())return;const [action,kind]=a.split(':');if(!drafts.accepts(kind))return;if(action==='draft-clear'){if(pendingDraft(kind))throw Error('전송 결과 미확인 요청을 먼저 확인하세요.');drafts.clear(kind);render();status('임시 입력을 지웠습니다. 기존 전송 기록은 유지됩니다.')}else{for(const f of $('screen').querySelectorAll('form[data-form]'))if(f.dataset.form===kind)restoreDraftFields(f);status('미확인 요청의 입력을 복원했습니다. 같은 내용으로 다시 전송하세요.')}return}
  if(['face-camera','shop-scan','open-station','station-exam','station-chart'].includes(a)){
    if(!customer&&(!signed()||state.staff?.permission!=='optical'))throw Error('검안 담당 계정을 확인하세요.');
    if(['open-station','station-exam','station-chart'].includes(a)&&(customer||!signed()||state.staff.permission!=='optical'))throw Error('검안 담당 계정 전용입니다.');
    if(demo&&cfg.demo){if(a==='face-camera'||a==='shop-scan'){goto('measurement');status('오프라인 앱에서는 사진 도구를 열 수 없습니다. 연결된 브라우저 시연에서 이용하세요.');return}status('브라우저 파일럿에서 검안 화면과 시표를 시연하세요.');return}
    if(a==='station-exam'&&!state.detail)throw Error('검사할 고객을 먼저 선택하세요.');
    const examScope=entryRole==='exam'?'/apps/exam/':'/';
    const scanAction=a==='face-camera'||a==='shop-scan',scanScope=scanAction&&customer&&!demo&&!signed()?'/apps/customer/':entryRole===installRole()?'/apps/'+entryRole+'/':'/';
    const url=scanAction?scanScope+'scan.html?from=mobile&role='+(customer?'customer':station?'exam':'store')+(demo?'&demo=1':''):a==='open-station'?(entryRole==='store'?'/apps/exam/?role=exam':'/mobile.html?role=exam')+(demo?'&demo=1'+(entryRole==='store'?'':'&lab=1')+'&sample=completed':state.detail?'&customer='+M.id(state.detail.customer.id):''):a==='station-chart'?examScope+'chart.html?station=1'+(demo?'&demo=1':''):(examScope+'exam.html?station=1'+(demo?'&demo=1':'&customer='+M.id(state.detail.customer.id)));
    if(demo){if(scanAction&&scanScope!=='/'&&!combined){location.assign(url);return}window.open(url,'_blank','noopener');status('새 탭에서 도구를 엽니다. 팝업이 차단되면 브라우저에서 허용하세요.');return}
    rememberResume();if(scanAction&&!customer){try{sessionStorage.removeItem(FACE_CONTEXT);sessionStorage.removeItem(FACE_REF);if(state.page==='workflow'&&state.detail?.customer.id===state.selected)sessionStorage.setItem(FACE_CONTEXT,JSON.stringify({id:state.selected,scope:staffKey(state.staff),role:station?'exam':'store',at:Date.now()}))}catch{}}location.assign(url);return;
   }
   if(customer&&await shop.action(a))return;
  if(!customer&&await pro.action(a))return;
  if(a.startsWith('open:')){if(demo){status('가상 모드: 실제 OS 업무·고객 기록에는 접근하지 않습니다.');return}if(!signed()||customer)throw Error('매장 로그인 필요');const target=new URL(a.slice(5),location.origin);if(target.origin!==location.origin)throw Error('다른 서버로 이동할 수 없습니다.');rememberResume();location.href=target.href;return}
  if(a==='demo-login'&&demo){await request(customer?paths.login:paths.staffLogin,{});await pull();goto('home');return}
  if(a==='refresh'){if(liveCustomerPage())return loadPage();if(!customer&&!demo&&['care','crm','orders'].includes(state.page)){await loadPage();return}if(!customer&&!demo&&['workflow','invite','depth-review'].includes(state.page)){state.detail=null;state.journey=null;state.invite=null;render();await loadPage();return}await pull();await loadPage();render();return}
  if(a==='pro-depth-clear'&&!customer&&state.page==='depth-review'&&signed()){state.proDepth=null;render();status('참고 결과를 지웠습니다.');return}
  if(a==='depth-clear'&&customer&&signed()){state.depth=null;render();status('참고 결과를 지웠습니다.');return}
  if(a==='logout'){await request(customer?paths.logout:paths.staffLogout,{});clearResume(true);retry.clear();drafts.setScope(null);state.syncProblem=false;closeChartIfOpen();handoffEpoch++;Object.assign(state,{handoffs:null,registrationPolicy:null,proExamToday:null,proExamError:false,stationArrivalDate:null,shop:null,scanRef:null,staffBookingDate:null,deskBookings:null,proOverview:null,proDate:null,livePickups:null,profile:null,staff:null,selected:null,followup:null,focusPair:null,detail:null,sourceRecord:null,list:[],inbox:[],bookings:[],invite:null,chart:null,depth:null,proDepth:null,journey:null,liveStock:null,liveOrders:null,liveCare:null,liveCRM:null});goto('account');return}
   if(a.startsWith('order-next:')){
     if(demo||customer||station||state.page!=='orders'||!signed()||state.staff.permission!=='optical')throw Error('매장 로그인 필요');
     const [,cid,oid]=a.split(':'),customerId=M.id(cid),orderId=M.id(oid),key=staffKey(state.staff);
     if(!state.liveOrders?.some(o=>o.id===orderId&&o.customer_id===customerId))throw Error('조회된 주문을 다시 확인하세요.');
     const [result,journey]=await Promise.all([request(paths.workorders),request(M.visitPath(customerId)+'/eyewear')]);
     if(customer||state.page!=='orders'||staffKey(state.staff)!==key||journey.customer?.id!==customerId)throw Error('고객과 매장을 다시 확인하세요.');
     const o=result.items?.find(x=>x.id===orderId&&x.customer_id===customerId),s=BVCustomerJourney.derive(journey,orderId);
     if(!o||s.order?.id!==orderId)throw Error('해당 주문 원본을 확인할 수 없습니다.');
     const step=M.orderStage(o),link=step==='made'?s.stages[4].href:step==='fitted'||step==='delivered'?s.stages[5].href:s.stages[3].href;
     if(!link)throw Error('해당 업무 원본을 연결할 수 없습니다.');rememberResume();location.assign('/'+link);return;
    }
    if(a.startsWith('quote-order:')){if(demo||customer||!signed()||state.staff.permission!=='optical'||state.followup?.kind!=='quote'||state.sourceRecord?.id!==state.followup.id)throw Error('선택한 견적 원본을 확인하세요.');const id=M.id(a.slice(12));if(!BVCustomerJourney.quoteOrders(state.journey,state.sourceRecord.id).some(o=>o.id===id))throw Error('견적에 직접 연결된 주문만 선택하세요.');state.orderChoice=id;state.focusPair=null;await refreshSelected();return}
    if(a.startsWith('choose-order:')){if(demo||customer||!signed()||state.staff.permission!=='optical')throw Error('매장 로그인 필요');const [,cid,oid]=a.split(':'),customerId=M.id(cid),orderId=M.id(oid);if(!state.liveOrders?.some(o=>o.customer_id===customerId&&o.id===orderId))throw Error('조회된 주문과 고객을 확인하세요.');state.selected=customerId;state.orderChoice=orderId;state.orderMissing=null;state.followup=null;state.focusPair=null;state.detail=null;state.journey=null;state.invite=null;await goto('workflow');return}
   if(a.startsWith('choose:')){if(customer||!signed()||state.staff.permission!=='optical')throw Error('매장 로그인 필요');const id=M.id(a.slice(7));state.selected=id;state.detail=null;state.invite=null;state.journey=null;state.orderChoice=null;state.followup=null;state.focusPair=null;if(demo){await refreshSelected();if(state.detail)await goto('workflow')}else await goto('workflow');return}
  if(a.startsWith('followup:')){if(demo||customer||!signed()||state.staff.permission!=='optical')throw Error('매장 로그인 필요');const [,cid,kind,rid]=a.split(':');if(!['pair','care','booking','pickup','quote'].includes(kind))throw Error('업무 원본 확인');state.selected=M.id(cid);state.followup={kind,id:M.id(rid)};state.focusPair=null;state.orderChoice='new';state.detail=null;state.journey=null;state.invite=null;await goto('workflow');return}
  if(a.startsWith('advance:')&&demo&&state.detail&&!customer){const n=Number(a.slice(8));if(n!==state.detail.demoStage){status('가상 단계는 순서대로 확인하세요.');return}goto('stage');return}
   if(a.startsWith('favorite:')&&customer&&signed()){const sku=a.slice(9);if(demo)mock.favorite(sku);else await request(paths.favorite,{sku,saved:!favoritesOf(state.profile).includes(sku)});await pull();render();status('관심 상품을 변경했습니다.');return}
  if(a.startsWith('checkin:')&&!customer&&signed()){if(demo)mock.checkin(a.slice(8));else await request(paths.checkInReservation,{id:M.id(a.slice(8))});await pull();if(state.page==='desk'&&signed())await pro.load();render();status(demo?'가상 방문 확인 완료':'방문 확인 완료');return}
  if(a.startsWith('complete-booking:')&&!customer&&signed()){if(!demo&&!confirm('해당 방문 일정만 완료할까요? 가공·인도·결제 상태는 변경하지 않습니다.'))return;if(demo)mock.finishBooking(a.slice(17));else await request(paths.completeReservation,{id:M.id(a.slice(17))});await pull();if(state.page==='desk'&&signed())await pro.load();render();status('방문 일정 완료 기록');return}
  if(a.startsWith('cancel-booking:')&&customer&&signed()){if(demo)mock.cancelBooking(a.slice(15));else await request(paths.cancelReservation,{id:M.id(a.slice(15))});await pull();render();status(demo?'가상 예약 취소 완료':'예약 취소 완료');return}
  if(a.startsWith('case-next:')&&demo&&!customer&&signed()){mock.nextCase(a.slice(10));await pull();render();status('가상 A/S 단계 변경 완료');return}
   if(a.startsWith('case-progress:')&&!demo&&!customer&&signed()){const [,id,stage]=a.split(':');await request(paths.asProgress,{id:M.id(id),stage,cause:'',action:''});await loadPage();status('A/S 진행 단계 변경 완료');return}
  if(a==='issue-invite'){if(customer||!signed()||!state.detail)throw Error('고객을 확인하세요.');if(!demo&&!confirm('본인 확인 및 기록 동의가 완료된 고객의 초대를 발급하시겠습니까?'))return;state.invite=await request(paths.invite,{customerId:M.id(state.detail.customer.id)});render();return}
  if(a.startsWith('seen:')){await request(paths.seen,{id:M.id(a.slice(5))});await pull();render();status('후기를 확인 처리했습니다.');return}
  if(a==='send-chart'&&state.chart){await submit('chart',{evidence:state.chart},paths.evidence);state.chart=null;await pull();render();status('자가 시표 참고 원본 전송 완료.')}
 }
 function closeChartIfOpen(){if($('chartDialog').open)closeChart()}
 document.addEventListener('click',async e=>{const b=e.target.closest('[data-action]');if(!b||state.busy)return;state.busy=true;try{await action(b.dataset.action)}catch(err){status(err.message)}finally{state.busy=false}});
 document.addEventListener('submit',async e=>{const f=e.target.closest('form[data-form]');if(!f)return;e.preventDefault();if(state.busy)return;state.busy=true;const b=f.querySelector('button[type=submit]');if(b)b.disabled=true;try{captureDraft(f);await handleForm(f)}catch(err){if(f.isConnected&&pendingDraft(f.dataset.form))restoreDraftFields(f);status(err.message)}finally{state.busy=false;if(b)b.disabled=false}});
 document.addEventListener('change',e=>{const t=e.target;if(t.id==='orderQueueFilter'){if(t.value==='all'||Object.hasOwn(M.orderStages,t.value)){state.orderFilter=t.value;render()}return}if(t.id==='journeyOrder'){state.orderChoice=t.value;state.orderMissing=null;state.followup=null;state.focusPair=null;state.sourceRecord=null;render()}if(t.name==='symptoms'&&t.checked){for(const x of document.querySelectorAll('input[name=symptoms]'))if(x!==t&&(['none','unsure'].includes(x.value)||['none','unsure'].includes(t.value)))x.checked=false}if(t.closest('form[data-form=booking]')&&['date','time'].includes(t.name)&&$('bookingAvailability'))$('bookingAvailability').textContent='변경한 시간의 정원을 다시 확인하세요.';captureDraft(t.closest('form[data-form]'))});
 document.addEventListener('input',e=>{if(e.target.closest('form[data-form=pro-frame-match]')){state.proMatch=null;$('proMatchResult')?.remove()}if(e.target.closest('form[data-form=booking]')&&['date','time'].includes(e.target.name)&&$('bookingAvailability'))$('bookingAvailability').textContent='변경한 시간의 정원을 다시 확인하세요.';if(e.target.id==='customerSearch'){state.search=e.target.value;$('customerList').innerHTML=customerRows()}captureDraft(e.target.closest('form[data-form]'))});
 // Native Home is a tab transition, not a document reload. Do not interrupt a write or chart run.
 window.BVNativeHome=()=>{if(state.busy||state.customerLoading){status('현재 작업을 처리 중입니다. 완료 후 홈으로 이동하세요.');return false}if(state.pending||$('chartDialog').open){status('시표 확인을 마친 뒤 홈으로 이동하세요.');return false}goto('home');return true};
 window.addEventListener('pagehide',e=>{if(!demo&&!customer&&e.persisted){clearStaffView(true);render()}});
 setInterval(()=>{if(!demo&&station&&!customer&&signed()&&state.page==='home'&&!state.busy&&!document.hidden)loadHandoffs(true)},15000);
 window.addEventListener('pageshow',e=>{if(!demo&&e.persisted){if(customer&&liveCustomerPage()){loadPage();return}if(!customer)clearResume();if(!customer&&['workflow','invite','depth-review'].includes(state.page)){loadPage();return}pull().then(()=>{render();return loadPage()}).catch(e=>status(e.message))}});
 render();((completedSample||ordersSample)?request(customer?paths.login:paths.staffLogin,{}).then(pull):pull()).then(async()=>{if(await resumeOnEntry())return;if(customer&&scanCandidate){state.scanRef=scanCandidate;scanCandidate=null;await goto('recommend');return}scanCandidate=null;if(station&&!demo&&signed()&&state.staff.permission==='optical'&&q.get('queue')==='1'){const url=new URL(location.href);url.searchParams.delete('queue');url.searchParams.delete('customer');history.replaceState(null,'',url.href);state.selected=null;await goto('customers');return}if(station&&!demo&&signed()&&state.staff.permission==='optical'&&q.has('customer')){state.selected=M.id(q.get('customer'));await goto('workflow');return}render();if(!customer&&signed()&&!station)return pro.load()}).catch(e=>status(e.message));
})();
