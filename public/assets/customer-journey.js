'use strict';
// Read-only projection of persisted records. A later record must not be silently
// attached to an older order merely because the prescriptions are identical.
const BVCustomerJourney=(()=>{
 const rows=(d,k)=>Array.isArray(d[k])?d[k]:[];
 const latest=a=>[...a].sort((a,b)=>b.id-a.id)[0]||null;
 const by=(a,id)=>a.find(x=>x.id===Number(id))||null;
 const day=t=>t?new Date(t).toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'}):'';
 const plus=(d,n)=>{const t=new Date(d+'T00:00:00Z');t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10)};
 const link=(page,params)=>page+'?'+new URLSearchParams(params);
 // Follow-up may only select an exact persisted pair or a uniquely linked care record.
 function followupSelection(d,kind,id){
  const pairs=rows(d,'pairs'),orders=rows(d,'orders');
  const matches=kind==='pair'?pairs.filter(p=>p.id===Number(id)):kind==='care'?pairs.filter(p=>p.record?.care===Number(id)):[];
  const pair=matches.length===1?matches[0]:null,order=pair?by(orders,pair.record?.order):null;
  return order?{order:order.id,pair:pair.id}:{order:'new',pair:null};
 }
 // A quote can have multiple explicitly linked items; never choose a nearby order.
 function quoteOrders(d,id){if(!d||!Number.isInteger(id)||id<1)return [];return rows(d,'orders').filter(o=>Number.isInteger(o.id)&&o.id>0&&o.calc?.master?.sourceQuote?.reviewed===true&&o.calc.master.sourceQuote.id===id).sort((a,b)=>b.id-a.id)}
 function derive(d,selection,today=day(new Date()),pairId=null,explicitVisitId=null){
  const orders=rows(d,'orders'),visits=rows(d,'visits'),pairs=rows(d,'pairs'),cid=d.customer.id;
  const order=selection==='new'?null:selection!=null?by(orders,selection):latest(orders);
  const orderPairs=order?pairs.filter(p=>p.record.order===order.id):[];
  const pair=pairId!=null?by(orderPairs,pairId):latest(orderPairs);
  const visitId=pair?.record.visit??order?.calc?.master?.visit;
  const newest=latest(visits),explicit=!order&&explicitVisitId!==null,visit=order?by(visits,visitId):explicit?by(visits,explicitVisitId):newest;
  const final=!!(visit?.exam_id&&visit.record?.final);
  const fit=order?(pair?.record.fitting?by(rows(d,'fittings'),pair.record.fitting):latest(rows(d,'fittings').filter(f=>f.workorder_id===order.id))):null;
  const size=latest(rows(d,'sizes')),pos=order?latest(rows(d,'pos').filter(x=>x.order_id===order.id&&!x.void_at)):null;
  const care=pair?.record.care?by(rows(d,'cares'),pair.record.care):null;
  const eyewear=link('eyewear.html',{customer:cid,...(pair?{pair:pair.id}:order?{order:order.id,...(final?{visit:visit.id}:{})}: {})});
  const master=explicit&&!final?null:link('master-order.html',{customer:cid,...(final?{visit:visit.id}:{}),...(order?{order:order.id}:{})});
  const stages=[
   {label:'고객 등록 · 동의',state:'done',detail:'고객 #'+cid,href:link('profile.html',{id:cid})},
   {label:'안면 측정',state:size?'done':'pending',detail:size?'최근 유효 측정 #'+size.id+' · '+day(size.measured_at)+' · 얼굴 폭 '+size.face_width+' mm (고객 공통)':'유효 측정 기록 없음',href:link('measure.html',{customer:cid})},
   {label:'검안',state:final?'done':visit?'review':'pending',detail:final?'확정 기록 #'+visit.id:visit?'기록 #'+visit.id+' · 미확정':order?'지시서에 확정 검안 연결 없음':'확정 검안 없음',href:link('exam.html',{customer:cid})},
   {label:'제품 · 가공 지시',state:order?'done':'pending',detail:order?'#'+order.id+' · '+order.frame+' / '+(order.lens||'렌즈 미기록')+(order.calc?.master?' · 등록 상품':' · 기존 지시서')+(order.calc?.master?.sourceQuote?.reviewed===true?' · 연결 견적 '+order.calc.master.sourceQuote.no:''):explicit&&!final?'선택한 검안이 미확정이거나 원본 없음 · 확정 후 가공':'등록 상품과 실측값으로 지시서 발행',href:master},
   {label:'피팅',state:fit?'done':'pending',detail:fit?'피팅 #'+fit.id:'연결된 피팅 기록 없음',href:order?link('fit.html',{customer:cid,order:order.id}):null},
   {label:'인도 · 안경 등록',state:pair?'done':'pending',detail:pair?'안경 #'+pair.id+' · '+pair.day:'연결된 인도 기록 없음',href:order?eyewear:null},
  ];
  for(const n of [7,30]){
   const check=pair&&latest((pair.checks||[]).filter(c=>String(c.record.stage)===String(n)));
   const due=pair?plus(pair.day,n):null, legacy=n===7&&care;
   const done=!!(check||legacy?.done_at);
   stages.push({label:n+'일 착용 확인',state:done?'done':!due?'pending':due<=today?'due':'scheduled',detail:check?'확인 #'+check.id+' · '+check.day:legacy?.done_at?'기존 확인 #'+legacy.id+' · '+day(legacy.done_at):due?due+(legacy?' · 기존 일정 연결됨':''):'인도 후 일정 생성',href:pair?eyewear:null});
  }
  return {order,visit,newest,stages,pos,sale:pair?.record.sale||null,orders:[...orders].sort((a,b)=>b.id-a.id),master};
 }
 function mount(root,d){
  const el=(tag,t)=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;return n};
  const line=(t)=>{const n=el('div',t);n.className='note';return n};
  const heading=el('h3','고객 업무 흐름'),select=el('select'),body=el('div');
  select.setAttribute('aria-label','진행 건 선택');select.style.cssText='width:100%;margin:8px 0 12px;padding:8px;border:1px solid var(--line);border-radius:8px;font-size:15px';
  const init=derive(d);select.add(new Option('새 업무 / 검안 기준','new'));for(const o of init.orders)select.add(new Option('#'+o.id+' · '+o.frame,o.id));
  select.value=init.order?.id??'new';root.replaceChildren(heading,select,body);root.hidden=false;
  const stat={done:'기록 있음',review:'확인 필요',pending:'미연결',due:'확인 필요',scheduled:'예정'};
  function render(){
   const s=derive(d,select.value);body.replaceChildren();
   for(const [i,x] of s.stages.entries()){
    const row=el('div');row.style.cssText='padding:10px 0;border-top:1px solid var(--line2)';
    const top=el('div');top.style.cssText='display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap';
    const title=el('strong',(i+1)+' · '+x.label),status=el('span',stat[x.state]);status.className='note';status.style.color=x.state==='done'?'var(--good)':x.state==='review'||x.state==='due'?'#8a5a00':'var(--muted)';top.append(title,status);row.append(top,line(x.detail));
    if(x.href&&i>0){const a=el('a',x.state==='done'?'기록 / 업무 열기':'업무 열기');a.className='note';a.href=x.href;row.append(a)}body.append(row)
   }
   body.append(line(s.pos?'외부 POS 참조 연결됨 · '+s.pos.provider+' / '+s.pos.receipt+' / '+s.pos.line:s.sale?'기존 판매 기록 #'+s.sale:'판매 참조 미연결 (결제 여부와 별개)'));
   if(s.order){const a=el('a','외부 판매 참조 관리');a.href=s.master;a.className='note';body.append(a)}
   const a=el('a','고객 앱 초대 · 착용 응답');a.href=link('customer-enrollment.html',{customer:d.customer.id});a.className='btn ghost';a.style.marginTop='12px';body.append(a);
   const history=el('details');history.style.marginTop='14px';history.append(el('summary','최근 검안 원본'));
   const fmt=x=>x==null?'—':String(x);
   const acu=x=>x?'우 '+fmt(x.R)+' / 좌 '+fmt(x.L)+(Object.hasOwn(x,'B')?' / 양안 '+fmt(x.B):'')+' · '+fmt(x.distanceCm)+' cm':'미기록';
   for(const v of [...rows(d,'visits')].sort((a,b)=>b.id-a.id).slice(0,10)){
    const r=v.record||{},b=r.basic,entry=el('div');entry.style.cssText='border-top:1px solid var(--line2);padding:8px 0';
    entry.append(el('strong','#'+v.id+' · '+day(v.created_at)+' · '+(v.exam_id&&r.final?'확정':'미확정')));
    if(b){if(b.intakeRef)entry.append(line('손님 앱 문진 #'+b.intakeRef));if(b.selfRefs?.length)entry.append(line('손님 앱 참고 원본 #'+b.selfRefs.join(', #')));if(b.detail)entry.append(line('상세 비교 '+b.detail.trials.length+'회 · 기능검사 '+b.detail.functional.length+'회'));entry.append(line('나안 '+acu(b.unaided)),line('현용 '+acu(b.habitual)),line('교정 '+acu(b.corrected)),line('근용 '+acu(b.near?.acuity)),line('타각 방법 '+(b.objective?.method||'미기록')+' · 장비 출력 '+(b.imports?.length||0)+'회 · 시표 원본 '+(b.chartRuns?.length||0)+'회'+(b.hold?' · 검사자 보류':'')));
     for(const item of b.imports||[])entry.append(line('장비 · '+item.kind+' / '+item.source+' · '+item.readings.length+'행 · 선택 '+Object.entries(item.selected).map(([k,v])=>k+' '+v+'행').join(', ')));
     for(const run of b.chartRuns||[]){entry.append(line('시표 · '+run.step+' · '+run.type+' · '+run.trials.length+'개 응답 · 거리 '+fmt(run.calibration?.distanceCm)+' cm · '+(run.display?'환자 분리 화면':'매장 화면')+' · '+run.ended))}
    }else entry.append(line([r.depth?'TrueDepth':'',r.objective?'타각':'',r.subjective?'자각':''].filter(Boolean).join(' · ')||'상세 기록'));
    history.append(entry)
   }
   if(!rows(d,'visits').length)history.append(line('검안 기록 없음'));
   body.append(history);
  }
  select.onchange=render;render();
 }
 return {derive,mount,followupSelection,quoteOrders};
})();
if(typeof module!=='undefined')module.exports=BVCustomerJourney;
