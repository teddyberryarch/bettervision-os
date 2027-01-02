'use strict';
// Immutable dimension revisions and point-of-sale references: no inventory or payment mutation.
const {isDeepStrictEqual}=require('node:util');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const check=(ok,message='입력값을 확인하세요. ',status=400)=>{if(!ok)fail(status,message)};
const code=v=>{check(typeof v==='string'&&/^[A-Z0-9][A-Z0-9._-]{0,39}$/.test(v),'코드는 영문 대문자·숫자·.-_만 사용하세요.');return v};
const str=(v,max=80)=>{check(typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=max&&!/[\u0000-\u001f]/.test(v),'텍스트를 확인하세요.');return v};
const integer=v=>{check(Number.isInteger(v)&&v>0&&v<=2147483647);return v};
const num=(v,lo,hi)=>{check(Number.isFinite(v)&&v>=lo&&v<=hi&&Math.abs(v*100-Math.round(v*100))<1e-7,'실측값 범위를 확인하세요.');return v};
const keys=(v,a)=>check(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===a.length&&a.every(k=>Object.hasOwn(v,k)));
const choice=(v,vs)=>{check(vs.includes(v));return v};
const bool=v=>{check(typeof v==='boolean');return v};
const sizes=['S','M','L','기타'],lines=['대중','디자인','아틀리에'],mats=['아세테이트','티타늄','금속','TR','기타'];
const uuid=v=>{check(typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v));return v};
const ref=v=>{keys(v,['code','rev']);return {code:code(v.code),rev:integer(v.rev)}};
function normalize(kind,v){
 const base=['code','expected','label','enabled'];
 const extra=kind==='front'?['family','size','source','reference','material','A','B','DBL','ED','frontWidth','hingeGap','faceForm','pad']:kind==='temple'?['family','size','source','reference','material','length','shape']:['brand','model','line','front','temple'];
 keys(v,[...base,...extra]);
 check(Number.isInteger(v.expected)&&v.expected>=0&&v.expected<2147483647);
 const b={code:code(v.code),expected:v.expected,label:str(v.label),enabled:bool(v.enabled)};
 if(kind==='combination'){
  check(b.code.startsWith('BV-'),'신규 상품 SKU는 BV-로 시작하세요. 기존 카탈로그와 구분합니다.');
  return {...b,brand:str(v.brand,50),model:str(v.model,50),line:choice(v.line,lines),front:ref(v.front),temple:ref(v.temple)}
 }
 const c={...b,family:code(v.family),size:choice(v.size,sizes),source:choice(v.source,['manual','manufacturer']),reference:str(v.reference,100),material:choice(v.material,mats)};
 if(kind==='temple')return {...c,length:num(v.length,50,200),shape:choice(v.shape,['곧음','굽힘','기타'])};
 const A=num(v.A,20,85),B=num(v.B,15,75),DBL=num(v.DBL,5,40),ED=num(v.ED,20,110),frontWidth=num(v.frontWidth,70,210),hingeGap=num(v.hingeGap,65,210);
 check(ED>=Math.max(A,B)&&frontWidth>=hingeGap&&frontWidth>=2*A+DBL,'프런트 치수의 관계를 확인하세요.');
 return {...c,A,B,DBL,ED,frontWidth,hingeGap,faceForm:v.faceForm===null?null:num(v.faceForm,-90,90),pad:choice(v.pad,['조절형','고정형'])}
}
let initialized;
async function ensure(pool){
 if(!initialized)initialized=pool.query(`CREATE TABLE IF NOT EXISTS bv_frame_master(
 kind TEXT NOT NULL CHECK(kind IN ('front','temple','combination')), code TEXT NOT NULL, rev INT NOT NULL,
 data JSONB NOT NULL, staff TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(kind,code,rev));
 CREATE TABLE IF NOT EXISTS bv_master_orders(
 request_id UUID PRIMARY KEY, customer_id INT NOT NULL REFERENCES customers(id), store TEXT NOT NULL,
 order_id INT NOT NULL UNIQUE REFERENCES workorders(id), request JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS bv_pos_links(
 id SERIAL PRIMARY KEY, customer_id INT NOT NULL REFERENCES customers(id), store TEXT NOT NULL,
 order_id INT NOT NULL REFERENCES workorders(id), provider TEXT NOT NULL, receipt TEXT NOT NULL, line TEXT NOT NULL, sold_on DATE NOT NULL,
 created_by TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), void_at TIMESTAMPTZ, void_by TEXT, void_reason TEXT);
 CREATE UNIQUE INDEX IF NOT EXISTS bv_pos_active_order ON bv_pos_links(order_id) WHERE void_at IS NULL;
 CREATE UNIQUE INDEX IF NOT EXISTS bv_pos_active_receipt ON bv_pos_links(store,provider,receipt,line) WHERE void_at IS NULL;`).catch(e=>{initialized=null;throw e});
 await initialized
}
async function transaction(pool,fn){const tx=await pool.connect();try{await tx.query('BEGIN');const result=await fn(async(s,p)=>(await tx.query(s,p)).rows);await tx.query('COMMIT');return result}catch(e){await tx.query('ROLLBACK');throw e}finally{tx.release()}}
async function get(q,kind,r){const [row]=await q('SELECT * FROM bv_frame_master WHERE kind=$1 AND code=$2 AND rev=$3',[kind,r.code,r.rev]);return row}
async function latest(q,kind,c){const [r]=await q('SELECT * FROM bv_frame_master WHERE kind=$1 AND code=$2 ORDER BY rev DESC LIMIT 1',[kind,c]);return r}
async function resolved(q,row,active){
 if(!row)return null;
 const f=await get(q,'front',row.data.front),t=await get(q,'temple',row.data.temple);
 if(!f||!t||f.data.family!==t.data.family)return null;
 const lf=await latest(q,'front',f.code),lt=await latest(q,'temple',t.code);
 const available=!!(row.data.enabled&&f.data.enabled&&t.data.enabled&&lf.data.enabled&&lt.data.enabled);
 if(active&&!available)return null;
 return {...row,front:f,temple:t,available,olderParts:lf.rev!==f.rev||lt.rev!==t.rev}
}
async function catalog(q,hq){
 const rows=await q('SELECT DISTINCT ON(kind,code) * FROM bv_frame_master ORDER BY kind,code,rev DESC');
 const combinations=[];
 for(const row of rows.filter(r=>r.kind==='combination')){const v=await resolved(q,row,!hq);if(v)combinations.push(v)}
 const posCounts=hq?await q('SELECT store,count(*) FILTER (WHERE void_at IS NULL)::int AS active,count(*) FILTER (WHERE void_at IS NOT NULL)::int AS detached FROM bv_pos_links GROUP BY store ORDER BY store'):[];
 return {fronts:hq?rows.filter(r=>r.kind==='front'):[],temples:hq?rows.filter(r=>r.kind==='temple'):[],combinations,posCounts}
}
async function publish(pool,staff,kind,input){
 const v=normalize(kind,input);
 return transaction(pool,async q=>{
  // Serialize all registry publications; no lost updates between component/combination changes.
  await q("SELECT pg_advisory_xact_lock(hashtext('bv_frame_master'))");
  const prev=await latest(q,kind,v.code);
  check((prev?.rev||0)===v.expected,'다른 수정이 먼저 저장됐습니다. 새로고침 후 수정하세요.',409);
  if(kind==='combination'){
   const f=await get(q,'front',v.front),t=await get(q,'temple',v.temple);
   check(f&&t&&f.data.family===t.data.family,'프런트·템플의 호환 그룹을 확인하세요.',409);
   if(v.enabled){const lf=await latest(q,'front',f.code),lt=await latest(q,'temple',t.code);check(f.data.enabled&&t.data.enabled&&lf.data.enabled&&lt.data.enabled,'사용 중지 부품입니다.',409)}
  }
  const {expected,...data}=v;
  const [r]=await q('INSERT INTO bv_frame_master(kind,code,rev,data,staff) VALUES($1,$2,$3,$4,$5) RETURNING *',[kind,v.code,expected+1,JSON.stringify(data),staff.username]);
  return {ok:true,record:r}
 })
}
async function own(q,staff,id,consentId){
 const [c]=await q('SELECT id,name,store FROM customers WHERE id=$1 AND store=$2 FOR UPDATE',[id,staff.store]);
 check(c,'소속 매장 고객을 확인하세요.',403);
 const [consent]=await q('SELECT id,required FROM consents WHERE customer_id=$1 ORDER BY id DESC LIMIT 1',[id]);
 check(consent?.required&&(consentId===undefined||consent.id===consentId),'고객 동의를 다시 확인하세요.',409);
 return {c,consentId:consent.id}
}
const round=v=>Math.round(v*100)/100;
function worksheet(product,v,rx,visitId){
 const f=product.front.data,t=product.temple.data;
 const center=f.A+f.DBL;
 // Only geometric offsets from separately entered PD/height; no lens selection or machining verdict.
 const eye=(side,pd,height)=>({...rx[side],pd,ocH:height,dec:round(center/2-pd),vertical:round(height-f.B/2),ed:f.ED,mbs:null,idx:null,edge:null});
 const spec={a:f.A,B:f.B,dbl:f.DBL,ed:f.ED,temple:t.length,pad:f.pad,mat:f.material,hw:f.hingeGap,ff:f.faceForm,tshape:t.shape,frontWidth:f.frontWidth,est:[]};
 return {level:'실물 확인 필요',lv:null,score:null,why:['가공 검토용 기하 계산입니다. 렌즈 형태·유효경·편심·높이·블랭크와 최종 가공은 안경사가 실물 및 장비로 확인하세요.'],spec,R:eye('R',v.pdR,v.hR),L:eye('L',v.pdL,v.hL),master:{code:product.code,rev:product.rev,front:product.front,temple:product.temple,product:product.data,visit:visitId}}
}
function orderInput(v){
 const fields=['requestId','consentId','visit','product','lens','pdR','pdL','hR','hL','reviewed'];
 keys(v,Object.hasOwn(v||{},'sourceQuote')?[...fields,'sourceQuote']:fields);
 check(v.reviewed===true,'실물과 단안 PD·높이를 확인하세요.');
 return {requestId:uuid(v.requestId),consentId:integer(v.consentId),visit:integer(v.visit),product:ref(v.product),lens:str(v.lens,60),pdR:num(v.pdR,15,50),pdL:num(v.pdL,15,50),hR:num(v.hR,1,75),hL:num(v.hL,1,75),reviewed:true,...(Object.hasOwn(v,'sourceQuote')?{sourceQuote:quoteInput(v.sourceQuote)}:{})}
}
function quoteInput(v){
 keys(v,['id','line','reviewed']);check(v.reviewed===true,'견적 테와 실측 상품 조합의 일치 여부를 확인하세요.');
 check(Number.isInteger(v.line)&&v.line>=0&&v.line<20,'견적 품목을 확인하세요.');return {id:integer(v.id),line:v.line,reviewed:true}
}
function quoteLines(row){
 const items=typeof row.items==='string'?JSON.parse(row.items):row.items;
 return (Array.isArray(items)?items:[]).flatMap((x,i)=>x&&x.cat==='테'&&x.qty===1&&typeof x.sku==='string'?[{line:i,sku:x.sku,name:x.name}]:[])
}
function quoteSnapshot(row,source,product){
 check(row,'해당 매장 고객의 저장된 견적을 확인하세요.',409);
 const line=quoteLines(row).find(x=>x.line===source.line);check(line,'수량 1인 견적 테 품목만 연결할 수 있습니다.',409);
 return {id:row.id,no:row.no,status:row.status,line:line.line,sku:line.sku,name:line.name,productCode:product.code,productRev:product.rev,matchedByCode:line.sku===product.code,reviewed:true}
}
async function makeOrder(pool,staff,id,input){
 const v=orderInput(input);
 return transaction(pool,async q=>{
  const {c}=await own(q,staff,id,v.consentId);
  const [old]=await q('SELECT m.request,w.* FROM bv_master_orders m JOIN workorders w ON w.id=m.order_id WHERE m.request_id=$1 AND m.customer_id=$2 AND m.store=$3',[v.requestId,id,staff.store]);
  if(old){check(isDeepStrictEqual(old.request,v),'이미 사용한 요청입니다.',409);const {request,...w}=old;return {ok:true,workorder:{...w,calc:JSON.parse(w.calc),rx:JSON.parse(w.rx),name:c.name}}}
  await q("SELECT pg_advisory_xact_lock(hashtext('bv_frame_master'))");
  const row=await latest(q,'combination',v.product.code);
  check(row?.rev===v.product.rev,'상품 규격이 수정되었습니다. 다시 선택하세요.',409);
  const p=await resolved(q,row,true);check(p,'사용 가능한 상품 조합이 아닙니다.',409);
  check(v.hR<=p.front.data.B&&v.hL<=p.front.data.B,'피팅 높이가 렌즈 세로를 넘습니다.');
  const [visit]=await q('SELECT id,exam_id,record FROM bv_optical_visits WHERE id=$1 AND customer_id=$2 AND store=$3',[v.visit,id,staff.store]);
  const [exam]=await q("SELECT id,rx FROM vision_exams WHERE customer_id=$1 AND member='본인' ORDER BY date DESC,id DESC LIMIT 1",[id]);
  check(visit?.exam_id&&visit.exam_id===exam?.id&&visit.record.final,'최신 확정 검안을 선택하세요.',409);
  const rx={...visit.record.final,ADD:visit.record.ADD},savedRx=typeof exam.rx==='string'?JSON.parse(exam.rx):exam.rx;
  check(isDeepStrictEqual(savedRx,rx),'검안 처방 일치 여부를 확인하세요.',409);
  const calc=worksheet(p,v,rx,visit.id);
  if(v.sourceQuote){
   const [quote]=await q('SELECT id,no,status,items FROM quotes WHERE id=$1 AND customer_id=$2 AND store=$3 FOR SHARE',[v.sourceQuote.id,id,staff.store]);
   const snapshot=quoteSnapshot(quote,v.sourceQuote,p);
   const [linked]=await q("SELECT order_id FROM bv_master_orders WHERE customer_id=$1 AND store=$2 AND request->'sourceQuote'->>'id'=$3 AND request->'sourceQuote'->>'line'=$4",[id,staff.store,String(snapshot.id),String(snapshot.line)]);
   check(!linked,'해당 견적 테가 이미 가공 검토 기록에 연결되었습니다.',409);
   calc.master.sourceQuote=snapshot;
  }
  const [m]=await q('SELECT id,face_width,method,measured_at FROM measurements WHERE customer_id=$1 AND store=$2 AND provisional IS FALSE AND face_width>0 ORDER BY id DESC LIMIT 1',[id,staff.store]);
  calc.faceReference=m?{measurementId:m.id,width:+m.face_width,method:m.method,measuredAt:m.measured_at,frontWidth:p.front.data.frontWidth,delta:round(p.front.data.frontWidth- +m.face_width)}:null;
  const [w]=await q("INSERT INTO workorders(store,customer_id,sku,frame,lens,rx,calc,status) VALUES($1,$2,$3,$4,$5,$6,$7,'검토용') RETURNING *",[staff.store,id,p.code,p.data.label,v.lens,JSON.stringify(rx),JSON.stringify(calc)]);
  await q('INSERT INTO bv_master_orders(request_id,customer_id,store,order_id,request) VALUES($1,$2,$3,$4,$5)',[v.requestId,id,staff.store,w.id,JSON.stringify(v)]);
  return {ok:true,workorder:{...w,calc,rx,name:c.name}}
 })
}
function posInput(v){
 keys(v,['consentId','order','provider','receipt','line','date']);
 const date=str(v.date,10);check(/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date&&date<=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'}),'판매일을 확인하세요.');
 return {consentId:integer(v.consentId),order:integer(v.order),provider:code(v.provider),receipt:code(v.receipt),line:code(v.line),date}
}
async function posLink(pool,staff,id,input){
 const v=posInput(input);
 return transaction(pool,async q=>{
  await own(q,staff,id,v.consentId);
  const [order]=await q('SELECT id FROM workorders WHERE id=$1 AND customer_id=$2 AND store=$3',[v.order,id,staff.store]);check(order,'해당 손님의 지시서가 아닙니다.',403);
  const [old]=await q("SELECT *,sold_on::text AS day FROM bv_pos_links WHERE order_id=$1 AND void_at IS NULL",[v.order]);
  if(old){check(old.provider===v.provider&&old.receipt===v.receipt&&old.line===v.line&&old.day===v.date,'기존 연결을 먼저 해제하세요.',409);return {ok:true,link:old}}
  const [r]=await q('INSERT INTO bv_pos_links(customer_id,store,order_id,provider,receipt,line,sold_on,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',[id,staff.store,v.order,v.provider,v.receipt,v.line,v.date,staff.username]);return {ok:true,link:r}
 })
}
async function voidLink(pool,staff,id,v){
 keys(v,['consentId','id','reason']);integer(v.consentId);integer(v.id);str(v.reason,100);
 return transaction(pool,async q=>{
  await own(q,staff,id,v.consentId);
  const [r]=await q('UPDATE bv_pos_links SET void_at=now(),void_by=$1,void_reason=$2 WHERE id=$3 AND customer_id=$4 AND store=$5 AND void_at IS NULL RETURNING id',[staff.username,v.reason,v.id,id,staff.store]);check(r,'활성 판매 참조를 확인하세요.',409);return {ok:true,id:r.id}
 })
}
async function customer(pool,staff,id){
 return transaction(pool,async q=>{
  const {c,consentId}=await own(q,staff,id);
  const visits=await q('SELECT id,exam_id,record,created_at FROM bv_optical_visits WHERE customer_id=$1 AND store=$2 AND exam_id IS NOT NULL ORDER BY id DESC LIMIT 30',[id,staff.store]);
  const orders=await q('SELECT id,sku,frame,lens,status,created_at,calc FROM workorders WHERE customer_id=$1 AND store=$2 ORDER BY id DESC LIMIT 100',[id,staff.store]);
  for(const o of orders)o.calc=typeof o.calc==='string'?JSON.parse(o.calc):o.calc;
  const pos=await q('SELECT id,order_id,provider,receipt,line,sold_on::text AS day,void_at,void_reason FROM bv_pos_links WHERE customer_id=$1 AND store=$2 ORDER BY id DESC LIMIT 100',[id,staff.store]);
  const [measurement]=await q('SELECT id,face_width,method,measured_at FROM measurements WHERE customer_id=$1 AND store=$2 AND provisional IS FALSE AND face_width>0 ORDER BY id DESC LIMIT 1',[id,staff.store]);
  const quotes=await q('SELECT id,no,status,items FROM quotes WHERE customer_id=$1 AND store=$2 ORDER BY id DESC LIMIT 100',[id,staff.store]);
  return {ok:true,customer:c,consentId,visits,orders,pos,measurement:measurement||null,quotes:quotes.map(x=>({id:x.id,no:x.no,status:x.status,frames:quoteLines(x)}))}
 })
}
async function parse(req){
 check(/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')&&req.headers['x-bv-master']==='1'&&(!req.headers['sec-fetch-site']||req.headers['sec-fetch-site']==='same-origin'),'같은 OS 화면에서 다시 시도하세요.',403);
 let size=0,buf='';req.setEncoding('utf8');for await(const c of req){size+=Buffer.byteLength(c);if(size<=12000)buf+=c}check(size<=12000,'입력이 너무 큽니다.',413);
 try{return JSON.parse(buf)}catch{fail(400,'JSON 입력을 확인하세요.')}
}
async function api(req,res,url,staff,pool,authOn){
 const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'});res.end(JSON.stringify(data))};
 try{
  const path=url.pathname;
  if(!authOn){if(req.method==='GET'&&path==='/api/frame-master')return send(200,{ok:true,demo:true,fronts:[],temples:[],combinations:[]});fail(503,'인증 및 DB를 설정한 파일럿에서 사용할 수 있습니다.')}
  check(staff&&['hq','store'].includes(staff.role),'로그인이 필요합니다.',401);check(pool,'DB 연결을 확인하세요.',503);
  await ensure(pool);
  if(path==='/api/frame-master'&&req.method==='GET'){const q=async(s,p)=>(await pool.query(s,p)).rows;return send(200,{ok:true,...await catalog(q,staff.role==='hq')})}
  const k=path.match(/^\/api\/frame-master\/(front|temple|combination)$/);
  if(k&&req.method==='POST'){check(staff.role==='hq','본사 전용입니다.',403);return send(201,await publish(pool,staff,k[1],await parse(req)))}
  const m=path.match(/^\/api\/frame-master\/customer\/([1-9]\d{0,9})(?:\/(workorder|pos|void-pos))?$/);
  check(m,'지원하지 않는 경로입니다.',404);check(staff.role==='store'&&staff.store,'매장 계정으로 접속하세요.',403);
  const id=integer(+m[1]);
  await require('./optical-visits').initialize(pool);
  if(!m[2]&&req.method==='GET')return send(200,await customer(pool,staff,id));
  check(m[2]&&req.method==='POST','지원하지 않는 요청입니다.',405);
  const v=await parse(req);
  return send(201,await ({workorder:makeOrder,pos:posLink,'void-pos':voidLink}[m[2]])(pool,staff,id,v))
 }catch(e){send(e.status|| (e.code==='23505'?409:503),{ok:false,error:e.status?e.message:e.code==='23505'?'이미 연결된 코드 또는 판매 참조입니다.':'DB 처리 결과를 확인하세요.'})}
}
module.exports={api,normalize,worksheet,orderInput,posInput,ensure,quoteInput,quoteLines,quoteSnapshot};
