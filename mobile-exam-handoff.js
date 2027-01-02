'use strict';
// A same-day staff-to-staff task, distinct from clinical visits, findings and prescriptions.
const fail=(status,msg)=>{throw Object.assign(Error(msg),{status})};
const valid=n=>Number.isInteger(n)&&n>0&&n<=2147483647;
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
let init;
async function ensure(pool){
 if(!init)init=pool.query(`CREATE TABLE IF NOT EXISTS bv_mobile_exam_handoffs(
 id SERIAL PRIMARY KEY, customer_id INT NOT NULL REFERENCES customers(id), store TEXT NOT NULL,
 consent_id INT NOT NULL, booking_id INT, day DATE NOT NULL, status TEXT NOT NULL DEFAULT 'waiting'
 CHECK(status IN ('waiting','received','cancelled')), created_by TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 resolved_by TEXT, resolved_at TIMESTAMPTZ);
 CREATE INDEX IF NOT EXISTS bv_exam_handoff_day ON bv_mobile_exam_handoffs(store,day,status,id);`).catch(e=>{init=null;throw e});
 await init;
}
const projection='h.id,h.customer_id AS "customerId",h.booking_id AS "bookingId",h.status,h.created_at,c.name';
async function list(q,store,date=today()){
 const rows=await q(`SELECT ${projection} FROM bv_mobile_exam_handoffs h JOIN customers c ON c.id=h.customer_id AND c.store=h.store
 JOIN LATERAL(SELECT id,required FROM consents WHERE customer_id=c.id ORDER BY id DESC LIMIT 1) live ON live.required AND live.id=h.consent_id
 WHERE h.store=$1 AND h.day=$2::date AND h.status<>'cancelled'
 AND (h.booking_id IS NULL OR EXISTS(SELECT 1 FROM bookings b WHERE b.id=h.booking_id AND b.store=h.store AND b.customer_id=h.customer_id AND b.status='매장 방문' AND b.date=$2::text))
 ORDER BY CASE WHEN h.status='waiting' THEN 0 ELSE 1 END,h.id LIMIT 101`,[store,date]);
 return {ok:true,store,date,items:rows.slice(0,100),truncated:rows.length>100};
}
async function mutate(q,c,actor,v,date=today()){
 if(!v||!['send','receive','cancel'].includes(v.action)||v.customerId!==c.id)fail(400,'검안 전달 요청을 확인하세요.');
 const isSend=v.action==='send',allowed=isSend?['action','customerId','bookingId']:['action','customerId','requestId'];
 if(Object.keys(v).length!==allowed.length||!allowed.every(k=>Object.hasOwn(v,k)))fail(400,'검안 전달 요청을 확인하세요.');
 if(isSend){
  if(v.bookingId!==null&&!valid(v.bookingId))fail(400,'방문 예약 원본을 확인하세요.');
  if(v.bookingId!==null){const [b]=await q("SELECT id FROM bookings WHERE id=$1 AND customer_id=$2 AND store=$3 AND date=$4 AND status='매장 방문'",[v.bookingId,c.id,c.store,date]);if(!b)fail(409,'오늘 방문 확인된 예약이 아닙니다.');}
  // customerConsent() holds the customer row lock in the surrounding transaction.
  const [existing]=await q(`SELECT id,status FROM bv_mobile_exam_handoffs WHERE customer_id=$1 AND store=$2 AND consent_id=$3 AND day=$4::date AND booking_id IS NOT DISTINCT FROM $5::int AND status<>'cancelled' ORDER BY id DESC LIMIT 1`,[c.id,c.store,c.consentId,date,v.bookingId]);
  if(existing)return {ok:true,requestId:existing.id,customerId:c.id,bookingId:v.bookingId,status:existing.status,changed:false};
  const [r]=await q("INSERT INTO bv_mobile_exam_handoffs(customer_id,store,consent_id,day,booking_id,created_by) VALUES($1,$2,$3,$4::date,$5,$6) RETURNING id,status",[c.id,c.store,c.consentId,date,v.bookingId,actor]);
  return {ok:true,requestId:r.id,customerId:c.id,bookingId:v.bookingId,status:r.status,changed:true};
 }
 if(!valid(v.requestId))fail(400,'검안 전달 번호를 확인하세요.');
 const [h]=await q(`SELECT id,status,booking_id FROM bv_mobile_exam_handoffs WHERE id=$1 AND customer_id=$2 AND store=$3 AND consent_id=$4 AND day=$5::date FOR UPDATE`,[v.requestId,c.id,c.store,c.consentId,date]);
 if(!h)fail(403,'같은 매장·고객의 오늘 전달 요청이 아닙니다.');
 if(h.status!=='waiting')fail(409,'이미 처리된 전달 요청입니다. 목록을 다시 확인하세요.');
 if(v.action==='receive'&&h.booking_id!==null){const [b]=await q("SELECT id FROM bookings WHERE id=$1 AND customer_id=$2 AND store=$3 AND date=$4 AND status='매장 방문'",[h.booking_id,c.id,c.store,date]);if(!b)fail(409,'방문 상태가 변경됐습니다.');}
 const next=v.action==='receive'?'received':'cancelled';
 await q("UPDATE bv_mobile_exam_handoffs SET status=$1,resolved_by=$2,resolved_at=now() WHERE id=$3",[next,actor,h.id]);
 return {ok:true,requestId:h.id,customerId:c.id,bookingId:h.booking_id,status:next,changed:true};
}
module.exports={ensure,list,mutate};
