'use strict';
const core=require('./public/assets/eyewear-core');
const {isDeepStrictEqual}=require('node:util');
const reject=message=>{throw Object.assign(Error(message),{visitStatus:409})};
const schema=`CREATE TABLE IF NOT EXISTS bv_eyewear (
 id SERIAL PRIMARY KEY, request_id UUID UNIQUE NOT NULL,
 customer_id INT NOT NULL REFERENCES customers(id), store TEXT NOT NULL,
 staff TEXT NOT NULL, consent_id INT NOT NULL REFERENCES consents(id),
 visit_id INT REFERENCES bv_optical_visits(id), order_id INT UNIQUE REFERENCES workorders(id),
 fitting_id INT UNIQUE REFERENCES fit_results(id), sale_id INT REFERENCES sales(id), care_id INT UNIQUE REFERENCES aftercare(id),
 pair_id INT REFERENCES bv_eyewear(id), stage TEXT, record JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 CHECK ((pair_id IS NULL AND visit_id IS NOT NULL AND order_id IS NOT NULL AND stage IS NULL)
 OR (pair_id IS NOT NULL AND visit_id IS NULL AND order_id IS NULL AND stage IN ('7','30','extra'))));
 CREATE INDEX IF NOT EXISTS bv_pair_customer ON bv_eyewear(customer_id,store,id DESC);
 CREATE UNIQUE INDEX IF NOT EXISTS bv_pair_day ON bv_eyewear(pair_id,stage) WHERE stage IN ('7','30')`;
let ready;
async function ensure(pool){
 if(!ready)ready=pool.query(schema).catch(e=>{ready=null;throw e});
 await ready
}
const obj=x=>{try{return typeof x==='string'?JSON.parse(x):x}catch{return null}};
async function read(q,args){
 const mine=sql=>q(sql+' WHERE customer_id=$1 AND store=$2 ORDER BY id DESC',args);
 const visits=await mine('SELECT id,created_at,exam_id,record FROM bv_optical_visits');
 const orders=await mine('SELECT id,frame,sku,lens,rx,created_at FROM workorders');
 for(const o of orders)o.rx=obj(o.rx);
 const fittings=await mine('SELECT id,workorder_id,frame,actual,created_at FROM fit_results');
 for(const f of fittings)f.actual=obj(f.actual);
 const sales=(await mine('SELECT id,sku,qty,cat,date FROM sales')).filter(x=>x.cat==='테'&&x.qty>0);
 const cares=await mine('SELECT id,sale_date,due_date,status,comfort,issues,judge,done_at FROM aftercare');
 const cases=await mine('SELECT id,aftercare_id,status,cause,action FROM as_cases');
 const sizes=(await q('SELECT id,face_width,ear_depth,measured_at FROM measurements WHERE customer_id=$1 AND store=$2 AND provisional IS FALSE AND face_width>0 AND ear_depth>0 ORDER BY id DESC LIMIT 10',args));
 const logs=await mine("SELECT id,pair_id,record,to_char(created_at AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD') AS day FROM bv_eyewear");
 const pairs=logs.filter(x=>!x.pair_id);
 for(const p of pairs)p.checks=logs.filter(x=>x.pair_id===p.id);
 return {visits,orders,fittings,sales,cares,cases,sizes,pairs}
}
async function handle(q,staff,id,write){
 const args=[id,staff.store];
 if(write){
   const {requestId,consentId,record:r}=write;
   const [old]=await q('SELECT id,record,staff,consent_id FROM bv_eyewear WHERE customer_id=$1 AND store=$2 AND request_id=$3',[...args,requestId]);
   if(old){
     if(old.staff!==staff.username||old.consent_id!==consentId||!isDeepStrictEqual(old.record,r))reject('이미 처리된 요청입니다. 이력을 확인하세요.');
     return {...await read(q,args),saved:old.id}
   }
   const data=await read(q,args);
   try{core.validate(data,r)}catch(e){reject(e.message)}
   if(r.kind==='check'&&r.stage!=='extra'){
     const [today]=await q("SELECT to_char(now() AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD') AS day");
     if(core.plus(core.by(data.pairs,r.pair).day,+r.stage)>today.day)reject('아직 예정일 전입니다. 추가 확인으로 기록하세요.');
   }
   const [saved]=await q(`INSERT INTO bv_eyewear
   (customer_id,store,request_id,consent_id,staff,visit_id,order_id,fitting_id,sale_id,care_id,pair_id,stage,record)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
   [...args,requestId,consentId,staff.username,r.visit,r.order,r.fitting,r.sale,r.care,r.pair,r.stage,JSON.stringify(r)]);
   return {...await read(q,args),saved:saved.id}
 }
 return read(q,args)
}
// Only show this store's pending reviews. Existing 7-day checks stay in the legacy queue.
async function due(pool,staff){
 await ensure(pool);
 const {rows}=await pool.query(`SELECT p.id,p.customer_id,c.name,w.frame,d.n AS stage,
 to_char((p.created_at AT TIME ZONE 'Asia/Seoul')::date+d.n,'YYYY-MM-DD') AS due
 FROM bv_eyewear p JOIN customers c ON c.id=p.customer_id AND c.store=p.store
 JOIN workorders w ON w.id=p.order_id AND w.customer_id=c.id AND w.store=c.store
 CROSS JOIN (VALUES (7),(30)) AS d(n)
 WHERE p.store=$1 AND p.pair_id IS NULL AND (p.care_id IS NULL OR d.n=30)
 AND (SELECT required FROM consents WHERE customer_id=c.id ORDER BY id DESC LIMIT 1) IS TRUE
 AND NOT EXISTS(SELECT 1 FROM bv_eyewear x WHERE x.pair_id=p.id AND x.stage=d.n::text)
 AND (p.created_at AT TIME ZONE 'Asia/Seoul')::date+d.n <= (now() AT TIME ZONE 'Asia/Seoul')::date
 ORDER BY due,p.id LIMIT 100`,[staff.store]);
 return rows
}
module.exports={ensure,handle,due};
