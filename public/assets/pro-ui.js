'use strict';
// Phone-first store dashboard over the same OS data. Clinical and purchase operations
// remain in the existing OS modules; merchandise consultations are not workorders.
const BVProUI=({state,esc,lead,card,button,tile,line,notice,field,input,form,fmt,badge,demo,request,paths,bookingRows,render,goto,status,isStore})=>{
 const money=BVConsumer.money,active=x=>!['상담 완료','취소','건넴','방문완료'].includes(x.status),pending=x=>['상담 접수','예약','주문 접수'].includes(x.status),s=()=>state.proOverview,date=()=>state.proDate||state.bookingDate;
 const listing=rows=>rows.join('')||'<p class="muted">해당 기록이 없습니다.</p>';
 const metric=(name,value,action)=>card(name,'<div class="itemnum">'+esc(value)+'</div>'+button('상세 보기',action,'secondary full'));
 const filters=()=>card('조회 기준',form('pro-date',field('기준 날짜',input('date','date',date(),'required')),'조회'));
 const loading=()=>notice('매장 기록을 불러오는 중입니다.');
 const examDay=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
 const examRows=()=>BVMobile.examTodayRows(state.proExamToday,examDay(),state.staff?.store);
 function examTodayCard(){const rows=examRows();return card('오늘 저장된 검안 기록 · '+examDay(),notice('검안실에서 저장한 원본입니다. 미확정 기록은 기존 최종 도수를 변경하지 않습니다.')+(rows===null?'<p id="proExamTodayStatus" class="muted">'+(state.proExamError?'조회 실패 · 새로고침하세요.':'검안 기록 조회 중 또는 새로고침 필요')+'</p>':rows.length?'<div class="list">'+rows.map(x=>tile(x.name,(x.confirmed?'확정':'미확정')+' · '+fmt(x.created_at)+' · 검안 #'+x.id,'pro-exam:'+x.id+':'+x.customerId)).join('')+'</div>':'<p id="proExamTodayStatus" class="muted">오늘 저장된 연결 검안 기록이 없습니다.</p>')+(state.proExamToday?.truncated?notice('최신 100개 표시 · 더 이전 기록은 고객 이력에서 확인하세요.'): '')+button('검안 목록 새로고침','refresh-pro-exam','secondary full'));}
 async function loadExamToday(){const staff=state.staff,page=state.page,day=examDay();if(!isStore()||staff?.permission!=='optical'||page!=='home')return false;const current=()=>isStore()&&state.staff===staff&&state.page===page&&examDay()===day;state.proExamToday=null;state.proExamError=false;render();try{const data=await request(paths.proExamToday);if(!current())return false;if(BVMobile.examTodayRows(data,day,staff.store)===null)throw Error('검안 원본 목록 확인 필요');state.proExamToday=data;render();return true}catch{if(current()){state.proExamError=true;render()}return false}}
 const open=(label,path)=>button(label,'open:'+path,'secondary full');
 function pickupRows(rows=[]){
  return listing(rows.map(x=>'<div class="line"><strong>'+esc(x.name||'고객')+' · '+esc(x.items||'상품 상담')+'</strong><div class="stamp">'+esc(x.date||'희망일 미기록')+' · '+esc(x.status)+' · #'+esc(x.id)+'</div>'+(x.mobile_pair_id?badge('이전 안경 #'+x.mobile_pair_id):'')+'</div>'+
   (pending(x)?button('상담 확인','pro-pickup:'+x.id+':상담 확인','full'):x.status==='상담 확인'?button('상담 완료','pro-pickup:'+x.id+':상담 완료','full'):'')+
   (pending(x)||x.status==='상담 확인'?'<div class="row">'+button('고객 업무',demo?'choose:'+x.customer_id:'followup:'+x.customer_id+':pickup:'+x.id,'secondary')+button('상담 취소','pro-pickup:'+x.id+':취소','secondary')+'</div>':'')));
 }
 function home(){
  const o=s();return card('매장 업무 현황',line('조회일',date())+'<div class="grid">'+metric('당일 OS 기록 매출',o?money(o.sales.total):'—','tab:finance')+metric('상품 상담 대기',o?o.pickups.filter(pending).length:'—','tab:desk')+metric('보충 제안',o?o.restock.length:'—','tab:supply')+metric('본사 공지',o?o.notices.length:'—','tab:notices')+'</div>'+
   notice(demo?'합성 매장 예시입니다. 실제 거래·입고가 아닙니다.':'OS에 입력된 기록 기준입니다. 외부 POS의 모든 결제와 일치하는지는 별도 대조가 필요합니다.'))+
   card('빠른 업무','<div class="list">'+tile('접객 데스크','예약 · 앱 상담 · 견적','tab:desk')+tile('공급 및 발주','SKU · 보충 제안 · 발주 현황','tab:supply')+tile('매출 및 마감','일별 · 월간 OS 기록','tab:finance')+tile('본사 공지','공급·운영 안내 확인','tab:notices')+'</div>');
 }
 function desk(){
  const o=s(),today=state.deskBookings?.filter(b=>b.date===date()&&b.status!=='예약 취소');
  return lead('접객 데스크','고객 앱의 예약과 상품 상담을 함께 확인합니다.')+filters()+
   card('선택일 예약',(today?bookingRows(today,true):loading())+button('전체 예약','tab:bookings','secondary full'))+
   card('상품 상담',notice('상담 확인·완료만 기록합니다. 결제, 처방, 가공 주문을 자동 생성하지 않습니다.')+(o?pickupRows(o.pickups.filter(active)):loading()))+
   card('저장된 견적',notice(demo?'가상 견적입니다. 실제 매장에서는 견적 테와 등록 상품 조합을 확인해 확정 검안·가공 검토에 연결합니다.':'견적 테와 등록 상품 조합을 직접 확인해 확정 검안·가공 검토에 연결합니다.')+(o?listing(o.quotes.map(q=>line(q.no+' · '+q.name,money(Number(q.total))+' · '+q.status+' · 유효 '+(q.valid_until||'미기록'))+button('견적 고객 업무',demo?'choose:'+q.customer_id:'followup:'+q.customer_id+':quote:'+q.id,'secondary full'))):loading()))+
   card('접객 업무',button('고객 조회','tab:customers','full')+open('기존 OS 견적서','/quote.html')+open('접객 전체 화면','/counter.html'));
 }
 function supply(){
  const o=s();return lead('공급 및 발주','기존 재고·본사 공급 기록을 휴대폰에서 확인합니다.')+
   card('재고 보충 제안',o?listing(o.restock.map(x=>line(x.name+' · '+x.sku,'현재 '+x.stock+'개 · 최근 30일 판매 '+x.sold30+'개 · 제안 '+x.suggest+'개'))):loading())+
   card('진행 발주',o?listing(o.supply.map(x=>line(x.name+' · '+x.sku,x.qty+'개 · '+x.status+(x.deadline?' · '+x.deadline:'')))):loading())+
   card('발주 및 재고 업무',notice('발주 제안은 검토용입니다. 구매·발주 승인 및 입고 처리에는 기존 OS를 사용합니다.')+button('상품 및 재고','tab:inventory','full')+open('기존 OS 발주 관리','/store.html#erp'));
 }
 function finance(){
  const o=s();return lead('매출 및 마감','실제 OS 기록으로 매출을 조회합니다. 외부 POS 대조를 우선합니다.')+filters()+
   (o?card('매출 요약',line(o.date,money(o.sales.total))+line(o.from+' ~ '+o.date,money(o.monthNet))+notice('환불 포함 순집계. 월말 세무·정산 확정 금액이 아닙니다.'))+card('품목별 집계',listing(Object.entries(o.sales.byCat||{}).map(([k,v])=>line(k,v.qty+'개 · '+money(v.amt)))))+card('일별 기록',listing(o.series.map(x=>line(x.date,x.qty+'개 · '+money(x.amount))))):loading())+
   card('외부 POS 및 마감',open('외부 POS 대조','/pos-connector.html')+open('기존 OS 정산 화면','/store.html#fin'));
 }
 function notices(){const o=s();return lead('본사 공지','소속 매장 및 공통 안내만 조회합니다.')+card('공지 목록',o?listing(o.notices.map(n=>'<div class="line">'+badge(n.kind||'공지')+' <strong>'+esc(n.title)+'</strong><p class="pro-notice">'+esc(n.body)+'</p><small>'+esc(fmt(n.created_at))+'</small></div>')):loading())}
 const pages={desk,supply,finance,notices};
 function page(key){return pages[key]?pages[key]():null}
 async function load(){
  const page=state.page,staff=state.staff,selectedDate=date();
  if(!isStore()||staff?.permission!=='optical')return;
  const current=()=>isStore()&&state.staff===staff&&state.page===page&&date()===selectedDate;
  if(page==='desk'){state.deskBookings=null;state.proOverview=null;render()}
  const [o,b]=await Promise.all([request(paths.proOverview+'?date='+encodeURIComponent(selectedDate)),page==='desk'?request((demo?paths.booking+'?store='+encodeURIComponent(staff.store)+'&':paths.staffReservations+'?')+'date='+encodeURIComponent(selectedDate)):Promise.resolve(null),page==='home'?loadExamToday():Promise.resolve(false)]);
  if(!current())return;state.proOverview=o;
  if(page==='desk')state.deskBookings=b.bookings||[];
  render();

 }
 async function action(a){
  if(!a.startsWith('pro-pickup:'))return false;
  if(!isStore()||state.staff?.permission!=='optical')throw Error('매장 권한 확인');
  const [,id,next]=a.split(':');await request(paths.progressPickup,{id:Number(id),status:next});
  state.livePickups=(await request(paths.staffPickups)).pickups;await load();render();status('상품 상담 '+next.replace('상담 ','')+' 처리 완료');return true;
 }
 async function handle(kind,d){
  if(kind!=='pro-date')return false;
  state.proDate=String(d.get('date')||'');await load();return true;
 }
 return {home,page,pickupRows,load,action,handle,examTodayCard,loadExamToday,examRows};
};
