'use strict';
const S=require('./public/assets/self-evidence-core');
const fail=(status,msg)=>{throw Object.assign(Error(msg),{status,visitStatus:status})};
let ready;
async function ensure(pool){
 if(!ready)ready=pool.query(`CREATE TABLE IF NOT EXISTS bv_self_evidence(
 id SERIAL PRIMARY KEY, request_id UUID NOT NULL UNIQUE, customer_id INT NOT NULL REFERENCES customers(id),
 store TEXT NOT NULL, consent_id INT NOT NULL REFERENCES consents(id), slot TEXT NOT NULL,
 evidence JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE INDEX IF NOT EXISTS bv_self_evidence_customer ON bv_self_evidence(customer_id,store,consent_id,slot,id DESC)`).catch(e=>{ready=null;throw e});
 await ready
}
async function latest(q,c,consentId){
 return q(`SELECT id,evidence,created_at FROM (
 SELECT DISTINCT ON (slot) id,evidence,created_at,slot FROM bv_self_evidence
 WHERE customer_id=$1 AND store=$2 AND consent_id=$3 AND created_at>=now()-interval '7 days'
 ORDER BY slot,id DESC) x ORDER BY id`,[c.id,c.store,consentId])
}
async function submit(q,c,consentId,v){
 if(!v||Object.keys(v).length!==2||typeof v.requestId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v.requestId))fail(400,'자가 기록 요청을 확인하세요.');
 let e;try{e=S.normalize(v.evidence)}catch(err){fail(400,err.message)}
 const [old]=await q('SELECT id,customer_id,store,consent_id,evidence FROM bv_self_evidence WHERE request_id=$1',[v.requestId]);
 if(old){if(old.customer_id!==c.id||old.store!==c.store||old.consent_id!==consentId||JSON.stringify(S.normalize(old.evidence))!==JSON.stringify(e))fail(409,'이전 자가 기록과 다른 요청입니다.');return old.id}
 const [r]=await q('INSERT INTO bv_self_evidence(request_id,customer_id,store,consent_id,slot,evidence) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[v.requestId,c.id,c.store,consentId,S.slot(e),JSON.stringify(e)]);return r.id
}
async function verify(q,c,consentId,refs){
 if(!refs?.length)return;
 // A later submission does not erase the original that was displayed to the operator.
 const rows=await q("SELECT id FROM bv_self_evidence WHERE customer_id=$1 AND store=$2 AND consent_id=$3 AND id=ANY($4::int[]) AND created_at>=now()-interval '7 days'",[c.id,c.store,consentId,refs]);
 if(rows.length!==refs.length)fail(409,'자가 기록의 고객·동의 또는 유효기간을 확인하세요. 손님을 다시 연결해 주세요.')
}
module.exports={ensure,latest,submit,verify};
