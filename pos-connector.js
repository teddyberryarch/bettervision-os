'use strict';
// Vendor-neutral CSV contract. Never charges, issues refunds, or mutates internal stock/sales.
const {createHash}=require('node:crypto'),{isDeepStrictEqual}=require('node:util');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const check=(ok,msg='입력 항목을 확인하세요.',status=400)=>{if(!ok)fail(status,msg)};
const code=x=>{check(typeof x==='string'&&/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(x),'영문 대문자·숫자·.-_ 코드만 사용하세요.');return x};
const date=x=>{check(typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x&&x<=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'}),'일자를 확인하세요.');return x};
const integer=(x,min,max)=>{check(typeof x==='string'&&/^\d{1,10}$/.test(x)&&Number(x)>=min&&Number(x)<=max,'수량·금액은 정수만 허용합니다.');return +x};
const keys=(v,a)=>check(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===a.length&&a.every(k=>Object.hasOwn(v,k)));
const layouts={sales:['event_id','receipt','line','sku','date','kind','qty','amount_krw','original_event'],stock:['sku','date','count']};
function parseCsv(type,csv){
 check(Object.hasOwn(layouts,type)&&typeof csv==='string'&&Buffer.byteLength(csv)<=160000,'CSV 유형·크기를 확인하세요.');
 const lines=csv.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').trimEnd().split('\n');check(lines.length>=2&&lines.length<=501,'한 번에 1~500행을 가져올 수 있습니다.');
 const header=layouts[type];check(lines[0]===header.join(','),'헤더가 지정 양식과 다릅니다.');
 const seen=new Set();
 return lines.slice(1).map((line,i)=>{
  try{
   const values=line.split(',');check(values.length===header.length,'열 개수를 확인하세요.');
   const r=Object.fromEntries(header.map((k,j)=>[k,values[j]]));code(r.sku);date(r.date);
   if(type==='stock'){const item={sku:r.sku,date:r.date,count:integer(r.count,0,1000000)},k=item.sku+'|'+item.date;check(!seen.has(k),'중복 재고 행');seen.add(k);return item}
   check(['SALE','RETURN'].includes(r.kind));code(r.event_id);code(r.receipt);code(r.line);
   check(!seen.has(r.event_id),'중복 이벤트 ID');seen.add(r.event_id);
   if(r.kind==='RETURN')code(r.original_event);else check(r.original_event==='','판매 행의 원거래 칸은 공란이어야 합니다.');
   return {...r,qty:integer(r.qty,1,100000),amount_krw:integer(r.amount_krw,0,2000000000)}
  }catch(e){fail(400,(i+2)+'행: '+e.message)}
 })
}
let init;
async function ensure(pool){
 if(!init)init=pool.query(`CREATE TABLE IF NOT EXISTS bv_pos_mapping(store TEXT NOT NULL,provider TEXT NOT NULL,external_sku TEXT NOT NULL,local_sku TEXT NOT NULL,rev INT NOT NULL,staff TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(store,provider,external_sku,rev));
 CREATE TABLE IF NOT EXISTS bv_pos_imports(id SERIAL PRIMARY KEY,store TEXT NOT NULL,provider TEXT NOT NULL,kind TEXT NOT NULL,hash TEXT NOT NULL,staff TEXT NOT NULL,created_at TIMESTAMPTZ DEFAULT now(),UNIQUE(store,provider,kind,hash));
 CREATE TABLE IF NOT EXISTS bv_pos_events(store TEXT NOT NULL,provider TEXT NOT NULL,event_id TEXT NOT NULL,receipt TEXT NOT NULL,line TEXT NOT NULL,local_sku TEXT NOT NULL,data JSONB NOT NULL,import_id INT REFERENCES bv_pos_imports(id),PRIMARY KEY(store,provider,event_id));
 CREATE UNIQUE INDEX IF NOT EXISTS bv_pos_sale_line ON bv_pos_events(store,provider,receipt,line) WHERE (data->>'kind')='SALE';
 CREATE TABLE IF NOT EXISTS bv_pos_stock(store TEXT NOT NULL,provider TEXT NOT NULL,external_sku TEXT NOT NULL,day DATE NOT NULL,local_sku TEXT NOT NULL,count INT NOT NULL,import_id INT REFERENCES bv_pos_imports(id),PRIMARY KEY(store,provider,external_sku,day));`).catch(e=>{init=null;throw e});
 await init
}
async function tx(pool,fn){const c=await pool.connect();try{await c.query('BEGIN');const result=await fn(async(s,p)=>(await c.query(s,p)).rows);await c.query('COMMIT');return result}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
async function lock(q,store,provider){await q("SELECT pg_advisory_xact_lock(hashtext('bv_pos'),hashtext($1))",[store+'|'+provider])}
async function map(q,store,provider,sku){const [r]=await q('SELECT local_sku,rev FROM bv_pos_mapping WHERE store=$1 AND provider=$2 AND external_sku=$3 ORDER BY rev DESC LIMIT 1',[store,provider,sku]);return r}
async function addMapping(pool,user,v,stores,legacy){
 keys(v,['store','provider','externalSku','localSku','expected']);
 check(stores.includes(v.store));code(v.provider);code(v.externalSku);code(v.localSku);check(Number.isInteger(v.expected)&&v.expected>=0&&v.expected<2147483647);
 return tx(pool,async q=>{
  await lock(q,v.store,v.provider);
  if(!legacy.includes(v.localSku)){const [exists]=await q("SELECT data FROM bv_frame_master WHERE kind='combination' AND code=$1 ORDER BY rev DESC LIMIT 1",[v.localSku]);check(exists?.data.enabled,'등록된 로컬 SKU를 선택하세요.',409)}
  const prev=await map(q,v.store,v.provider,v.externalSku);check((prev?.rev||0)===v.expected,'매핑이 변경되었습니다. 새로고침하세요.',409);
  const [r]=await q('INSERT INTO bv_pos_mapping(store,provider,external_sku,local_sku,rev,staff) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',[v.store,v.provider,v.externalSku,v.localSku,v.expected+1,user.username]);return {ok:true,mapping:r}
 })
}
async function apply(pool,staff,v,commit){
 keys(v,['provider','type','csv']);code(v.provider);const records=parseCsv(v.type,v.csv),store=staff.store,provider=v.provider;
 const hash=createHash('sha256').update(JSON.stringify(records)).digest('hex');
 return tx(pool,async q=>{
  await lock(q,store,provider);
  const [prior]=await q('SELECT id FROM bv_pos_imports WHERE store=$1 AND provider=$2 AND kind=$3 AND hash=$4',[store,provider,v.type,hash]);
  if(prior)return {ok:true,duplicate:true,importId:prior.id,newRows:0,existingRows:records.length,issues:[]};
  let batch=null;if(commit){[batch]=await q('INSERT INTO bv_pos_imports(store,provider,kind,hash,staff) VALUES($1,$2,$3,$4,$5) RETURNING id',[store,provider,v.type,hash,staff.username])}
  const results=[],pending=new Map(),returns=new Map(),receiptKeys=new Set();let existingRows=0;
  for(const r of records){
   const m=await map(q,store,provider,r.sku);
   if(v.type==='stock'){
    const [old]=await q('SELECT count,local_sku FROM bv_pos_stock WHERE store=$1 AND provider=$2 AND external_sku=$3 AND day=$4',[store,provider,r.sku,r.date]);
    if(old){check(old.count===r.count,'같은 날짜 재고 수량 충돌: '+r.sku,409);existingRows++;continue}
    check(m,'매핑되지 않은 SKU: '+r.sku,409);
    if(commit)await q('INSERT INTO bv_pos_stock(store,provider,external_sku,day,local_sku,count,import_id) VALUES($1,$2,$3,$4,$5,$6,$7)',[store,provider,r.sku,r.date,m.local_sku,r.count,batch.id]);
    results.push({sku:r.sku,localSku:m.local_sku,count:r.count});continue
   }
   const [old]=await q('SELECT data,local_sku FROM bv_pos_events WHERE store=$1 AND provider=$2 AND event_id=$3',[store,provider,r.event_id]);
   if(old){check(isDeepStrictEqual(old.data,r),'이벤트 ID가 기존 내용과 충돌합니다: '+r.event_id,409);existingRows++;continue}
   let local=m?.local_sku;
   if(r.kind==='SALE'){
    check(local,'매핑되지 않은 SKU: '+r.sku,409);
    const k=r.receipt+'|'+r.line;
    const [duplicate]=await q("SELECT 1 FROM bv_pos_events WHERE store=$1 AND provider=$2 AND receipt=$3 AND line=$4 AND data->>'kind'='SALE'",[store,provider,r.receipt,r.line]);
    check(!duplicate&&!receiptKeys.has(k),'동일 판매번호·항목의 중복 판매: '+k,409);receiptKeys.add(k);
   }else{
    const [stored]=await q('SELECT data,local_sku FROM bv_pos_events WHERE store=$1 AND provider=$2 AND event_id=$3',[store,provider,r.original_event]);
    const or=stored||pending.get(r.original_event);
    check(or?.data.kind==='SALE'&&or.data.sku===r.sku&&r.date>=or.data.date,'원판매·상품·일자를 확인하세요: '+r.event_id,409);
    local=or.local_sku;
    const [sum]=await q("SELECT coalesce(sum((data->>'qty')::bigint),0)::text AS qty,coalesce(sum((data->>'amount_krw')::bigint),0)::text AS amount FROM bv_pos_events WHERE store=$1 AND provider=$2 AND data->>'kind'='RETURN' AND data->>'original_event'=$3",[store,provider,r.original_event]);
    const extra=commit?{qty:0,amount:0}:returns.get(r.original_event)||{qty:0,amount:0};
    check(+sum.qty+extra.qty+r.qty<=or.data.qty&&+sum.amount+extra.amount+r.amount_krw<=or.data.amount_krw,'원판매보다 큰 반품: '+r.event_id,409);
    if(!commit)returns.set(r.original_event,{qty:extra.qty+r.qty,amount:extra.amount+r.amount_krw})
   }
   if(commit)await q('INSERT INTO bv_pos_events(store,provider,event_id,receipt,line,local_sku,data,import_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[store,provider,r.event_id,r.receipt,r.line,local,JSON.stringify(r),batch.id]);
   pending.set(r.event_id,{data:r,local_sku:local});results.push({event:r.event_id,localSku:local,kind:r.kind,qty:r.qty,amount:r.amount_krw})
  }
  return {ok:true,importId:batch?.id??null,newRows:results.length,existingRows,rows:results}
 })
}
async function report(q,store){
 const args=[store];const mappings=await q('SELECT DISTINCT ON(store,provider,external_sku) store,provider,external_sku,local_sku,rev FROM bv_pos_mapping WHERE ($1::text IS NULL OR store=$1) ORDER BY store,provider,external_sku,rev DESC',args);
 const activity=await q("SELECT store,provider, count(*) FILTER(WHERE data->>'kind'='SALE')::int AS sales, count(*) FILTER(WHERE data->>'kind'='RETURN')::int AS returns, coalesce(sum(CASE WHEN data->>'kind'='SALE' THEN (data->>'amount_krw')::bigint ELSE -(data->>'amount_krw')::bigint END),0)::text AS net_krw FROM bv_pos_events WHERE ($1::text IS NULL OR store=$1) GROUP BY store,provider ORDER BY store,provider",args);
 const stock=await q(`WITH last AS (SELECT DISTINCT ON(store,provider,external_sku) * FROM bv_pos_stock WHERE ($1::text IS NULL OR store=$1) ORDER BY store,provider,external_sku,day DESC)
 SELECT l.store,l.provider,l.external_sku,l.local_sku,l.day::text,l.count external_count,i.stock internal_count,CASE WHEN i.stock IS NULL THEN NULL ELSE l.count-i.stock END delta FROM last l LEFT JOIN inventory i ON i.store=l.store AND i.sku=l.local_sku ORDER BY l.store,l.provider,l.external_sku LIMIT 500`,args);
 const links=await q(`SELECT l.store,l.provider,l.id,l.order_id,l.receipt,l.line,w.sku,CASE WHEN e.event_id IS NULL THEN '미수신' WHEN e.local_sku<>w.sku THEN 'SKU 불일치' WHEN coalesce(r.qty,0)>= (e.data->>'qty')::int THEN '전량 반품' WHEN coalesce(r.qty,0)>0 THEN '일부 반품' ELSE '일치' END AS state FROM bv_pos_links l JOIN workorders w ON w.id=l.order_id LEFT JOIN bv_pos_events e ON e.store=l.store AND e.provider=l.provider AND e.receipt=l.receipt AND e.line=l.line AND e.data->>'kind'='SALE' LEFT JOIN LATERAL (SELECT sum((x.data->>'qty')::bigint) qty FROM bv_pos_events x WHERE x.store=e.store AND x.provider=e.provider AND x.data->>'kind'='RETURN' AND x.data->>'original_event'=e.event_id) r ON true WHERE l.void_at IS NULL AND ($1::text IS NULL OR l.store=$1) ORDER BY l.id DESC LIMIT 500`,args);
 return {ok:true,mappings,activity,stock,links}
}
async function body(req){
 check(req.headers['x-bv-pos']==='1'&&/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')&&(!req.headers['sec-fetch-site']||req.headers['sec-fetch-site']==='same-origin'),'같은 OS 화면에서 시도하세요.',403);
 let b='',n=0;req.setEncoding('utf8');for await(const s of req){n+=Buffer.byteLength(s);if(n<=180000)b+=s}check(n<=180000,'입력이 너무 큽니다.',413);try{return JSON.parse(b)}catch{fail(400,'JSON 입력을 확인하세요.')}
}
async function api(req,res,url,staff,pool,auth,stores,legacy){
 const send=(s,v)=>{res.writeHead(s,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'});res.end(JSON.stringify(v))};
 try{
  if(!auth){if(req.method==='GET'&&url.pathname==='/api/pos-connector')return send(200,{ok:true,demo:true,mappings:[],activity:[],stock:[],links:[]});fail(503,'파일럿 인증·DB가 필요합니다.')}
  check(staff&&['hq','store'].includes(staff.role),'로그인하세요.',401);check(pool,'DB 연결 필요',503);
  await require('./frame-master').ensure(pool);await ensure(pool);
  const p=url.pathname;
  if(req.method==='GET'&&p==='/api/pos-connector')return send(200,await report(async(s,v)=>(await pool.query(s,v)).rows,staff.role==='hq'?null:staff.store));
  if(req.method==='POST'&&p==='/api/pos-connector/mapping'){check(staff.role==='hq','본사 전용입니다.',403);return send(201,await addMapping(pool,staff,await body(req),stores,legacy))}
  if(req.method==='POST'&&['/api/pos-connector/preview','/api/pos-connector/import'].includes(p)){
   check(staff.role==='store'&&staff.store,'매장 계정으로 접속하세요.',403);return send(p.endsWith('/import')?201:200,await apply(pool,staff,await body(req),p.endsWith('/import')))
  }
  fail(404,'지원하지 않는 경로입니다.')
 }catch(e){send(e.status||(e.code==='23505'?409:503),{ok:false,error:e.status?e.message:e.code==='23505'?'기존 데이터와 충돌합니다.':'DB 처리 결과를 확인하세요.'})}
}
module.exports={api,parseCsv};
