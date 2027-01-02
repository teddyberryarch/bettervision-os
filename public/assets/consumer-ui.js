'use strict';
// Consumer pages reuse the OS catalogue, account projections and consultation queue.
const BVConsumerUI=({state,esc,lead,card,button,tile,line,notice,field,input,select,form,fmt,badge,signPrompt,favoritesOf,demo,request,paths,submit,pull,render,goto,status,getDraft,clearDraft})=>{
 const Q=BVConsumer,items=()=>Q.asArray(state.catalog?.catalog),get=sku=>items().find(x=>x.sku===sku),spec=x=>state.catalog?.frameSpecs?.[x?.sku],p=()=>state.profile;
 const s=()=>state.shop||(state.shop={category:'전체',cart:{},face:demo&&!state.scanRef?142:'',temple:demo&&!state.scanRef?143:'',pd:demo&&!state.scanRef?63.5:'',sources:{},shape:'panto',color:'#292929',pair:null});
 const cart=()=>Object.entries(s().cart).map(([sku,qty])=>({sku,qty})),total=a=>a.reduce((n,x)=>n+x.total,0),quotes=()=>p()?.quotes||[];
 const art=(x={},color='#292929',shape=Q.shape(x))=>'<div class="frame-art" aria-label="제품 디자인 예시">'+BVFrameArt.frameSVG({shape,color,metal:!!spec(x)?.metal,tint:Q.category(x)==='선글라스'?'#8e9297':'rgba(0,0,0,.035)'})+'</div>';
 const sizeText=x=>{const a=spec(x);return a?[a.a,a.b??a.B,a.dbl,a.temple].map(n=>n??'—').join(' / ')+' mm':''};
 const add=sku=>{if(!get(sku))throw Error('등록된 상품을 선택하세요.');s().cart[sku]=Math.min(5,(s().cart[sku]||0)+1)};
 const membership=()=>p()?card('멤버십',line(p().membership?.tier||'등급 미기록',Q.money(p().membership?.points||0).replace('원',' P'))+notice('포인트 및 혜택은 매장 정책에 따릅니다.')):'';
 const measure=()=>p()?.measurement?card('매장 실측 기록',badge('안경사 실측 · 자가측정과 별도')+line('PD',p().measurement.pd!=null?p().measurement.pd+' mm':'미기록')+line('얼굴 폭',p().measurement.face_width!=null?p().measurement.face_width+' mm':'미기록')+line('사이즈',p().measurement.size_code||'미기록')+line('측정일',fmt(p().measurement.measured_at))):card('매장 실측 기록','아직 확인된 매장 실측값이 없습니다.');
 const home=()=>membership()+card('내 안경 찾기','<div class="list">'+tile('내 사이즈 추천','얼굴 폭 · 다리 길이 · PD 기준 참고 후보','tab:recommend')+tile('가상 피팅','프레임 형태·색상 미리보기','tab:tryon')+tile('견적 계산기','테와 렌즈 구성 비교','tab:quotes')+tile('픽업·재구매 상담','방문 전 상품 구성 전송','tab:pickup')+tile('시력·케어','검사 이력 · 교체 시기 · 멤버십','tab:careinfo')+'</div>');
 const records=()=>measure()+card('내 시력 및 안경 관리',button('시력·케어 타임라인','tab:careinfo','full')+button('이전 안경 기준 재상담','tab:pickup','secondary full'));
 const lensGuide=()=>card('굴절률 비교',['1.50 · 기본','1.56 · 표준','1.60 · 중간 굴절률','1.67 · 고굴절','1.74 · 초고굴절'].map((x,i)=>line(x,['기본적인 선택지','일상용 비교','두께와 무게 균형 비교','높은 도수에서 두께 비교','높은 굴절률의 비용·광학 특성 비교'][i])).join('')+notice('실제 두께와 적합성은 도수, 렌즈 설계와 프레임 크기에 따라 달라집니다.')+line('코팅 옵션','반사방지 · 발수 · 변색 · 청광 관련 옵션은 실제 상품 상담'));
 const catalog=()=>{
  const current=s().category,all=items(),filtered=current==='전체'?all:all.filter(x=>Q.category(x)===current);
  return lead('제품','상품별 특징과 디자인, 사이즈 및 참고 가격을 비교하세요.')+
   '<div class="category-strip">'+Q.groups.map(k=>button(k,'shop-category:'+k,k===current?'':'secondary')).join('')+'</div>'+card('상품 상담',button('견적 계산기','tab:quotes','secondary full')+button('담은 상품 ('+cart().length+')','tab:pickup','full'))+
   (current==='전체'&&state.trend?.items?.length?card(demo?'인기 상품 예시':'최근 30일 인기 디자인',state.trend.items.map(x=>line(x.rank+'. '+x.name,demo?'가상 예시':'공통 판매 집계')).join('')):'')+
   (current==='렌즈'?lensGuide():'')+(current==='고글'?card('스포츠·보호용 고글','등록 상품이 없으면 매장에서 상담하세요. '+notice('구체 사양·가격 미확정')):'')+
   (!state.catalog?card('상품 불러오기',button('다시 시도','refresh','full')):filtered.map(x=>card(x.name||x.sku,
    (['테','선글라스'].includes(Q.category(x))?art(x):'<div class="product-visual">'+esc(Q.category(x))+'</div>')+
    badge(Q.category(x))+(x.sample?badge('예시 상품'):'')+line('상품 코드',x.sku)+line('표시 가격',Q.price(x)?Q.money(Q.price(x)):'매장 상담')+'<p>'+esc(Q.description(x))+'</p>'+
    (sizeText(x)?line('렌즈 폭 / 높이 / 브리지 / 다리',sizeText(x)):'')+
    (p()?button(favoritesOf(p()).includes(x.sku)?'관심 상품 해제':'관심 상품 저장','favorite:'+x.sku,'secondary full'):'')+button('상담 담기','shop-add:'+x.sku,'full')+button(p()?'매장 방문 예약':'매장 방문 안내','tab:booking','secondary full'))).join('')||'등록 상품이 없습니다.');
 };
 const prefill=kind=>kind==='scan'&&state.scanRef?{face:state.scanRef.face,pd:state.scanRef.pd,source:state.scanRef.method==='ruler'?'사진 속 자 기준 2D 참고':'홍채 기준 2D 추정'}:BVMobile.matchPrefill(p(),kind);
 const recommend=()=>{
  const cur=s(),face=cur.quickFace??state.scanRef?.face??'',result=state.catalog&&face!==''?Q.frontCandidates(Number(face),items(),state.catalog.frameSpecs):null;
  return lead('내 사이즈 추천','얼굴 폭으로 전면 크기 후보를 확인하세요. 로그인은 필요하지 않습니다.')+
   card('얼굴 폭 확인',button('사진으로 측정','shop-scan','full')+(state.scanRef&&cur.quickFace==null?notice('사진에서 가져온 얼굴 폭 참고값입니다. 사진은 전송되지 않습니다.'):'')+
   (state.catalog?form('shop-quick-match',field('얼굴 폭 (mm)',input('quickFace','number',face,'min="120" max="155" step="0.1" required')),'테 후보 확인'):notice('등록 상품을 불러오는 중입니다.')+button('다시 시도','refresh','secondary full')))+
   (result?card('전면 크기 참고 후보',line('전면 규격',result.front+' · '+result.size)+notice('전면 크기 참고 후보입니다. 다리 길이·PD·실제 착용 적합성은 매장에서 안경사가 확인합니다.')+(result.items.map(x=>line(x.name||x.sku,Q.money(Q.price(x)))+button('상담 담기','shop-add:'+x.sku,'secondary')).join('')||'해당 규격의 등록 상품이 없습니다.')+button('담은 상품 ('+cart().length+')','tab:pickup','full')):'')+
   (p()?'<details '+(cur.match||Object.values(cur.sources||{}).some(Boolean)?'open':'')+'><summary>상세 치수로 비교 (선택)</summary>'+card('참고 치수 입력', (state.scanRef?button('사진 참고값 가져오기','shop-prefill:scan','secondary full'):'')+
  (prefill('store')?button('매장 실측값 가져오기','shop-prefill:store','secondary full'):'')+(prefill('self')?button('최근 자가측정값 가져오기','shop-prefill:self','secondary full'):'')+
  form('shop-match',field('얼굴 폭 (mm)',input('face','number',s().face,'min="120" max="155" step="0.1" required'))+field('다리 길이 (mm)',input('temple','number',s().temple,'min="130" max="155" step="0.1" required'))+field('PD (mm)',input('pd','number',s().pd,'min="30" max="100" step="0.1" required'))+
  notice(demo?'초기 시연용 예시값입니다. 실제 고객 측정값이 아닙니다.':'기록에서 불러올 수 있는 얼굴 폭·PD만 입력합니다. 다리 길이는 기록에 없으면 직접 확인하여 입력하세요.')+
  (Object.values(s().sources||{}).some(Boolean)?line('최근 불러온 출처',Object.entries(s().sources).map(([k,v])=>(k==='face'?'얼굴 폭':'PD')+' '+v.label+' '+v.value+' mm').join(' · ')+' · 수정 시 직접 입력으로 처리'):''),
  '참고 후보 확인'))+
  (s().match?card('사이즈 '+Q.size(s().matchInputs.face,s().matchInputs.temple),
   line('조회 당시 사용값','얼굴 폭 '+s().matchInputs.face+' mm ('+s().matchInputs.faceSource+') · 다리 '+s().matchInputs.temple+' mm · PD '+s().matchInputs.pd+' mm ('+s().matchInputs.pdSource+')')+notice('현재 입력을 수정했다면 다시 조회하세요.')+
   ((s().match.items||[]).map(x=>line(x.name,(x.why||[]).join(' · ')+' · '+(Q.price(x)?Q.money(Q.price(x)):'상담'))).join('')||'일치하는 등록 상품이 없습니다.')):'')+'</details>':'')+
   card('더 알아보기',button('제품 보기','tab:catalog','secondary full')+button('매장 방문 안내','tab:booking','secondary full'));
 };
 const tryon=()=>lead('가상 피팅','프레임 형태와 색상을 비교하는 디자인 미리보기입니다.')+card('프레임 디자인',art({},s().color,s().shape)+
  '<div class="row">'+['panto','round','square','oval'].map((k,i)=>button(['클래식','라운드','스퀘어','오벌'][i],'shop-shape:'+k,k===s().shape?'':'secondary')).join('')+'</div><div class="row">'+['#292929','#79513e','#9b8c70'].map((k,i)=>button(['블랙','브라운','베이지'][i],'shop-color:'+k,k===s().color?'':'secondary')).join('')+'</div>'+notice('실제 얼굴에 실시간으로 합성하는 AR은 아직 통합하지 않았습니다.'))+card('얼굴 및 착용 분석',button('기존 카메라 측정 열기','shop-scan','full'));
 const optional=(name,list,value='')=>'<select name="'+name+'"><option value="">선택 안 함</option>'+list.map(x=>'<option value="'+esc(x.sku)+'" '+(value===x.sku?'selected':'')+'>'+esc(x.name+' · '+Q.money(Q.price(x)))+'</option>').join('')+'</select>';
 const quote=()=>{const a=items(),chosen=s().quote||{},calc=chosen.items||[];return lead('견적 계산기','예상 제품가를 합산합니다. 실제 견적·처방·결제는 매장 확인이 필요합니다.')+
   card('안경 구성',form('shop-quote',field('프레임',optional('frame',a.filter(x=>['테','선글라스'].includes(Q.category(x))),chosen.frame))+field('렌즈',optional('lens',a.filter(x=>Q.category(x)==='렌즈'),chosen.lens))+field('액세서리',optional('extra',a.filter(x=>Q.category(x)==='액세서리'),chosen.extra)),'예상 금액 계산'))+
   (calc.length?card('예상 금액',calc.map(x=>line(x.name,Q.money(x.total))).join('')+'<div class="itemnum">'+Q.money(total(calc))+'</div>'+button('이 구성으로 상담 담기','shop-quote-add','full')):'')+
   (p()?card('매장에서 받은 견적',quotes().map(x=>{const linked=(demo?(p()?.demoOrder?[p().demoOrder]:[]):p()?.orders||[]).filter(o=>o.quoteRef?.id===x.id);return line('견적 #'+(x.no||x.id),(x.total!=null?Q.money(Number(x.total))+' · ':'')+fmt(x.created_at||x.date)+(x.status?' · '+x.status:''))+linked.map(o=>line('연결 안경 #'+o.id,o.frame+' · '+(o.displayStatus||o.status))).join('')}).join('')||'저장된 견적이 없습니다.'):'')};
 const pickupRows=(rows=[],staff=false)=>rows.map(x=>line((staff?x.name+' · ':'')+(x.items||'상품 상담'),x.date+' · '+x.status)+(staff?'':['예약','주문 접수','상담 접수','상담 확인'].includes(x.status)?button('상담 요청 취소','shop-cancel:'+x.id,'secondary full'):'')).join('')||'등록된 상담 요청이 없습니다.';
 const pickup=()=>{const list=Q.estimate(items(),cart()),pairs=p()?.pairs||[];return lead(p()?'픽업·재구매 상담':'매장에 보여줄 상품',p()?'등록 상품을 담아 희망일과 이전 안경 기록을 매장에 전달합니다.':'이 화면을 매장 직원에게 보여주세요. 가입 없이 방문할 수 있습니다.')+
  card('담은 상품',list.map(x=>line(x.name,x.qty+'개 · '+Q.money(x.total))+button('수량 추가','shop-add:'+x.sku,'secondary')+button('수량 빼기','shop-remove:'+x.sku,'secondary')).join('')||'상품 또는 견적에서 상담할 상품을 담아주세요.')+
  (list.length&&p()?card('상담 요청',line('예상 합계',Q.money(total(list)))+form('shop-pickup',field('희망일',input('date','date',new Date().toISOString().slice(0,10),'required'))+field('이전 안경 (선택)','<select name="pair"><option value="">새 상담</option>'+pairs.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.frame+' #'+x.id)+'</option>').join('')+'</select>')+notice('결제 및 확정 주문이 아닙니다. 매장 확인 후 진행합니다.'),'매장에 상담 요청')):'')+
  (p()?card('내 상담 접수',pickupRows(p()?.pickups)):list.length?card('예상 합계',line('참고 금액',Q.money(total(list)))+notice('상품 목록은 현재 화면에만 남아 있습니다. 서버에 전송되지 않으며 페이지를 닫으면 사라질 수 있습니다.')):'')+button('제품 더 보기','tab:catalog','full')};
 const care=()=>{const v=p()?.vision;return lead('시력·케어','본인 매장 기록과 안경 관리 일정을 확인합니다.')+measure()+membership()+
  card('시력 검사 타임라인',v?line('최근 검사',v.last||'미기록')+line('다음 검사 안내',v.next||'미정')+(v.exams||[]).map(x=>line(x.date,Number.isFinite(x.se)?'기록 평균 구면등가 '+x.se.toFixed(2)+'D':'검사 기록 있음')).join('')+notice('과거 매장 기록의 참고 추이입니다. 현재 처방이나 자가 시력 판정이 아닙니다.'):'확인된 본인 검사 이력이 없습니다.')+
  card('구매 및 교체 관리',(p()?.purchases||[]).map(x=>line(x.name,'최근 구매 '+(x.last_date||'미기록')+' · 수량 '+x.net_qty)).join('')||'구매 기록이 없습니다.')+
  card('7일 착용 확인 · A/S',notice('교체 시점은 상태 및 안경사 판단에 따릅니다. 자동 알림 발송은 아직 연결하지 않았습니다.')+button('A/S 및 상담','tab:cases','full')+button('재방문 예약','tab:booking','secondary full')+button('인도 기록','tab:records','secondary full'))};
 const pages={catalog,recommend,tryon,quotes:quote,pickup,careinfo:care};
 function page(key){if(!pages[key])return null;if(!p()&&key==='careinfo')return lead('계정 연결','본인 기록을 안전하게 확인하려면 로그인하세요.')+signPrompt();return pages[key]()}
 async function action(a){
  if(!a.startsWith('shop-'))return false;
  if(a.startsWith('shop-category:'))s().category=a.slice(14);
  else if(a.startsWith('shop-shape:'))s().shape=a.slice(11);
  else if(a.startsWith('shop-color:'))s().color=a.slice(11);
  else if(a.startsWith('shop-prefill:')){if(!p())throw Error('로그인 필요');const kind=a.slice(13),m=prefill(kind);if(!m)throw Error('사용 가능한 측정 기록이 없습니다.');const cur=s(),draft=getDraft('shop-match');for(const k of ['face','temple','pd'])if(draft?.[k])cur[k]=draft[k][0]??'';for(const k of ['face','pd'])if(m[k]!==null){cur[k]=m[k];cur.sources[k]={label:m.source,value:m[k]}}cur.match=null;cur.matchInputs=null;clearDraft('shop-match');render();status(m.source+'에서 확인된 값만 불러왔습니다. 다리 길이는 별도 확인하세요.');return true}
  else if(a==='shop-scan'){if(demo){goto('measurement');status('오프라인 시연: 실제 카메라 측정은 연결된 OS에서 사용하세요.');return true}if(!p())throw Error('로그인 필요');location.assign('/scan.html?from=mobile');return true}
  else {if(a.startsWith('shop-add:')){add(a.slice(9));render();status('상담 상품에 담았습니다.');return true}
   if(a.startsWith('shop-remove:')){const k=a.slice(12);if(--s().cart[k]<=0)delete s().cart[k]}
   if(a==='shop-quote-add'){for(const x of s().quote?.items||[])add(x.sku);goto('pickup');return true}
   if(a.startsWith('shop-cancel:')){if(!p())throw Error('로그인 필요');await request(paths.cancelPickup,{id:Number(a.slice(12))});await pull();status('상담 요청을 취소했습니다.')}
  }render();return true
 }
 async function handle(kind,d){
  if(!kind.startsWith('shop-'))return false;
  if(kind==='shop-quick-match'){if(!state.catalog)throw Error('상품을 불러온 뒤 다시 확인하세요.');const raw=String(d.get('quickFace')??'').trim();if(!raw)throw Error('얼굴 폭을 입력하세요.');const result=Q.frontCandidates(Number(raw),items(),state.catalog.frameSpecs);s().quickFace=result.face;}
  if(kind==='shop-match'){if(!p())throw Error('로그인 필요');const cur=s();const values={face:Number(d.get('face')),temple:Number(d.get('temple')),pd:Number(d.get('pd'))};const label=k=>cur.sources[k]?.value===values[k]?cur.sources[k].label:demo?'시연 입력':'직접 입력';const inputs={...values,faceSource:label('face'),pdSource:label('pd')};const result=await request(paths.frameMatch,values);Object.assign(cur,values,{match:result,matchInputs:inputs});for(const k of ['face','pd'])if(cur.sources[k]?.value!==values[k])delete cur.sources[k]}
  if(kind==='shop-quote'){const frame=d.get('frame'),lens=d.get('lens'),extra=d.get('extra');s().quote={frame,lens,extra,items:Q.estimate(items(),[frame,lens,extra].filter(Boolean).map(sku=>({sku,qty:1})))}}
  if(kind==='shop-pickup'){if(!p())throw Error('로그인 필요');const pair=d.get('pair')?Number(d.get('pair')):null;const r=await submit('pickup',{date:String(d.get('date')),items:cart(),pair},paths.pickups);s().cart={};await pull();status('매장 상담 접수 #'+r.pickup.id)}
  render();return true
 }
 return {home,records,page,action,handle,pickupRows};
};
