'use strict';
// Account-scoped projections and merchandise consultation requests over the OS DB.
const valid=require('./mobile-reservations');
const fail=(status,error)=>{throw Object.assign(Error(error),{status})};
const check=(v,error='상품 요청 내용을 확인하세요.',status=400)=>{if(!v)fail(status,error)};
const keys=(v,a)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===a.length&&a.every(k=>Object.hasOwn(v,k));
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const int=v=>Number.isInteger(v)&&v>0&&v<=2147483647;
const fields='id,store,kind,items,date,time,status,created_at,mobile_items,mobile_pair_id';
const pending=['상담 접수','예약','주문 접수'];
const cancellable=[...pending,'상담 확인'];
function nextConsultation(from,to){
 if(from===to&&['상담 확인','상담 완료','취소'].includes(to))return to;
 check((pending.includes(from)&&['상담 확인','취소'].includes(to))||(from==='상담 확인'&&['상담 완료','취소'].includes(to)),'상담 상태를 순서대로 처리하세요.',409);
 return to;
}
async function ensure(pool){
 await pool.query(`ALTER TABLE pickups ADD COLUMN IF NOT EXISTS mobile_request_id UUID;
 ALTER TABLE pickups ADD COLUMN IF NOT EXISTS mobile_items JSONB;
 ALTER TABLE pickups ADD COLUMN IF NOT EXISTS mobile_pair_id INT;
 CREATE UNIQUE INDEX IF NOT EXISTS bv_pickup_request ON pickups(mobile_request_id) WHERE mobile_request_id IS NOT NULL;
 CREATE INDEX IF NOT EXISTS bv_pickup_customer ON pickups(customer_id,store,id DESC)`);
}
async function view(q,c,db){
 const a=await db.getCustomer(c.id,q);
 const membership={points:Number(a?.points||0),tier:a?.tier||'웰컴',earnRate:a?.earnRate??null,nextTier:a?.nextTier??null};
 const measurements=await q("SELECT id,measured_at,pd,face_width,size_code,method FROM measurements WHERE customer_id=$1 AND store=$2 AND source='매장' AND provisional IS FALSE ORDER BY id DESC LIMIT 1",[c.id,c.store]);
 const quotes=(await db.quotesForCustomer(c.id,q,true)).filter(x=>x.store===c.store);
 // Do not expose detailed prescriptions, operator identities, or family records.
 const v=(await db.visionFor(c.id,q)).members.find(x=>x.member==='본인');
 const vision=v?{last:v.last,next:v.next,months:v.months,due:v.due,exams:v.exams.map(x=>({date:x.date,se:x.se})).slice(-24)}:null;
 const purchases=await q(`SELECT sku,max(name) AS name,max(cat) AS cat,max(date) FILTER (WHERE qty>0) AS last_date,SUM(qty)::int AS net_qty FROM sales WHERE customer_id=$1 AND store=$2 GROUP BY sku HAVING SUM(qty)>0 ORDER BY max(date) DESC LIMIT 30`,[c.id,c.store]);
 const pickups=await q('SELECT '+fields+' FROM pickups WHERE customer_id=$1 AND store=$2 AND mobile_request_id IS NOT NULL ORDER BY id DESC LIMIT 50',[c.id,c.store]);
 return {membership,measurement:measurements[0]||null,quotes,vision,purchases,pickups};
}
function normalize(v,catalog){
 check(keys(v,['requestId','date','items','pair'])&&typeof v.requestId==='string'&&uuid.test(v.requestId)&&valid.dateOK(v.date)&&Array.isArray(v.items)&&v.items.length>0&&v.items.length<=12&&(v.pair===null||int(v.pair)));
 check(new Set(v.items.map(x=>x?.sku)).size===v.items.length);
 const items=v.items.map(x=>{check(keys(x,['sku','qty'])&&typeof x.sku==='string'&&Number.isInteger(x.qty)&&x.qty>=1&&x.qty<=5);const p=catalog.find(i=>i.sku===x.sku);check(p,'등록된 상품만 선택하세요.');return {sku:p.sku,qty:x.qty,name:p.name,cat:p.cat}});
 return {...v,items};
}
async function create(q,c,v,catalog){
 const a=normalize(v,catalog);
 if(a.pair!==null){const [p]=await q('SELECT id FROM bv_eyewear WHERE id=$1 AND customer_id=$2 AND store=$3 AND pair_id IS NULL',[a.pair,c.id,c.store]);check(p,'본인의 인도 안경만 선택하세요.',403)}
 const kind=a.pair?'R':a.items.some(x=>['렌즈','콘택트'].includes(x.cat))?'A':a.items.every(x=>x.cat==='액세서리')?'C':'B';
 const payload=a.items.map(({sku,qty})=>({sku,qty})),names=a.items.map(x=>x.name+' ×'+x.qty).join(' / ');
 await q('SELECT pg_advisory_xact_lock(hashtext($1))',['bv_pickup_request|'+a.requestId.toLowerCase()]);
 const [old]=await q('SELECT '+fields+',customer_id FROM pickups WHERE mobile_request_id=$1',[a.requestId]);
 if(old){check(old.customer_id===c.id&&old.store===c.store&&old.date===a.date&&old.mobile_pair_id===a.pair&&JSON.stringify(old.mobile_items?.map(x=>({sku:x.sku,qty:x.qty})))===JSON.stringify(payload),'이미 사용한 요청입니다.',409);const {customer_id,...pickup}=old;return {ok:true,pickup}}
 const [pickup]=await q(`INSERT INTO pickups(store,customer_id,name,phone,kind,items,rx,date,time,pay_type,amount,deposit,status,mobile_request_id,mobile_items,mobile_pair_id) VALUES($1,$2,$3,$4,$5,$6,'',$7,'','매장 결제',0,0,$8,$9,$10,$11) RETURNING ${fields}`,[c.store,c.id,c.name,c.phone||'',kind,names,a.date,'상담 접수',a.requestId,JSON.stringify(payload),a.pair]);
 return {ok:true,pickup};
}
async function cancel(q,c,v){
 check(keys(v,['id'])&&int(v.id));const [old]=await q('SELECT '+fields+' FROM pickups WHERE id=$1 AND customer_id=$2 AND store=$3 AND mobile_request_id IS NOT NULL FOR UPDATE',[v.id,c.id,c.store]);check(old,'본인의 상품 요청만 선택하세요.',403);
 if(old.status==='취소')return {ok:true,pickup:old};
 check(cancellable.includes(old.status),'상담 완료 전만 취소할 수 있습니다.',409);
 const [pickup]=await q("UPDATE pickups SET status='취소' WHERE id=$1 RETURNING "+fields,[v.id]);return {ok:true,pickup};
}
async function staffView(q,store){
 return q("SELECT "+fields.split(',').map(k=>'p.'+k).join(',')+",c.name,c.id AS customer_id FROM pickups p JOIN customers c ON c.id=p.customer_id AND c.store=p.store JOIN LATERAL(SELECT required FROM consents WHERE customer_id=c.id ORDER BY id DESC LIMIT 1) v ON v.required WHERE p.store=$1 AND p.mobile_request_id IS NOT NULL ORDER BY p.id DESC LIMIT 100",[store]);
}
async function owned(q,store,v){
 check(keys(v,['id','status'])&&int(v.id)&&['상담 확인','상담 완료','취소'].includes(v.status));
 const [p]=await q('SELECT customer_id FROM pickups WHERE id=$1 AND store=$2 AND mobile_request_id IS NOT NULL',[v.id,store]);
 check(p?.customer_id,'해당 매장 상담 요청을 확인하세요.',403);return p.customer_id;
}
async function progress(q,c,v){
 const [old]=await q('SELECT '+fields+' FROM pickups WHERE id=$1 AND customer_id=$2 AND store=$3 AND mobile_request_id IS NOT NULL FOR UPDATE',[v.id,c.id,c.store]);
 check(old,'해당 매장 상담 요청을 확인하세요.',403);
 const next=nextConsultation(old.status,v.status);
 if(next===old.status)return {ok:true,pickup:old};
 const [pickup]=await q('UPDATE pickups SET status=$2 WHERE id=$1 RETURNING '+fields,[v.id,next]);return {ok:true,pickup};
}
function matchValues(v){
 check(keys(v,['face','temple','pd'])&&typeof v.face==='number'&&v.face>=120&&v.face<=155&&typeof v.temple==='number'&&v.temple>=130&&v.temple<=155&&typeof v.pd==='number'&&v.pd>=30&&v.pd<=100,'참고 안면 폭·템플·PD 값을 확인하세요.');return v;
}
async function match(c,v,db){
 const a=matchValues(v),r=await db.judgeByMeasure({...a,store:c.store});check(r.ok,r.error);
 const catalog=await db.catalogWithPolicy();
 return {ok:true,store:c.store,reference:true,hidden:r.hidden,items:r.items.map(x=>({sku:x.sku,name:x.name,price:catalog.find(p=>p.sku===x.sku)?.price??x.price,level:x.level,lv:x.lv,score:x.score,spec:{a:x.spec.a,dbl:x.spec.dbl,temple:x.spec.temple},why:x.why.filter(w=>!w.includes('블랭크'))}))};
}
module.exports={ensure,view,normalize,create,cancel,staffView,owned,progress,nextConsultation,matchValues,match};
