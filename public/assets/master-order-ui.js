'use strict';
(()=>{
 const $=id=>document.getElementById(id),el=(tag,t)=>{const n=document.createElement(tag);if(t!==undefined)n.textContent=t;return n};
 const base='/api/frame-master',q=new URLSearchParams(location.search);
 let items=[],data=null,version=0,workBusy=false,posBusy=false,lastRequest=null;
 const sel=(id,opts,title='선택')=>{$(id).replaceChildren(new Option(title,''));for(const [a,b] of opts)$(id).add(new Option(b,a))};
 const show=(id,on)=>$(id).hidden=!on, date=t=>new Date(t).toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
 const pval=p=>p.code+'@'+p.rev;
 const product=()=>items.find(p=>pval(p)===$('product').value),visit=()=>data?.visits.find(v=>String(v.id)===$('visit').value);
 const route=()=>'/customer/'+data.customer.id;
 async function request(path,body){const r=await fetch(base+path,body?{method:'POST',headers:{'Content-Type':'application/json','X-BV-Master':'1'},body:JSON.stringify(body)}:{}),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'요청 실패');return j}
 const sourceQuote=()=>data?.quotes?.find(x=>String(x.id)===$('sourceQuote').value.split(':')[0]);
 function quoteInfo(){
  const item=sourceQuote(),line=item?.frames.find(x=>String(x.line)===$('sourceQuote').value.split(':')[1]),p=product();
  const hint=q.get('customer')===$('customer').value?q.get('quote'):null;
  show('quoteConfirmation',!!line);$('quoteReviewed').required=!!line;
  $('quoteDetail').textContent=line?item.no+' · '+item.status+' · 견적 테 '+line.name+' ('+line.sku+')'+(p?' / 등록 조합 '+p.code+(p.code!==line.sku?' · 코드 상이: 실물 일치 확인 필요':''):' · 등록 조합을 선택하세요.')+' · 견적 상태 및 결제는 변경하지 않습니다.':hint?'선택한 견적에서 연결할 수량 1인 테 품목을 선택하세요. 찾을 수 없으면 견적 화면에서 확인하세요.':'견적 연결 없이 새 가공 검토를 만들 수도 있습니다.';
  $('sourceQuote').required=!!hint;
 }
 function productInfo(){
  const p=product();$('productInfo').textContent=p?p.data.label+' · '+p.data.brand+' / '+p.data.line+'\n프런트 '+p.front.code+' v'+p.front.rev+' · '+p.front.data.size+' · A '+p.front.data.A+' / B '+p.front.data.B+' / DBL '+p.front.data.DBL+' / ED '+p.front.data.ED+' mm · 전체 폭 '+p.front.data.frontWidth+' mm\n템플 '+p.temple.code+' v'+p.temple.rev+' · '+p.temple.data.size+' · '+p.temple.data.length+' mm\n출처: '+(p.front.data.source==='manual'?'프런트 직접 실측':'프런트 공급사 명시')+' / '+(p.temple.data.source==='manual'?'템플 직접 실측':'템플 공급사 명시')+(p.olderParts?'\n주의: 최신 부품 버전과 다른 승인 조합입니다.':'')+'\n매장 재고 확인 필요'+(data?.measurement?'\n최근 등록 얼굴 폭 '+data.measurement.face_width+' mm ('+data.measurement.method+') · 프런트 전체 폭과 차이 '+(Math.round((p.front.data.frontWidth-data.measurement.face_width)*100)/100)+' mm · 시착 참고':'\n얼굴 폭 기록 없음'):'제품을 선택하세요.'
 }
 function rxInfo(){
  const r=visit()?.record; $('rxInfo').textContent=r?['R','L'].map(k=>k+' SPH '+r.final[k].S+' / CYL '+r.final[k].C+' / AXIS '+(r.final[k].A??'—')).join('\n')+'\nADD '+r.ADD:'확정 검안 기록이 필요합니다.'
 }
 function preview(w){
  const c=w.calc;if(!c?.master)return;const m=c.master,s=c.spec;
  $('previewTitle').textContent='검토 기록 #'+w.id+' · '+w.frame+' / '+w.lens;
  $('previewSpec').textContent=m.code+' v'+m.rev+' · '+m.product.brand+' / '+m.product.line+'\n프런트 '+m.front.code+' v'+m.front.rev+' / 템플 '+m.temple.code+' v'+m.temple.rev+'\nA '+s.a+' / B '+s.B+' / DBL '+s.dbl+' / ED '+s.ed+' / 템플 '+s.temple+' mm'+(c.faceReference?'\n발행 당시 등록 얼굴 폭 '+c.faceReference.width+' mm · 프런트 폭 차 '+c.faceReference.delta+' mm (적합 판정 아님)':'');
  if(m.sourceQuote){const x=m.sourceQuote;$('previewSpec').textContent+='\n연결 견적 '+x.no+' · '+x.name+' ('+x.sku+') / 등록 '+x.productCode+' v'+x.productRev+' · '+(x.matchedByCode?'코드 일치':'실물 일치 확인 기록');}
  const table=el('table');table.className='master-table';const tr=el('tr');for(const t of ['항목','우안','좌안'])tr.append(el('th',t));table.append(tr);
  for(const [label,fn] of [['처방 S/C/A',e=>[e.S,e.C,e.A??'—'].join(' / ')],['단안 PD (mm)',e=>e.pd],['실측 높이 (mm)',e=>e.ocH],['기하 중심 대비 안쪽 편심 (mm)',e=>e.dec],['기하 중심 대비 위쪽 높이 차 (mm)',e=>e.vertical]]){
   const tr=el('tr');tr.append(el('td',label),el('td',fn(c.R)),el('td',fn(c.L)));table.append(tr)
  }
  $('preview').replaceChildren(table);
  $('fitLink').href='/fit.html?customer='+data.customer.id+'&order='+w.id;
  $('pairLink').href='/eyewear.html?customer='+data.customer.id+'&order='+w.id+'&visit='+m.visit;
  show('orderPreview',true)
 }
 function list(){
  sel('posOrder',data.orders.map(o=>[o.id,'#'+o.id+' · '+o.frame]),'지시서 선택');
  $('orders').replaceChildren();for(const o of data.orders){
   const n=el('div');n.className='master-item';const copy=el('div');copy.append(el('strong','#'+o.id+' · '+o.frame),el('p',o.status+' · '+date(o.created_at)+(o.calc?.master?' · '+o.calc.master.code+' v'+o.calc.master.rev:' · 기존 지시서')));
   const a=el('a','피팅');a.className='btn small ghost';a.href='/fit.html?customer='+data.customer.id+'&order='+o.id;n.append(copy);
   if(o.calc?.master){const b=el('button','검토');b.type='button';b.className='btn small ghost';b.onclick=()=>{preview(o);$('orderPreview').scrollIntoView({behavior:'smooth'})};n.append(b)}else n.append(a);
   $('orders').append(n)
  }
  if(!data.orders.length)$('orders').append(el('p','가공 지시서가 없습니다.'));
  $('posList').replaceChildren();
  for(const o of data.pos){
   const n=el('div');n.className='master-item';const copy=el('div');copy.append(el('strong','#'+o.order_id+' · '+o.provider+' / '+o.receipt+' / '+o.line),el('p',o.day+' · '+(o.void_at?'연결 해제 · '+o.void_reason:'연결됨')));n.append(copy);
   if(!o.void_at){const b=el('button','연결 해제');b.type='button';b.className='btn small ghost';b.onclick=async()=>{
    if(posBusy)return;const reason=prompt('연결 해제 사유를 입력하세요. 결제 취소가 아닙니다.');if(!reason||!reason.trim())return;posBusy=true;b.disabled=true;const v=version;
    try{await request(route()+'/void-pos',{consentId:data.consentId,id:o.id,reason:reason.trim()});if(v===version){await reload(v);$('posStatus').textContent='참조 연결만 해제했습니다.'}}catch(e){$('posStatus').textContent=e.message}finally{posBusy=false;b.disabled=false}
   };n.append(b)}$('posList').append(n)
  }
  if(!data.pos.length)$('posList').append(el('p','연결 이력이 없습니다.'));
 }
 async function reload(v){
  const cid=$('customer').value;if(!cid)return;const j=await request('/customer/'+cid);if(v!==version)return;
  const previous=$('visit').value;data=j;sel('visit',data.visits.map(x=>[x.id,'#'+x.id+' · '+date(x.created_at)]),'최신 확정 검안 선택');const hint=q.get('customer')===cid?q.get('visit'):null;
  const target=previous||hint||(data.visits[0]?.id??'');$('visit').value=target;
  if(!$('visit').value&&hint)$('rxInfo').textContent='지정한 확정 검안 기록을 찾을 수 없습니다.';
  const oldQuote=$('sourceQuote').value,quoteHint=q.get('customer')===cid?q.get('quote'):null;
  const available=(data.quotes||[]).filter(x=>!quoteHint||String(x.id)===quoteHint).flatMap(x=>x.frames.map(f=>[x.id+':'+f.line,x.no+' · '+f.name+' ('+f.sku+')']));
  sel('sourceQuote',available,quoteHint?'견적 테 선택':'견적 연결 없음');
  if(available.some(x=>x[0]===oldQuote))$('sourceQuote').value=oldQuote;else if(quoteHint&&available.length===1)$('sourceQuote').value=available[0][0];
  quoteInfo();rxInfo();list();
  const order=q.get('customer')===cid?data.orders.find(o=>String(o.id)===q.get('order')):null;
  if(order){$('posOrder').value=order.id;if(order.calc?.master)preview(order)}
  show('workCard',true);show('posCard',true);show('orderListCard',true);$('state').textContent=data.customer.name+' · '+data.customer.store+' · 개인정보 동의 확인됨'
 }
 async function selectCustomer(){
  const v=++version;data=null;lastRequest=null;$('visit').replaceChildren();$('sourceQuote').replaceChildren();$('workForm').reset();$('posForm').reset();$('date').value=date(new Date());for(const id of ['workCard','posCard','orderListCard','orderPreview'])show(id,false);
  const cid=$('customer').value;$('consentLink').href='/profile.html?id='+encodeURIComponent(cid);$('visitLink').href='/refraction.html?customer='+encodeURIComponent(cid);
  if(!cid){$('state').textContent='고객을 선택하세요.';return}
  try{await reload(v);productInfo()}catch(e){if(v===version)$('state').textContent=e.message}
 }
 $('customer').onchange=selectCustomer;$('product').onchange=()=>{$('quoteReviewed').checked=false;productInfo();quoteInfo()};$('sourceQuote').onchange=()=>{$('quoteReviewed').checked=false;quoteInfo()};$('visit').onchange=rxInfo;
 $('print').onclick=()=>print();
 $('workForm').onsubmit=async e=>{
  e.preventDefault();if(workBusy||!data)return;const p=product();if(!p)return;const v=version,b={consentId:data.consentId,visit:+$('visit').value,product:{code:p.code,rev:p.rev},lens:$('lens').value.trim(),pdR:+$('pdR').value,pdL:+$('pdL').value,hR:+$('hR').value,hL:+$('hL').value,reviewed:$('reviewed').checked};
  if($('sourceQuote').value){const [id,line]=$('sourceQuote').value.split(':').map(Number);b.sourceQuote={id,line,reviewed:$('quoteReviewed').checked}}
  const signature=JSON.stringify(b);if(lastRequest?.signature!==signature)lastRequest={signature,requestId:crypto.randomUUID()};
  workBusy=true;$('make').disabled=true;
  try{const j=await request(route()+'/workorder',{...b,requestId:lastRequest.requestId});if(v===version){await reload(v);preview(j.workorder);$('workStatus').textContent='저장 완료 · #'+j.workorder.id; $('orderPreview').scrollIntoView({behavior:'smooth'})}}catch(e){if(v===version)$('workStatus').textContent=e.message}finally{workBusy=false;$('make').disabled=false}
 };
 $('posForm').onsubmit=async e=>{
  e.preventDefault();if(posBusy||!data)return;posBusy=true;$('linkPos').disabled=true;const v=version,b={consentId:data.consentId,order:+$('posOrder').value,provider:$('provider').value.trim(),receipt:$('receipt').value.trim(),line:$('line').value.trim(),date:$('date').value};
  try{await request(route()+'/pos',b);if(v===version){await reload(v);$('posStatus').textContent='판매 참조 연결 완료 (결제·재고 미변경)'}}catch(e){if(v===version)$('posStatus').textContent=e.message}finally{posBusy=false;$('linkPos').disabled=false}
 };
 async function init(){
  const cat=await request('');if(cat.demo){$('state').textContent='데모 모드에서는 저장하지 않습니다. 인증·DB가 설정된 파일럿에서 실제 상품을 등록하고 사용하세요.';return}
  items=cat.combinations;sel('product',items.map(p=>[pval(p),p.data.label+' · '+p.code+' v'+p.rev+(p.olderParts?' (이전 부품 규격)':'')]),'상품 선택');
  const r=await fetch('/api/optical-visits'),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'매장 직원 인증 필요');
  sel('customer',j.customers.map(c=>[c.id,c.name+(c.tail?' · '+c.tail:'')]),'고객 선택');show('customerCard',true);
  if(q.get('customer'))$('customer').value=q.get('customer');await selectCustomer()
 }
 init().catch(e=>$('state').textContent=e.message)
})();
