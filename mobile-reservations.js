'use strict';
// Account-bound reservations use the existing OS bookings table, never a mobile DB.
const CAP=2;
const PURPOSES=['신규 안경','검안 상담','피팅·A/S','픽업'];
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const check=(ok,message='예약 정보를 확인하세요.',status=400)=>{if(!ok)fail(status,message)};
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const keys=(v,a)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===a.length&&a.every(k=>Object.hasOwn(v,k));
function dateOK(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s}
function validate(v){check(keys(v,['requestId','date','time','purpose'])&&typeof v.requestId==='string'&&uuid.test(v.requestId)&&dateOK(v.date)&&typeof v.time==='string'&&/^(?:[01]\d|2[0-3]):(?:00|30)$/.test(v.time)&&PURPOSES.includes(v.purpose));return v}
const fields='id,store,date,time,purpose,status,created_at';
const timeOK=s=>typeof s==='string'&&/^(?:[01]\d|2[0-3]):(?:00|30)$/.test(s);
// Capacity only, not a claim about opening hours. Same store and active bookings as lockSlot.
async function availability(q,c,date,time){check(dateOK(date)&&timeOK(time));const [row]=await q("SELECT count(*)::int n FROM bookings WHERE store=$1 AND date=$2 AND time=$3 AND status<>'예약 취소'",[c.store,date,time]);return {ok:true,date,time,cap:CAP,remaining:Math.max(0,CAP-row.n)}}
async function ensure(pool){await pool.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS customer_id INT REFERENCES customers(id);
 ALTER TABLE bookings ADD COLUMN IF NOT EXISTS request_id UUID;
 ALTER TABLE bookings ADD COLUMN IF NOT EXISTS purpose TEXT;
 ALTER TABLE bookings ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT '예약 접수';
 CREATE UNIQUE INDEX IF NOT EXISTS bv_booking_request ON bookings(request_id) WHERE request_id IS NOT NULL;
 CREATE INDEX IF NOT EXISTS bv_booking_customer ON bookings(customer_id,store,id DESC);`)}
const slotKey=(b)=>'bv_booking_slot|'+JSON.stringify([b.store,b.date,b.time]);
async function lockSlot(q,b){await q('SELECT pg_advisory_xact_lock(hashtext($1))',[slotKey(b)]);const [n]=await q("SELECT count(*)::int n FROM bookings WHERE store=$1 AND date=$2 AND time=$3 AND status<>'예약 취소'",[b.store,b.date,b.time]);return n.n<CAP}
async function listCustomer(q,c){return q('SELECT '+fields+' FROM bookings WHERE customer_id=$1 AND store=$2 ORDER BY id DESC LIMIT 50',[c.id,c.store])}
async function create(q,c,value){const v=validate(value),b={...v,store:c.store};
 await q('SELECT pg_advisory_xact_lock(hashtext($1))',['bv_booking_request|'+v.requestId.toLowerCase()]);
 const [old]=await q('SELECT '+fields+',customer_id FROM bookings WHERE request_id=$1',[v.requestId]);
 if(old){check(old.customer_id===c.id&&old.store===c.store&&old.date===v.date&&old.time===v.time&&old.purpose===v.purpose,'다른 요청입니다.',409);const {customer_id,...booking}=old;return {ok:true,booking}}
 check(await lockSlot(q,b),'마감(정원 초과)',409);
 const [booking]=await q('INSERT INTO bookings(store,date,time,name,phone,customer_id,request_id,purpose) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING '+fields,[c.store,v.date,v.time,c.name,c.phone||'',c.id,v.requestId,v.purpose]);
 return {ok:true,booking}
}
const bookingId=v=>{check(keys(v,['id'])&&Number.isInteger(v.id)&&v.id>0&&v.id<=2147483647);return v.id};
async function cancel(q,c,v){const id=bookingId(v);const [old]=await q('SELECT '+fields+' FROM bookings WHERE id=$1 AND customer_id=$2 AND store=$3 FOR UPDATE',[id,c.id,c.store]);check(old,'본인의 예약을 확인하세요.',403);if(old.status==='예약 취소')return {ok:true,booking:old};check(old.status==='예약 접수','접수된 예약만 취소할 수 있습니다.',409);const [booking]=await q("UPDATE bookings SET status='예약 취소' WHERE id=$1 RETURNING "+fields,[id]);return {ok:true,booking}}
async function listStaff(q,store,date){check(!date||dateOK(date));return q("SELECT "+fields+",name,customer_id FROM bookings b WHERE store=$1 AND ($2::text IS NULL OR date=$2) AND (b.customer_id IS NULL OR EXISTS(SELECT 1 FROM customers c JOIN LATERAL(SELECT required FROM consents WHERE customer_id=c.id ORDER BY id DESC LIMIT 1) v ON v.required WHERE c.id=b.customer_id AND c.store=b.store)) ORDER BY date,time,id LIMIT 100",[store,date||null])}
async function ownedCustomer(q,store,v){const id=bookingId(v);const [b]=await q('SELECT customer_id FROM bookings WHERE id=$1 AND store=$2',[id,store]);check(b?.customer_id,'연결된 해당 매장 예약을 확인하세요.',403);return b.customer_id}
async function checkIn(q,c,v){const id=bookingId(v);const [old]=await q('SELECT '+fields+' FROM bookings WHERE id=$1 AND customer_id=$2 AND store=$3 FOR UPDATE',[id,c.id,c.store]);check(old,'해당 매장 예약을 확인하세요.',403);if(old.status==='매장 방문')return {ok:true,booking:old};check(old.status==='예약 접수','접수된 예약만 방문 처리할 수 있습니다.',409);const [booking]=await q("UPDATE bookings SET status='매장 방문' WHERE id=$1 RETURNING "+fields,[id]);return {ok:true,booking}}
// Closing an appointment is independent of processing, dispensing and payment.
// A confirmed arrival must exist. Never attach this visit to a guessed order.
async function completeVisit(q,c,v){const id=bookingId(v);const [old]=await q('SELECT '+fields+' FROM bookings WHERE id=$1 AND customer_id=$2 AND store=$3 FOR UPDATE',[id,c.id,c.store]);check(old,'해당 매장 예약을 확인하세요.',403);if(old.status==='방문 완료')return {ok:true,booking:old};check(old.status==='매장 방문','방문 확인 후에만 완료할 수 있습니다.',409);const [booking]=await q("UPDATE bookings SET status='방문 완료' WHERE id=$1 RETURNING "+fields,[id]);return {ok:true,booking}}
// The existing public booking endpoint uses the same slot lock as the app.
async function insertLegacy(pool,b){const client=await pool.connect();try{await client.query('BEGIN');const q=async(s,p)=>(await client.query(s,p)).rows;if(!await lockSlot(q,b)){await client.query('ROLLBACK');return null}const [row]=await q('INSERT INTO bookings(store,date,time,name,phone) VALUES($1,$2,$3,$4,$5) RETURNING store,date,time,name,phone',[b.store,b.date,b.time,b.name,b.phone||'']);await client.query('COMMIT');return row}catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}}
// One read-only projection for both customer and staff lists. The underlying
// workorder's operational status is separate from the linked evidence.
const orderProgressSQL=`CASE WHEN EXISTS(SELECT 1 FROM bv_eyewear b WHERE b.customer_id=w.customer_id AND b.store=w.store AND b.order_id=w.id AND b.pair_id IS NULL) THEN '인도 완료'
 WHEN EXISTS(SELECT 1 FROM fit_results f WHERE f.customer_id=w.customer_id AND f.store=w.store AND f.workorder_id=w.id) THEN '피팅 기록'
 ELSE '가공 지시서 발행' END`;
// Only the explicitly persisted master-order quote may be shown. No clinical data is projected.
const orderQuoteJoins=`LEFT JOIN bv_master_orders mo ON mo.order_id=w.id AND mo.customer_id=w.customer_id AND mo.store=w.store
 LEFT JOIN quotes src ON src.customer_id=w.customer_id AND src.store=w.store AND src.id=(mo.request->'sourceQuote'->>'id')::int`;
const orderQuoteField=`CASE WHEN src.id IS NOT NULL THEN jsonb_build_object('id',src.id,'no',src.no) ELSE NULL END AS "quoteRef"`;
function customerOrderDisplay(progress,workStatus){
 if(progress==='인도 완료'||progress==='피팅 기록')return progress;
 if(progress!=='가공 지시서 발행')return '진행 확인 필요';
 const labels={'검토용':'상품·가공 검토 중','발행':'가공 지시서 발행','가공 중':'가공 중','가공 완료':'가공 완료 · 피팅 대기'};return Object.hasOwn(labels,workStatus)?labels[workStatus]:'진행 확인 필요';
}
async function listOrders(q,c){const rows=await q(`SELECT w.id,w.frame,w.lens,w.created_at,w.status AS work_status,
 ${orderProgressSQL} AS status,${orderQuoteField}
 FROM workorders w ${orderQuoteJoins} WHERE w.customer_id=$1 AND w.store=$2 ORDER BY w.id DESC LIMIT 50`,[c.id,c.store]);
 return rows.map(({work_status,...row})=>({...row,displayStatus:customerOrderDisplay(row.status,work_status)}))
}
module.exports={CAP,PURPOSES,dateOK,validate,ensure,availability,listCustomer,create,cancel,listStaff,ownedCustomer,checkIn,completeVisit,insertLegacy,listOrders,orderProgressSQL,orderQuoteJoins,orderQuoteField,customerOrderDisplay};
