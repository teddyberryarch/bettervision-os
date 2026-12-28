'use strict';
const P=require('./public/assets/previsit-core');
const fail=(status,msg)=>{throw Object.assign(Error(msg),{status,visitStatus:status})};
let ready;
async function ensure(pool){
 if(!ready)ready=pool.query(`CREATE TABLE IF NOT EXISTS bv_previsit_intake(
 id SERIAL PRIMARY KEY,request_id UUID NOT NULL UNIQUE,customer_id INT NOT NULL REFERENCES customers(id),
 store TEXT NOT NULL,consent_id INT NOT NULL REFERENCES consents(id),form JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE INDEX IF NOT EXISTS bv_previsit_customer ON bv_previsit_intake(customer_id,store,id DESC)`).catch(e=>{ready=null;throw e});
 await ready;
}
const consumed=async(q,id)=>!!(await q("SELECT id FROM bv_optical_visits WHERE record->'basic'->>'intakeRef'=$1 LIMIT 1",[String(id)])).length;
async function latest(q,c,consentId){
 const [r]=await q("SELECT id,form,created_at, created_at>=now()-interval '24 hours' AS fresh FROM bv_previsit_intake WHERE customer_id=$1 AND store=$2 AND consent_id=$3 ORDER BY id DESC LIMIT 1",[c.id,c.store,consentId]);
 if(!r)return null;
 return {...r,consumed:await consumed(q,r.id)};
}
async function submit(q,c,consentId,v){
 if(!v||Object.keys(v).length!==2||typeof v.requestId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v.requestId))fail(400,'문진 요청을 확인하세요.');
 let form;try{form=P.normalize(v.form)}catch(e){fail(400,e.message)}
 const [old]=await q('SELECT id,customer_id,store,consent_id,form FROM bv_previsit_intake WHERE request_id=$1',[v.requestId]);
 if(old){if(old.customer_id!==c.id||old.store!==c.store||old.consent_id!==consentId||JSON.stringify(P.normalize(old.form))!==JSON.stringify(form))fail(409,'이전 문진과 다른 요청입니다.');return old.id}
 const [r]=await q('INSERT INTO bv_previsit_intake(request_id,customer_id,store,consent_id,form) VALUES($1,$2,$3,$4,$5) RETURNING id',[v.requestId,c.id,c.store,consentId,JSON.stringify(form)]);return r.id
}
async function verify(q,c,consentId,b,final){
 if(!b)return;
 const r=await latest(q,c,consentId);
 if(!b.intakeRef){if(r?.fresh&&!r.consumed)fail(409,'새 사전 문진이 있습니다. 손님을 다시 확인해 연결하세요.');return}
 if(!r||r.id!==b.intakeRef||!r.fresh||r.consumed)fail(409,'문진이 변경·만료되었거나 이미 사용되었습니다. 손님 기록을 다시 확인하세요.');
 const f=P.normalize(r.form),prompts=P.prompts(f);
 if(final&&(f.risk.length||f.riskStatus==='unsure'&&!b.intakeRiskReviewed||prompts.near&&!b.intake.near&&b.near.review!=='not-indicated'))fail(409,'고객이 입력한 위험 소견 또는 추가 검사 범위를 확인하세요. 최종 확정 대신 검사 기록으로 저장할 수 있습니다.');
}
module.exports={ensure,latest,submit,verify};
