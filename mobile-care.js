'use strict';
// Mobile account projections over existing OS A/S, aftercare and CRM records.
// Only mobile-specific bookmarks and metadata are new; no parallel case/CRM table.
const fail=(status,msg)=>{throw Object.assign(Error(msg),{status})};
const check=(ok,msg='입력을 확인하세요.',status=400)=>{if(!ok)fail(status,msg)};
const keys=(v,a)=>check(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===a.length&&a.every(k=>Object.hasOwn(v,k)));
const id=v=>Number.isInteger(v)&&v>0&&v<=2147483647;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);
const reasons=['피팅 조정','렌즈 불편','프레임 수리','기타 상담'];
const stages=['접수','확인','방문 안내'];
const segments=['신규','단골','재방문'];
const scope="JOIN customers c ON c.id=x.customer_id AND c.store=x.store JOIN LATERAL(SELECT required FROM consents WHERE customer_id=c.id ORDER BY id DESC LIMIT 1) consent ON consent.required";
const projectCase="x.id,x.pair_id,x.symptom AS reason,CASE WHEN x.status='종결' THEN '완료' ELSE COALESCE(x.mobile_stage,'접수') END AS status,x.opened_at AS updated_at";
const projectCare='x.id,x.sale_date,x.due_date,x.status,x.comfort,x.issues,x.source,x.judge,x.done_at';
async function customerView(q,c){
 const cases=await q(`SELECT x.id,x.pair_id,CASE WHEN x.mobile_request_id IS NOT NULL THEN x.symptom ELSE '매장 A/S 상담' END AS reason,CASE WHEN x.status='종결' THEN '완료' ELSE COALESCE(x.mobile_stage,'접수') END AS status,x.opened_at AS updated_at FROM as_cases x WHERE x.customer_id=$1 AND x.store=$2 ORDER BY x.id DESC LIMIT 50`,[c.id,c.store]);
 const favorites=await q('SELECT sku FROM bv_customer_favorites WHERE customer_id=$1 ORDER BY created_at DESC,sku',[c.id]);
 const aftercare=await q(`SELECT ${projectCare} FROM aftercare x WHERE x.customer_id=$1 AND x.store=$2 ORDER BY x.id DESC LIMIT 50`,[c.id,c.store]);
 return {cases,favorites:favorites.map(x=>x.sku),aftercare};
}
async function favorite(q,c,v,catalog){
 keys(v,['sku','saved']);check(typeof v.sku==='string'&&v.sku.length<=100&&typeof v.saved==='boolean'&&(catalog.some(x=>x.sku===v.sku)||!v.saved),'등록된 상품을 선택하세요.');
 if(v.saved){await q("SELECT pg_advisory_xact_lock(hashtext('bv_mobile_favorite'),$1)",[c.id]);const [n]=await q('SELECT count(*)::int AS n FROM bv_customer_favorites WHERE customer_id=$1 AND sku<>$2',[c.id,v.sku]);check(n.n<100,'관심 상품은 100개까지 저장할 수 있습니다.',409);await q('INSERT INTO bv_customer_favorites(customer_id,sku) VALUES($1,$2) ON CONFLICT DO NOTHING',[c.id,v.sku])}
 else await q('DELETE FROM bv_customer_favorites WHERE customer_id=$1 AND sku=$2',[c.id,v.sku]);
 return {ok:true,sku:v.sku,saved:v.saved};
}
async function openCase(q,c,v){
 keys(v,['requestId','pair','reason']);check(uuid(v.requestId)&&id(v.pair)&&reasons.includes(v.reason));
 const [pair]=await q('SELECT id FROM bv_eyewear WHERE id=$1 AND customer_id=$2 AND store=$3 AND pair_id IS NULL',[v.pair,c.id,c.store]);check(pair,'본인의 인도 안경만 선택하세요.',403);
 await q("SELECT pg_advisory_xact_lock(hashtext('bv_mobile_case'),hashtext($1))",[v.requestId]);
 const [old]=await q('SELECT id,customer_id,store,pair_id,symptom FROM as_cases WHERE mobile_request_id=$1',[v.requestId]);
 if(old){check(old.customer_id===c.id&&old.store===c.store&&old.pair_id===v.pair&&old.symptom===v.reason,'이미 사용한 요청입니다.',409);return {ok:true,id:old.id}}
 const [x]=await q("INSERT INTO as_cases(customer_id,store,pair_id,mobile_request_id,symptom,status,mobile_stage) VALUES($1,$2,$3,$4,$5,'열림','접수') RETURNING id",[c.id,c.store,v.pair,v.requestId,v.reason]);
 return {ok:true,id:x.id};
}
async function staffView(q,store){
 const cases=await q(`SELECT ${projectCase},c.id AS customer_id,c.name,x.status AS os_status FROM as_cases x ${scope} WHERE x.store=$1 ORDER BY (x.status='종결'),x.id DESC LIMIT 100`,[store]);
 const aftercare=await q(`SELECT ${projectCare},c.id AS customer_id,c.name FROM aftercare x ${scope} WHERE x.store=$1 ORDER BY x.id DESC LIMIT 100`,[store]);
 return {ok:true,cases,aftercare};
}
async function owned(q,store,v,table){
 check(id(v.id));check(['as_cases','aftercare'].includes(table));
 const [x]=await q('SELECT customer_id FROM '+table+' WHERE id=$1 AND store=$2',[v.id,store]);check(x?.customer_id,'해당 매장 고객 기록을 확인하세요.',403);return x.customer_id;
}
async function progress(q,c,v,causes){
 keys(v,['id','stage','cause','action']);check(id(v.id)&&['확인','방문 안내','완료'].includes(v.stage)&&typeof v.cause==='string'&&typeof v.action==='string'&&v.action.length<=300);
 const [x]=await q('SELECT * FROM as_cases WHERE id=$1 AND customer_id=$2 AND store=$3 FOR UPDATE',[v.id,c.id,c.store]);check(x,'해당 매장 고객 기록을 확인하세요.',403);
 const status=x.status==='종결'?'완료':x.mobile_stage||'접수';
 if(v.stage==='완료'){check(causes.includes(v.cause)&&v.action.trim(),'종결 원인과 조치 내용을 적어 주세요.');if(status==='완료'){check(x.cause===v.cause&&x.action===v.action.trim(),'이미 종결했습니다.',409);return {ok:true,id:x.id}}check(status==='방문 안내','방문 안내 후 실제 처리 결과를 종결하세요.',409);await q("UPDATE as_cases SET cause=$2,action=$3,status='종결',closed_at=now() WHERE id=$1",[x.id,v.cause,v.action.trim()])}
 else {check(!v.cause&&!v.action);if(status===v.stage)return {ok:true,id:x.id};check(stages.indexOf(v.stage)===stages.indexOf(status)+1&&status!=='완료','현재 상담 단계부터 진행하세요.',409);await q('UPDATE as_cases SET mobile_stage=$2 WHERE id=$1',[x.id,v.stage])}
 return {ok:true,id:x.id};
}
async function respond(q,c,v,issues){
 keys(v,['id','comfort','issues']);check(id(v.id)&&['편함','불편'].includes(v.comfort)&&Array.isArray(v.issues)&&v.issues.length<=issues.length&&new Set(v.issues).size===v.issues.length&&v.issues.every(x=>issues.includes(x))&&(v.comfort==='불편'||!v.issues.length));
 const [x]=await q('SELECT * FROM aftercare WHERE id=$1 AND customer_id=$2 AND store=$3 FOR UPDATE',[v.id,c.id,c.store]);check(x,'본인의 착용 확인만 선택하세요.',403);check(x.status==='예정','이미 확인된 건입니다.',409);
 await q("UPDATE aftercare SET status='완료',comfort=$2,issues=$3,note='',source='손님 앱',judge=NULL,done_at=now() WHERE id=$1",[x.id,v.comfort,v.issues.join(',')]);return {ok:true,id:x.id};
}
async function crmView(q,store){
 const rows=await q(`SELECT c.id,c.name,c.seg,COALESCE((SELECT json_agg(f.sku ORDER BY f.created_at DESC) FROM bv_customer_favorites f WHERE f.customer_id=c.id),'[]'::json) AS favorites,(SELECT max(r.created_at) FROM recall_log r WHERE r.customer_id=c.id AND r.store=c.store) AS last_contact,(SELECT count(*)::int FROM as_cases a WHERE a.customer_id=c.id AND a.store=c.store AND a.status<>'종결') AS open_cases FROM customers c JOIN LATERAL(SELECT required FROM consents WHERE customer_id=c.id ORDER BY id DESC LIMIT 1) consent ON consent.required WHERE c.store=$1 ORDER BY c.name,c.id LIMIT 250`,[store]);
 return {ok:true,customers:rows};
}
async function updateSegment(q,c,v){
 keys(v,['customerId','segment']);check(id(v.customerId)&&segments.includes(v.segment));await q('UPDATE customers SET seg=$2 WHERE id=$1 AND store=$3',[c.id,v.segment,c.store]);return {ok:true,id:c.id};
}
async function contact(q,c,v,staff){
 keys(v,['customerId','reason','how','result']);check(id(v.customerId)&&typeof v.reason==='string'&&v.reason.trim().length>0&&v.reason.length<=60&&['통화','방문'].includes(v.how)&&typeof v.result==='string'&&v.result.trim().length>0&&v.result.length<=60);
 const [r]=await q('INSERT INTO recall_log(customer_id,store,reason,how,result,created_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[c.id,c.store,v.reason.trim(),v.how,v.result.trim(),staff.username]);return {ok:true,id:r.id};
}
module.exports={customerView,favorite,openCase,staffView,owned,progress,respond,crmView,updateSegment,contact};
