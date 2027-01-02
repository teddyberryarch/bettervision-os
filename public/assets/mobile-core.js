'use strict';
// One transport, one set of OS contracts. No prescription computation or second database.
const BVMobile=(()=>{
 const P=typeof module!=='undefined'?require('./previsit-core'):BVPrevisit;
 const S=typeof module!=='undefined'?require('./self-evidence-core'):BVSelfEvidence;
 const Q=typeof module!=='undefined'?require('./consumer-catalog'):BVConsumer;
 const role=v=>v==='store'?'store':'customer';
 const customerPath='/api/identity/customer/';
 const paths={me:customerPath+'me',login:customerPath+'login',logout:customerPath+'logout',intake:customerPath+'previsit',evidence:customerPath+'self-evidence',feedback:customerPath+'feedback',reservations:customerPath+'reservations',availability:customerPath+'reservations/availability',cancelReservation:customerPath+'reservations/cancel',favorite:customerPath+'favorite',customerAS:customerPath+'as',aftercareResponse:customerPath+'aftercare/respond',care:'/api/identity/care',asProgress:'/api/identity/care/as/progress',careJudge:'/api/identity/care/aftercare/judge',crm:'/api/identity/crm',crmSegment:'/api/identity/crm/segment',crmContact:'/api/identity/crm/contact',activate:'/api/identity/activate',staffLogin:'/api/login',staffLogout:'/api/logout',staffMe:'/api/me',staffCustomers:'/api/optical-visits',staffCustomerList:'/api/identity/pro/customers',proRegister:'/api/identity/pro/register',proFrameMatch:'/api/identity/pro/frame-match',staffReservations:'/api/identity/reservations',checkInReservation:'/api/identity/reservations/check-in',completeReservation:'/api/identity/reservations/complete',inbox:'/api/identity/feedback',seen:'/api/identity/feedback/seen',invite:'/api/identity/invite-customer',catalog:'/api/catalog',booking:'/api/bookings',inventory:'/api/inventory',workorders:'/api/identity/pro/workorders',workorderProgress:'/api/identity/pro/workorder-progress',frameMatch:customerPath+'frame-match',pickups:customerPath+'pickups',cancelPickup:customerPath+'pickups/cancel',staffPickups:'/api/identity/pickups',progressPickup:'/api/identity/pickups/progress',proOverview:'/api/identity/pro/overview',proExamToday:'/api/identity/pro/exam-today',examHandoffs:'/api/identity/pro/exam-handoffs',proEntry:'/api/identity/pro/entry'};
 const check=(v,m)=>{if(!v)throw Error(m)};
 const id=v=>{const n=Number(v);check(Number.isInteger(n)&&n>0&&n<=2147483647,'고객 또는 기록을 선택하세요.');return n};
 // A single-use, short-lived navigation hint; never persist records or credentials.
 // Read-only station projection of today's confirmed arrivals. Never infer an exam or order status.
 function stationArrivals(bookings,customers,date,store){
  if(!Array.isArray(bookings)||!Array.isArray(customers)||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||typeof store!=='string'||!store)return [];
  const valid=n=>Number.isInteger(n)&&n>0&&n<=2147483647;
  const names=new Map(customers.filter(c=>c&&valid(c.id)&&typeof c.name==='string'&&c.name.trim()).map(c=>[c.id,c.name]));
  return bookings.filter(b=>b&&b.store===store&&b.date===date&&b.status==='매장 방문'&&valid(b.id)&&valid(b.customer_id)&&names.has(b.customer_id)&&typeof b.time==='string'&&/^(?:[01]\d|2[0-3]):(?:00|30)$/.test(b.time)).map(b=>({bookingId:b.id,customerId:b.customer_id,name:names.get(b.customer_id),date:b.date,time:b.time,purpose:typeof b.purpose==='string'?b.purpose:''})).sort((a,b)=>a.time.localeCompare(b.time)||a.bookingId-b.bookingId);
 }
 // Today's registration is a discovery shortcut, not an arrival, exam status, or prescription.
 function stationNewCustomers(customers,date){
  if(!Array.isArray(customers)||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return [];
  return customers.filter(c=>c&&Number.isInteger(c.id)&&c.id>0&&c.id<=2147483647&&typeof c.name==='string'&&c.name.trim()&&typeof c.created_at==='string'&&Number.isFinite(Date.parse(c.created_at))&&new Date(c.created_at).toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'})===date).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||b.id-a.id).map(c=>({id:c.id,name:c.name,created_at:c.created_at}));
 }
 // No clinical numbers in this projection; reject stale or malformed lists.
 function examTodayRows(payload,date,store){
  const valid=n=>Number.isInteger(n)&&n>0&&n<=2147483647;
  if(!payload||payload.ok!==true||payload.date!==date||payload.store!==store||typeof payload.truncated!=='boolean'||!Array.isArray(payload.items)||payload.items.length>100)return null;
  const ids=new Set(),rows=[];
  for(const x of payload.items){
   if(!x||!valid(x.id)||!valid(x.customer_id)||ids.has(x.id)||typeof x.name!=='string'||!x.name.trim()||!(x.exam_id===null||valid(x.exam_id))||typeof x.created_at!=='string')return null;
   const stamp=new Date(x.created_at);
   if(!Number.isFinite(stamp.getTime())||stamp.toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'})!==date)return null;
   ids.add(x.id);rows.push({id:x.id,customerId:x.customer_id,name:x.name,created_at:x.created_at,confirmed:x.exam_id!==null});
  }
  return rows;
 }
   const orderStages={issued:'가공 확인 전',making:'가공 중',made:'가공 완료 · 피팅 확인',fitted:'피팅 기록 · 인도 확인',delivered:'인도 완료',unknown:'기타 상태'};
  function orderStage(o){
   if(o?.progress==='인도 완료')return 'delivered';
   if(o?.progress==='피팅 기록')return 'fitted';
   if(o?.progress!=='가공 지시서 발행')return 'unknown';
   if(['발행','검토용'].includes(o.status))return 'issued';
   if(o.status==='가공 중')return 'making';
   if(o.status==='가공 완료')return 'made';
   return 'unknown';
  }
  function orderNext(o){const s=orderStage(o);return s==='issued'?'가공 중':s==='making'?'가공 완료':null}
  const resumeKey='bv-mobile-return-v1',resumeMaxAge=2*60*60*1000;
 const resumeKeyFor=station=>station?'bv-mobile-return-exam-v1':resumeKey;
 const resumePages=new Set(['home','customers','workflow','care','crm','bookings','orders','inventory','desk','supply','finance','notices','ops']);
 function makeResume({scope,page,customer,order,followup},now=Date.now()){
  if(typeof scope!=='string'||!scope||scope.length>400||!resumePages.has(page))return null;
  const numeric=v=>Number.isInteger(v)&&v>0&&v<=2147483647;
  const selected=page==='workflow'&&numeric(customer)?customer:null;
  if(page==='workflow'&&!selected)return null;
  const choice=selected?(order==='new'?'new':numeric(Number(order))?Number(order):null):null;
  const focus=selected&&followup&&['pair','care','booking','pickup','quote','exam'].includes(followup.kind)&&numeric(followup.id)?{kind:followup.kind,id:followup.id}:null;
  return {v:1,scope,page,customer:selected,order:choice,followup:focus,at:now};
 }
 function readResume(raw,scope,now=Date.now()){
  if(typeof raw!=='string'||raw.length>1200||!scope)return null;
  try{const v=JSON.parse(raw);if(!v||v.v!==1||v.scope!==scope||!Number.isFinite(v.at)||now-v.at<0||now-v.at>resumeMaxAge)return null;return makeResume(v,v.at)}catch{return null}
 }
 const uuid=()=>{const c=globalThis.crypto;if(c.randomUUID)return c.randomUUID();const a=c.getRandomValues(new Uint8Array(16));a[6]=(a[6]&15)|64;a[8]=(a[8]&63)|128;const s=[...a].map(x=>x.toString(16).padStart(2,'0')).join('');return [s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20)].join('-')};
 const visitPath=v=>paths.staffCustomers+'/'+id(v);
 const intake=(form,requestId)=>({requestId,form:P.normalize(form)});
 const evidence=(v,requestId)=>({requestId,evidence:S.normalize(v)});
 const feedback=(pair,issue,requestId)=>({pair:id(pair),issue,requestId});
 function review(pre,self=[]){
  return {pre:pre?{id:pre.id,form:P.normalize(pre.form),available:!!pre.fresh&&!pre.consumed,created_at:pre.created_at}:null,self:self.map(x=>({id:x.id,description:S.describe(x.evidence),created_at:x.created_at})),label:'고객 자기보고·자가측정 참고 기록 (안경사 실측/확정값 아님)'};
 }
 // BVDepth existing output is not equated to PD or face width. Preserve original
 // format and show explicit review; user enters separate confirmed reference values.
 function depthReview(v){
  const ranges={gapMM:[40,85],distanceMM:[350,450],rangeMM:[0,2],width8MM:[60,220],width14MM:[60,220],relief8MM:[-20,60],relief14MM:[-20,60]};
  check(v&&['BV-FIT-1','BV-FIT-2'].includes(v.format)&&v.samples===12,'BVDepth 12회 측정 결과만 가져올 수 있습니다.');
  for(const [key,[lo,hi]] of Object.entries(ranges))check(typeof v[key]==='number'&&Number.isFinite(v[key])&&v[key]>=lo&&v[key]<=hi,'BVDepth 수치 확인: '+key);
  return {format:v.format,values:Object.fromEntries(Object.keys(ranges).map(k=>[k,v[k]])),landmarks:v.format==='BV-FIT-2'?Object.entries(v.landmarks||{}).filter(([k,n])=>['nose','temples','leftEar','rightEar'].includes(k)&&typeof n==='number'&&Number.isFinite(n)):[]};
 }
 // BVDepth 0.7 shipped BV1 / BF1 in its original td-lab.html and try-on.html.
 // Same checksum, numeric range and three-run distance consistency rules.
 // Neither code is a full 12-sample JSON record, a prescription, or a confirmed PD.
 function depthCodeReview(input){
  const lines=input.split(/\s+/);
  if(/^BV1/i.test(input)){
   check(lines.length===3,'BV1 코드 3개를 한 번에 입력하세요.');
   const rows=lines.map((code,i)=>{
    const m=/^BV1-?(\d{3})-?(\d{3})-?(\d{3})-?(\d{2})$/i.exec(code);
    const error=(i+1)+'회차 BV1 코드의 숫자·자릿수·검증값을 확인하세요.';
    check(m,error);const [g,d,w,c]=m.slice(1).map(Number);
    check((31*g+17*d+7*w)%97===c&&g>=400&&g<=850&&d>=250&&d<=550&&w<=20,error);
    return {gapTenths:g,distanceMM:d,spreadTenths:w};
   });
   const gaps=rows.map(r=>r.gapTenths),distances=rows.map(r=>r.distanceMM),range=a=>Math.max(...a)-Math.min(...a);
   const distanceRangeMM=range(distances);check(distanceRangeMM<=15,'BV1 촬영 거리 차이가 '+distanceRangeMM+' mm입니다. 거리를 맞춰 세 번 다시 측정하세요.');
   return {format:'BV1',values:{medianGapMM:gaps.slice().sort((a,b)=>a-b)[1]/10,gapRangeMM:range(gaps)/10,distanceRangeMM,observations:rows.map(r=>({gapMM:r.gapTenths/10,distanceMM:r.distanceMM,spreadMM:r.spreadTenths/10}))},landmarks:[],duplicate:new Set(rows.map(r=>JSON.stringify(r))).size<3};
  }
  if(/^BF1/i.test(input)){
   check(lines.length===1,'BF1 코드는 하나만 입력하세요.');
   const m=/^BF1-?(\d{4})-?(\d{4})-?(\d{3})-?(\d{3})-?(\d{2})$/i.exec(input);
   const error='BF1 코드의 숫자·자릿수·검증값을 확인하세요.';
   check(m,error);const [a,b,c,d,k]=m.slice(1).map(Number);
   check([a,b].every(n=>n>=600&&n<=2200)&&c<=800&&d<=800&&(7*a+13*b+19*c+31*d)%97===k,error);
   return {format:'BF1',values:{width8MM:a/10,width14MM:b/10,relief8MM:(c-200)/10,relief14MM:(d-200)/10},landmarks:[]};
  }
  return null;
 }
 // File/text import is a local reference only. No optical conversion or API write.
 const depthInputMax=262144;
 function depthReviewText(raw){
  check(typeof raw==='string'&&raw.length<=depthInputMax&&new TextEncoder().encode(raw).length<=depthInputMax,'BVDepth JSON 크기는 256KB 이하로 제한합니다.');
  const input=raw.replace(/^\uFEFF/,'').trim();check(input,'BVDepth JSON 파일 또는 측정 코드를 입력하세요.');
  const code=depthCodeReview(input);if(code)return code;
  let value;try{value=JSON.parse(input)}catch{throw Error('BVDepth JSON 형식을 확인하세요.')}
  return depthReview(value);
 }
 function staffLinks(customer,final,order){
  const c=id(customer),v=final?id(final):null,o=order?id(order):null;
  return [
   ['접객 · 고객 동의','/profile.html?id='+c],
   ['안면 측정','/measure.html?customer='+c],
   ['검안','/exam.html?customer='+c],
   ['테 판정 · 가공','/master-order.html?customer='+c+(v?'&visit='+v:'')+(o?'&order='+o:'')],
   ['피팅','/fit.html?customer='+c+(o?'&order='+o:'')],
   ['인도 · 안경별 착용','/eyewear.html?customer='+c+(o?'&order='+o:'')],
   ['고객 초대 · 사후관리','/customer-enrollment.html?customer='+c]
  ];
 }
 // Demo is explicitly synthetic and in-memory. Shared mock instance supports a
 // customer -> staff contract rehearsal without touching the real OS.
 function demo({seed=false,completed=false,ordersSample=false}={}){
  const stamp=()=>new Date().toISOString(),c={id:101,name:'가상 고객',store:'테스트점'},pairs=[{id:201,frame:'BV 데모 프레임',lens:'가상 단초점',created_at:stamp()}];
  const baseProducts=[{sku:'DEMO-01',name:'가상 클래식 프레임',cat:'대중 라인',price:0,material:'아세테이트',fit:'표준',sizes:['S','M','L']},{sku:'DEMO-02',name:'가상 디자인 프레임',cat:'디자인 라인',price:0,material:'아세테이트',fit:'넓은 전면',sizes:['M','L']},{sku:'DEMO-03',name:'가상 아틀리에 프레임',cat:'아틀리에',price:0,material:'맞춤 사양',fit:'개별 상담',sizes:['맞춤']}];
  const products=[...baseProducts,...Q.sampleCatalog()],demoPickups=[];
  let seq=300,pre=null,self=[],responses=[],bookings=[],staff=false,customer=false,stage=0,order=null,professional=[],history=[],favorites=[],cases=[],prefs={reminder:true,productNews:false},crm={segment:'신규',next:'방문 안내',updated_at:null},stockLog=[];
  const inventory=baseProducts.flatMap(p=>p.sizes.map((size,i)=>({sku:p.sku,size,count:size==='맞춤'?1:3-i})));
  const caseStates=['접수','확인','방문 안내','완료'];
  if(seed||completed||ordersSample){pre={id:301,form:{format:P.format,age:38,use:'vdt',glasses:true,symptoms:['screen-fatigue','fit'],risk:[],riskStatus:'answered'},created_at:stamp(),fresh:true,consumed:false};self=[{id:302,evidence:{format:S.format,kind:'face',method:'known',pdMm:63,faceWidthMm:140},created_at:stamp()}];responses=[{id:303,pair_id:201,issue:'코 눌림',created_at:stamp(),seen_at:null}];bookings=[{id:304,store:c.store,date:'2027-01-02',time:'14:00',name:c.name,customer_id:c.id,status:'예약 접수'}];seq=304}
  const requests=new Map(),registered=new Map(),handoffs=[];
  function save(kind,b,fn){const key=b.requestId,old=requests.get(key);check(typeof key==='string'&&key.length===36,'요청 ID 확인');if(old){check(old.kind===kind&&old.signature===JSON.stringify(b),'다른 요청입니다.');return old.value}const result=fn();requests.set(key,{kind,signature:JSON.stringify(b),value:result});return result}
  async function request(path,b){
   const url=new URL(path,'https://demo.invalid'),p=url.pathname,out=v=>({ok:true,...v});
   if(p===paths.catalog)return out({stores:[c.store],catalog:products,frameSpecs:Q.specs});
   if(p==='/api/trend')return out({days:30,items:[{rank:1,name:'로마 클래식'},{rank:2,name:'로마 라운드'},{rank:3,name:'로마 와이드'}]});
   if(p===paths.booking){if(b){check(b.store===c.store&&b.date&&b.time&&b.name,'예약 정보를 확인하세요.');check(bookings.filter(x=>x.date===b.date&&x.time===b.time&&x.status!=='예약 취소').length<2,'마감(정원 초과)');const booking={id:++seq,...b,customer_id:c.id,status:'예약 접수'};bookings.push(booking);return out({booking})}const date=url.searchParams.get('date');return out(staff?{bookings:bookings.filter(x=>!date||x.date===date),cap:2}:{slots:{},cap:2})}
   if(p===paths.activate)return out({kind:'customer'});
   if(p===paths.login){customer=true;return out({})}
   if(p===paths.logout){customer=false;return out({})}
   if(p===paths.staffLogin){staff=true;return out({role:'store',store:c.store,username:'synthetic'})}
   if(p===paths.staffLogout){staff=false;return out({})}
   if(p===paths.staffMe)return out({authOn:true,user:staff?{role:'store',store:c.store,permission:'optical',username:'synthetic'}:null});
   if(p.startsWith(customerPath)){
    if(!customer)throw Object.assign(Error('로그인 필요'),{status:401});
   if(p===paths.me)return out({...Q.profile(),quotes:[{id:1,no:'DEMO-Q01',created_at:'2026-09-01',total:309000,status:'발행'}],pickups:[...demoPickups],customer:{name:c.name,store:c.store},pairs,previsit:pre,selfEvidence:[...self],feedback:[...responses],demoBookings:[...bookings],demoOrder:order?{...order}:null,demoFavorites:[...favorites],demoCases:cases.map(x=>({...x})),demoPrefs:{...prefs}});
    if(p===paths.availability){const date=url.searchParams.get('date'),time=url.searchParams.get('time');check(/^\d{4}-\d{2}-\d{2}$/.test(date||'')&&/^(?:[01]\d|2[0-3]):(?:00|30)$/.test(time||''),'예약 정보를 확인하세요.');return out({date,time,cap:2,remaining:Math.max(0,2-bookings.filter(x=>x.date===date&&x.time===time&&x.status!=='예약 취소').length)})}
    if(p===paths.frameMatch)return out({reference:true,items:Q.sampleMatch(b,products)});
    if(p===paths.pickups)return save('pickup',b,()=>{check(b.date&&b.items?.length&&(!b.pair||pairs.some(x=>x.id===b.pair)),'상품 요청 확인');const items=Q.estimate(products,b.items);const x={id:++seq,store:c.store,customer_id:c.id,name:c.name,items:items.map(y=>y.name+' ×'+y.qty).join(' / '),mobile_items:b.items,mobile_pair_id:b.pair,date:b.date,status:'상담 접수',created_at:stamp()};demoPickups.push(x);return out({pickup:x})});
    if(p===paths.cancelPickup){const x=demoPickups.find(y=>y.id===b.id);check(x&&['상담 접수','상담 확인','예약','주문 접수','취소'].includes(x.status),'신청 확인');x.status='취소';return out({pickup:x})}
    if(p===paths.intake)return save('intake',intake(b.form,b.requestId),()=>{pre={id:++seq,form:P.normalize(b.form),created_at:stamp(),fresh:true,consumed:false};return out({id:pre.id})});
    if(p===paths.evidence)return save('evidence',evidence(b.evidence,b.requestId),()=>{const e=S.normalize(b.evidence),slot=S.slot(e);self=self.filter(x=>S.slot(x.evidence)!==slot);const item={id:++seq,evidence:e,created_at:stamp()};self.push(item);return out({id:item.id})});
    if(p===paths.feedback)return save('feedback',b,()=>{check(pairs.some(x=>x.id===b.pair),'본인 안경만 선택');const item={id:++seq,pair_id:b.pair,issue:b.issue,created_at:stamp(),seen_at:null};responses.push(item);return out({id:item.id})});
   }
   if(!staff)throw Object.assign(Error('직원 로그인 필요'),{status:401});
   if(p===paths.proFrameMatch){check(b&&(b.customerId===c.id||registered.has(b.customerId))&&typeof b.face==='number'&&b.face>=120&&b.face<=155&&typeof b.temple==='number'&&b.temple>=130&&b.temple<=155&&typeof b.pd==='number'&&b.pd>=30&&b.pd<=100,'고객과 참고 치수를 확인하세요.');return out({customerId:b.customerId,store:c.store,reference:true,items:Q.sampleMatch(b,products)});}
   if(p===paths.workorders){return out({items:order?[{id:order.id,customer_id:c.id,store:c.store,name:c.name,sku:order.sku,frame:order.frame,lens:order.lens,status:order.fabricationStatus||'발행',progress:stage>=6?'인도 완료':stage>=5?'피팅 기록':'가공 지시서 발행',displayStatus:stage>=6?'인도 완료':stage>=5?'피팅 기록':order.fabricationStatus==='가공 완료'?'가공 완료 · 피팅 대기':order.fabricationStatus==='가공 중'?'가공 중':'가공 지시서 발행',quoteRef:order.quoteRef,created_at:order.created_at}]:[]})}
   if(p===paths.workorderProgress){const rows=(await request(paths.workorders)).items,o=rows.find(x=>x.id===b.orderId&&x.customer_id===b.customerId),next=orderNext(o);check(o&&b.confirmed===true&&b.from===o.status&&b.to===next,'가상 가공 상태를 확인하세요.');order.fabricationStatus=b.to;return out({orderId:o.id,status:b.to,changed:true})}
   if(p===paths.staffPickups)return out({pickups:demoPickups.map(x=>({...x}))});
   if(p===paths.progressPickup){const x=demoPickups.find(y=>y.id===b.id);check(x&&((x.status==='상담 접수'&&['상담 확인','취소'].includes(b.status))||(x.status==='상담 확인'&&['상담 완료','취소'].includes(b.status))||(x.status===b.status&&['상담 확인','상담 완료','취소'].includes(b.status))),'상담 진행 순서 확인');x.status=b.status;return out({pickup:{...x}})}
   if(p===paths.proOverview){const date=url.searchParams.get('date')||new Date().toISOString().slice(0,10);return out({store:c.store,date,from:date.slice(0,7)+'-01',sales:{total:309000,byCat:{'테':{qty:1,amt:189000},'렌즈':{qty:1,amt:120000}}},series:[{date,amount:309000,qty:2}],monthNet:309000,supply:[{id:1,sku:'X10',name:'안경 케이스',qty:8,status:'입고 대기'}],restock:[{sku:'X11',name:'안경 클리너 세트',stock:3,sold30:12,suggest:15}],notices:[{id:1,kind:'운영 안내',title:'파일럿 상품 재고 확인',body:'합성 예시: 실제 발주 또는 비용이 발생하지 않습니다.',created_at:stamp()}],pickups:demoPickups.map(x=>({...x})),quotes:[{id:1,no:'DEMO-Q01',name:c.name,customer_id:c.id,total:309000,status:'발행',valid_until:'2027-01-09'}]})}
   if(p===paths.examHandoffs){
    const date=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
    if(!b)return out({store:c.store,date,items:handoffs.filter(x=>x.date===date&&x.status!=='cancelled').map(({date,...x})=>({...x})),truncated:false});
    const who=b.customerId===c.id?c:registered.get(b.customerId)?.customer;check(who&&['send','receive','cancel'].includes(b.action),'가상 전달 고객 확인');
    if(b.action==='send'){let row=handoffs.find(x=>x.customerId===who.id&&x.date===date&&x.bookingId===b.bookingId&&x.status!=='cancelled');const changed=!row;if(!row){row={id:++seq,customerId:who.id,bookingId:b.bookingId,status:'waiting',name:who.name,created_at:stamp(),date};handoffs.push(row)}return out({requestId:row.id,customerId:who.id,bookingId:row.bookingId,status:row.status,changed})}
    const row=handoffs.find(x=>x.id===b.requestId&&x.customerId===who.id&&x.date===date);check(row?.status==='waiting','이미 처리된 전달 요청입니다.');row.status=b.action==='receive'?'received':'cancelled';return out({requestId:row.id,customerId:who.id,bookingId:row.bookingId,status:row.status,changed:true});
   }
   if(p===paths.proExamToday)return out({ok:true,store:c.store,date:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'}),items:[],truncated:false});
   if(p===paths.proRegister){
     const policy={version:'demo-v0.1',requiredText:'측정·검안·구매·사후 확인 기록 보관 및 안경 맞춤 관리 (가상 시연)',marketingText:'검사 시기·교체 시기·혜택 안내 (가상 시연)'};
     if(!b)return out({store:c.store,...policy});
     check(b.version===policy.version&&b.required===true&&typeof b.marketing==='boolean','가상 동의 기록을 확인하세요.');
     const name=typeof b.name==='string'?b.name.trim().replace(/\s+/g,' '):'',phone=typeof b.phone==='string'?b.phone.replace(/[^0-9]/g,''):'';
     check(name.length>0&&name.length<=60&&/^[0-9 -]+$/.test(b.phone)&&/^0\d{8,10}$/.test(phone),'가상 이름과 전화번호를 확인하세요.');
     check(!Array.from(registered.values()).some(x=>x.customer.name===name&&x.phone===phone),'같은 이름과 연락처의 가상 등록 이력이 있습니다.');
     const id=++seq,session=demo();await session.request(paths.staffLogin,{});
     const entry={customer:{id,name,store:c.store},phone,created_at:stamp(),consentId:++seq,session};registered.set(id,entry);
     return out({customerId:id,consentId:entry.consentId,store:c.store});
    }
    if(p===paths.staffCustomers||p===paths.staffCustomerList)return out({store:c.store,customers:[{id:c.id,name:c.name,tail:'0000',created_at:stamp()},...Array.from(registered.values()).map(x=>({id:x.customer.id,name:x.customer.name,tail:x.phone.slice(-4),created_at:x.created_at}))],basicExamFormat:'BV-BASIC-5'});
    for(const [id,x] of registered)if(p===visitPath(id)){const d=await x.session.request(visitPath(101));return {...d,customer:x.customer,consentId:x.consentId};}
   if(p===visitPath(c.id))return out({customer:c,consentId:1,previsit:pre,selfEvidence:[...self],visits:[],previousFinal:null,demoStage:stage,demoProfessional:professional.map(x=>({...x})),demoOrder:order?{...order}:null,demoHistory:[...history],demoFavorites:[...favorites],demoCRM:{...crm},demoCases:cases.map(x=>({...x}))});
   if(p===paths.inbox)return out({items:responses.map(x=>({...x,name:c.name,customer_id:c.id}))});
   if(p===paths.seen){const item=responses.find(x=>x.id===b.id);check(item,'응답 없음');item.seen_at=stamp();return out({})}
   if(p===paths.invite)return out({username:'demo-customer',code:'가상 초대 코드 — 실제 사용 불가',expiresMinutes:15});
   throw Object.assign(Error('이 경로는 실제 파일럿 또는 해당 단계 화면에서 지원됩니다.'),{status:404});
  }
  function advance(n,data={},customerId=c.id){
    if(customerId!==c.id){check(staff&&registered.has(customerId),'가상 고객 선택 확인');return registered.get(customerId).session.advance(n,data)}
   check(staff,'직원 로그인 필요');check(Number(n)===stage&&stage<7,'가상 단계는 순서대로 진행하세요.');
   if(n===0){check(data.confirmed===true,'가상 고객 동의 확인이 필요합니다.');if(pre)pre={...pre,consumed:true};const b=bookings.find(x=>x.status==='매장 방문')||bookings.find(x=>x.status==='예약 접수');if(b)b.status='매장 방문';}
   if(n===1){const pd=Number(data.pd),width=Number(data.width);check(data.pd!==''&&data.width!==''&&Number.isFinite(pd)&&pd>=30&&pd<=100&&Number.isFinite(width)&&width>=70&&width<=250,'가상 안면 실측 범위를 확인하세요.');professional.push({kind:'가상 안면 실측',pd,width,created_at:stamp()});}
   if(n===2){check(data.confirmed===true,'가상 검안 완료를 확인하세요.');professional.push({kind:'가상 검안 완료',note:'시연용 상태 기록 — 처방값 없음',created_at:stamp()});}
   if(n===3){const product=products.find(x=>x.sku===data.sku);check(product&&product.sizes.includes(data.size)&&['단초점','누진','렌즈 상담'].includes(data.lens),'가상 상품·사이즈·렌즈를 선택하세요.');const item=inventory.find(x=>x.sku===data.sku&&x.size===data.size);check(item&&item.count>0,'가상 재고 부족 · 다른 사이즈 또는 입고 처리 후 진행하세요.');order={id:++seq,sku:product.sku,frame:product.name,size:data.size,lens:data.lens,status:'가공 진행',quoteRef:{id:1,no:'DEMO-Q01'},created_at:stamp()};item.count--;stockLog.push({sku:item.sku,size:item.size,delta:-1,reason:'가상 주문 #'+order.id,created_at:stamp()});}
   if(n===4){check(order&&['피팅 완료','추가 조정 필요'].includes(data.fit),'가상 피팅 결과를 선택하세요.');if(data.fit==='추가 조정 필요'){order.status='피팅 조정 중';return {stage,order:{...order}}}order.status='인도 준비';}
   if(n===5){check(order&&order.status==='인도 준비'&&data.confirmed===true,'피팅 및 가상 인도 확인이 필요합니다.');order.status='인도 완료';pairs.push({id:++seq,order_id:order.id,frame:order.frame,lens:'가상 '+order.lens,created_at:stamp()});bookings=bookings.map(x=>x.status==='매장 방문'?{...x,status:'방문 완료'}:x);crm={segment:'인도 고객',next:'착용 상태 확인',updated_at:stamp()};}
   if(n===6){check(data.confirmed===true,'가상 후속 관리 확인이 필요합니다.');}
   history.push({stage:n,created_at:stamp()});stage++;return {stage,order:order?{...order}:null};
  }
  function favorite(sku){check(customer,'고객 로그인 필요');check(products.some(x=>x.sku===sku),'가상 상품을 선택하세요.');favorites=favorites.includes(sku)?favorites.filter(x=>x!==sku):[...favorites,sku];return [...favorites]}
  function checkin(id){check(staff,'직원 로그인 필요');const b=bookings.find(x=>x.id===Number(id));check(b,'예약을 선택하세요.');check(b.status==='예약 접수','접수된 예약만 방문 처리할 수 있습니다.');b.status='매장 방문';return {...b}}
  function finishBooking(id){check(staff,'직원 로그인 필요');const b=bookings.find(x=>x.id===Number(id));check(b,'예약을 선택하세요.');if(b.status==='방문 완료')return {...b};check(b.status==='매장 방문','방문 확인 후에만 완료할 수 있습니다.');b.status='방문 완료';return {...b}}
  function cancelBooking(id){check(customer,'고객 로그인 필요');const b=bookings.find(x=>x.id===Number(id));check(b&&b.status==='예약 접수','접수 상태의 본인 예약만 취소할 수 있습니다.');b.status='예약 취소';return {...b}}
  function createCase(pairId,reason){check(customer,'고객 로그인 필요');check(pairs.some(x=>x.id===Number(pairId)),'본인 인도 안경만 선택하세요.');check(['피팅 조정','렌즈 불편','프레임 수리','기타 상담'].includes(reason),'상담 항목을 선택하세요.');const x={id:++seq,pair_id:Number(pairId),reason,status:'접수',created_at:stamp(),updated_at:stamp()};cases.push(x);return {...x}}
  function nextCase(id){check(staff,'직원 로그인 필요');const x=cases.find(x=>x.id===Number(id)),n=caseStates.indexOf(x?.status);check(x&&n>=0&&n<caseStates.length-1,'진행 가능한 상담을 선택하세요.');x.status=caseStates[n+1];x.updated_at=stamp();return {...x}}
  function settings(data){check(customer,'고객 로그인 필요');prefs={reminder:data.reminder===true,productNews:data.productNews===true};return {...prefs}}
  function stock(){check(staff,'직원 로그인 필요');return {items:inventory.map(x=>({...x,name:products.find(p=>p.sku===x.sku).name})),log:stockLog.map(x=>({...x}))}}
  function adjustStock(sku,size,delta,reason){check(staff,'직원 로그인 필요');const x=inventory.find(i=>i.sku===sku&&i.size===size);check(x&&[1,-1].includes(delta)&&['가상 입고','가상 재고 조정'].includes(reason)&&x.count+delta>=0,'재고 및 수량을 확인하세요.');x.count+=delta;stockLog.push({sku,size,delta,reason,created_at:stamp()});return {...x}}
  function crmUpdate(segment,next){check(staff,'직원 로그인 필요');check(['신규','상담 중','인도 고객','재방문 고객'].includes(segment)&&['방문 안내','착용 상태 확인','재피팅 안내','상담 완료'].includes(next),'고객 분류와 다음 관리를 선택하세요.');crm={segment,next,updated_at:stamp()};return {...crm}}
  function operations(){check(staff,'직원 로그인 필요');return {crm:{...crm},order:order?{...order}:null,cases:cases.map(x=>({...x})),stock:stock(),bookingCount:bookings.filter(x=>x.status==='예약 접수').length,caseCount:cases.filter(x=>x.status!=='완료').length}}
  // A completed, entirely synthetic showcase; use the same transitions as the hands-on demo.
  if(ordersSample&&!completed){staff=true;advance(0,{confirmed:true});advance(1,{pd:64,width:142});advance(2,{confirmed:true});advance(3,{sku:'DEMO-01',size:'M',lens:'단초점'});staff=false;}
  if(completed){
   staff=true;customer=true;
   favorite('DEMO-01');
   advance(0,{confirmed:true});advance(1,{pd:64,width:142});advance(2,{confirmed:true});
   advance(3,{sku:'DEMO-01',size:'M',lens:'단초점'});advance(4,{fit:'피팅 완료'});
   advance(5,{confirmed:true});advance(6,{confirmed:true});
   const pair=pairs[pairs.length-1],issue={id:++seq,pair_id:pair.id,issue:'코 눌림',created_at:stamp(),seen_at:null};responses.push(issue);
   const cs=createCase(pair.id,'피팅 조정');nextCase(cs.id);nextCase(cs.id);
   staff=false;customer=false;
  }
  return {request,advance,favorite,checkin,finishBooking,cancelBooking,createCase,nextCase,settings,stock,adjustStock,crmUpdate,operations};
 }
 // A lost response must be reconciled with the same request ID before starting a changed draft.
 // Drafts are held only inside the current authenticated UI session; no browser/disk storage.
 // Only explicitly recorded PD/face width may be reused. Ear depth is not temple length.
 function matchPrefill(profile,source){
  let row=null,label='';
  if(source==='store'){row=profile?.measurement;label='매장 실측'}
  if(source==='self'){
   const self=(profile?.selfEvidence||[]).filter(x=>x?.evidence?.kind==='face').sort((a,b)=>Number(b.id)-Number(a.id))[0];
   if(self){try{const x=S.normalize(self.evidence);row={pd:x.pdMm,face_width:x.faceWidthMm};label='자가측정 참고'}catch{}}
  }
  const number=(v,lo,hi)=>{if(typeof v!=='number'&&(typeof v!=='string'||!/^\d+(?:\.\d+)?$/.test(v)))return null;const n=Number(v);return Number.isFinite(n)&&n>=lo&&n<=hi?n:null};
  if(!row)return null;const face=number(row.face_width,120,155),pd=number(row.pd,30,100);
  return face===null&&pd===null?null:{source:label,face,pd};
 }
 const draftFields={intake:['age','use','glasses','symptoms','risk','riskStatus'],face:['method','pdMm','faceWidthMm'],booking:['date','time','purpose','store'],'shop-pickup':['date','pair'],'shop-match':['face','temple','pd'],'shop-quote':['frame','lens','extra'],case:['pair','reason']};
 function formDrafts(){
  let scope=null;const saved=new Map();
  const accepts=k=>Object.hasOwn(draftFields,k);
  function setScope(next){if(typeof next!=='string'||!next)next=null;if(scope!==next){saved.clear();scope=next}}
  function capture(kind,entries){
   if(!scope||!accepts(kind))return false;
   const data=Object.fromEntries(draftFields[kind].map(k=>[k,[]]));
   for(const [key,value] of entries){if(Object.hasOwn(data,key)&&typeof value==='string'&&value.length<=160&&data[key].length<20)data[key].push(value)}
   saved.set(kind,data);return true;
  }
  function get(kind){const data=saved.get(kind);return data?Object.fromEntries(Object.entries(data).map(([k,v])=>[k,[...v]])):null}
  return {setScope,capture,get,accepts,clear:kind=>saved.delete(kind),clearAll:()=>saved.clear()};
 }
 function submissionManager(request){
  const waiting=new Map();
  async function send(kind,payload,path){
   check(typeof kind==='string'&&kind&&typeof path==='string'&&payload&&typeof payload==='object'&&!Array.isArray(payload)&&!Object.hasOwn(payload,'requestId'),'전송 원본 확인');
   const key=JSON.stringify([kind,path]),sig=JSON.stringify(payload);let pending=waiting.get(key);
   check(!pending||pending.sig===sig,'응답 미확인 요청이 있습니다. 기록을 확인하고 같은 내용으로 다시 시도하세요.');
   if(!pending){check(waiting.size<64,'응답 미확인 요청이 너무 많습니다. 매장 기록을 확인하세요.');pending={sig,id:uuid()};waiting.set(key,pending)}
   try{const result=await request(path,{...payload,requestId:pending.id});waiting.delete(key);return result}
   catch(e){if(e&&e.status>=400&&e.status<500&&e.status!==408)waiting.delete(key);throw e}
  }
  return {send,pending:(kind,path)=>waiting.has(JSON.stringify([kind,path])),clear:()=>waiting.clear()};
 }
 function transport({mock=null,fetcher=globalThis.fetch,timeoutMs=15000}={}){
  check(Number.isFinite(timeoutMs)&&timeoutMs>0,'응답 대기 시간 확인');
  return async(path,b)=>{
   check(typeof path==='string'&&path.startsWith('/api/'),'API 경로 확인');
   if(mock)return mock.request(path,b);
   const controller=new AbortController(),write=b!==undefined;
   const timer=setTimeout(()=>controller.abort(),timeoutMs);
   try{
    const r=await fetcher(path,{method:write?'POST':'GET',credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:{'Accept':'application/json',...(write?{'Content-Type':'application/json','X-BV-Identity':'1'}:{})},...(write?{body:JSON.stringify(b)}:{})});
    let j;try{j=await r.json()}catch(e){if(controller.signal.aborted)throw e;throw Object.assign(Error('파일럿 서버 응답을 확인하세요.'),{status:r.status})}
    if(!r.ok||!j.ok)throw Object.assign(Error(j.error||'서버 처리 결과를 확인하세요.'),{status:r.status});return j;
   }catch(e){
    if(controller.signal.aborted)throw Object.assign(Error(write?'응답 시간이 초과되었습니다. 이미 처리됐을 수 있으니 기록을 확인하세요.':'응답 시간이 초과되었습니다. 연결을 확인하고 다시 시도하세요.'),{status:0,code:'BV_TIMEOUT',outcome:write?'unknown':'read-failed'});
    if(e&&typeof e.status==='number')throw e;
    throw Object.assign(Error(write?'연결이 끊겼습니다. 처리 여부를 기록에서 확인하세요.':'연결에 실패했습니다. 네트워크를 확인하세요.'),{status:0,code:'BV_NETWORK',outcome:write?'unknown':'read-failed'});
   }finally{clearTimeout(timer)}
  }
 }
 function normalizeFaceRef(v){
  const extra=v?.format==='BV-FACE-REF-2',ks=['format','widthMm','method','basis','pdMm','leftMm','rightMm',...(extra?['imageLeftMm','imageRightMm','noseWidthMm']:[])];
  check(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k))&&['BV-FACE-REF-1','BV-FACE-REF-2'].includes(v.format),'사진 참고 수치 원본 확인');
  const range=(x,lo,hi)=>typeof x==='number'&&Number.isFinite(x)&&x>=lo&&x<=hi&&Math.abs(x*10-Math.round(x*10))<1e-6;
  check(range(v.widthMm,75,240)&&['ruler','iris'].includes(v.method)&&['marked','landmark'].includes(v.basis)&&([[v.pdMm,35,95],[v.leftMm,20,200],[v.rightMm,20,200]].every(([x,lo,hi])=>x===null||range(x,lo,hi))),'사진 참고 수치 범위 확인');
  if(extra){
   const l=v.imageLeftMm,r=v.imageRightMm,n=v.noseWidthMm,split=l!==null||r!==null;
   check(v.method==='ruler'&&(split||n!==null)&&(!split||(range(l,15,192)&&range(r,15,192)&&Math.abs(l+r-v.widthMm)<=.21&&Math.min(l,r)>=v.widthMm*.2-.11))&&(n===null||(range(n,8,65)&&n<=v.widthMm*.5+.11)),'정면 추가 수치 및 기준자 확인');
  }
  return Object.fromEntries(ks.map(k=>[k,v[k]]));
 }
 return {normalizeFaceRef,role,paths,stationArrivals,stationNewCustomers,examTodayRows,orderStages,orderStage,orderNext,resumeKey,resumeKeyFor,makeResume,readResume,uuid,id,visitPath,intake,evidence,feedback,review,depthReview,depthReviewText,depthInputMax,staffLinks,demo,matchPrefill,formDrafts,submissionManager,transport};
})();
if(typeof module!=='undefined')module.exports=BVMobile;
