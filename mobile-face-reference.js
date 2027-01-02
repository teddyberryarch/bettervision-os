'use strict';
// Numeric photo-reference only; never a prescription, confirmed measurement or raw photo.
const {normalizeFaceRef}=require('./public/assets/mobile-core');
let init;
async function ensure(pool){
 if(!init)init=pool.query(`CREATE TABLE IF NOT EXISTS bv_face_photo_references(
 id SERIAL PRIMARY KEY,request_id UUID NOT NULL UNIQUE,customer_id INT NOT NULL REFERENCES customers(id),store TEXT NOT NULL,
 consent_id INT NOT NULL REFERENCES consents(id),actor TEXT NOT NULL,record JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE INDEX IF NOT EXISTS bv_face_photo_customer ON bv_face_photo_references(customer_id,store,id DESC);`).catch(e=>{init=null;throw e});
 await init
}
const fail=(status,msg)=>{throw Object.assign(Error(msg),{status})};
const output=r=>r?{id:r.id,record:normalizeFaceRef(r.record),created_at:r.created_at}:null;
async function latest(q,c){
 const [row]=await q('SELECT id,record,created_at FROM bv_face_photo_references WHERE customer_id=$1 AND store=$2 AND consent_id=$3 ORDER BY id DESC LIMIT 1',[c.id,c.store,c.consentId]);
 return {ok:true,customerId:c.id,reference:output(row)};
}
async function save(q,c,staff,v){
 if(typeof v.requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v.requestId))fail(400,'요청 ID 확인');
 let record;try{record=normalizeFaceRef(v.record)}catch(e){fail(400,e.message)}
 const [newRow]=await q('INSERT INTO bv_face_photo_references(request_id,customer_id,store,consent_id,actor,record) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(request_id) DO NOTHING RETURNING id,record,created_at',[v.requestId,c.id,c.store,c.consentId,staff.username,JSON.stringify(record)]);
 if(newRow)return {ok:true,customerId:c.id,reference:output(newRow),replay:false};
 const [old]=await q('SELECT * FROM bv_face_photo_references WHERE request_id=$1',[v.requestId]);
 if(!old||old.customer_id!==c.id||old.store!==c.store||old.consent_id!==c.consentId||old.actor!==staff.username||JSON.stringify(normalizeFaceRef(old.record))!==JSON.stringify(record))fail(409,'기존 요청과 다른 참고값입니다.');
 return {ok:true,customerId:c.id,reference:output(old),replay:true};
}
module.exports={ensure,latest,save};
