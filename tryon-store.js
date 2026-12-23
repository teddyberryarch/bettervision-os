'use strict';
const {getConsent,getCustomer}=require('./db');
const mem={tryons:[]};
let pool=null,ready=false;
async function init(){
  if(!process.env.DATABASE_URL)return;
  const {Pool}=require('pg');
  pool=new Pool({connectionString:process.env.DATABASE_URL,max:2,
    ssl:process.env.PGSSL==='off'?false:{rejectUnauthorized:true}});
  await pool.query(`CREATE TABLE IF NOT EXISTS tryon_sessions(id SERIAL PRIMARY KEY, customer_id INT NOT NULL REFERENCES customers(id), store TEXT NOT NULL, favorite TEXT NOT NULL, choices JSONB NOT NULL, after_ratings JSONB, created_by TEXT, created_at TIMESTAMPTZ DEFAULT now())`);
  await pool.query('CREATE INDEX IF NOT EXISTS tryon_customer_store ON tryon_sessions(customer_id,store,id DESC)');
  ready=true;
}
async function fitAccess(cid,store,who){
  if(!store||(who?.role==='store'&&who.store!==store))return false;
  return !!(await getConsent(cid))?.required;
}
// A visit records the wearer's report, never an automatically inferred size or face code.
const tryFields={side:['편안함','조임','헐거움'],nose:['편안함','눌림','흘러내림'],ear:['편안함','당김','남음'],feel:['편안함','보통','불편함']};
function validRatings(r){
  return r && Object.keys(tryFields).every(k=>tryFields[k].includes(r[k]));
}
function tryVisitText(v){
  const r=v.choices.find(x=>x.key===v.favorite);
  const part=q=>'관자놀이 '+q.side+', 코 '+q.nose+', 귀 뒤 '+q.ear+', 전체 '+q.feel;
  return v.choices.length+'개 비교 후 프런트 '+v.favorite[0]+' / 템플 '+v.favorite[1]+' 선택. '+part(r)+(v.after?' → 조정 후 '+part(v.after):'');
}
async function recordTryOn(b,who){
  const fail=error=>({ok:false,error});
  const cid=b.customer_id,c=await getCustomer(cid);
  if(!Number.isSafeInteger(cid)||!c||!(await fitAccess(cid,c.store,who)))return fail('지점과 기록 동의를 확인해 주세요.');
  const choices=b.choices;
  const allowed=['customer_id','source','choices','favorite','after'];
  if(b.source!=='manual'||Object.keys(b).some(k=>!allowed.includes(k))||!Array.isArray(choices)||choices.length<1||choices.length>9 ||
     choices.some(q=>!validRatings(q)||typeof q.key!=='string'||!(/^[SML]{2}$/).test(q.key)||Object.keys(q).length!==5)||
     new Set(choices.map(q=>q.key)).size!==choices.length||!choices.some(q=>q.key===b.favorite)||
     (b.after!=null&&(!validRatings(b.after)||Object.keys(b.after).length!==4)))
    return fail('직접 기록한 조합과 선호 선택을 확인해 주세요.');
  const v={customer_id:cid,store:c.store,favorite:b.favorite,choices,after:b.after??null};
  if(ready){
    const q=await pool.query(`INSERT INTO tryon_sessions(customer_id,store,favorite,choices,after_ratings,created_by)
      SELECT id,store,$3,$4::jsonb,$5::jsonb,$6 FROM customers WHERE id=$1 AND store=$2
      AND (SELECT required FROM consents WHERE customer_id=$1 ORDER BY id DESC LIMIT 1) IS TRUE RETURNING id,created_at`,
      [cid,c.store,v.favorite,JSON.stringify(choices),v.after?JSON.stringify(v.after):null,who?.username||null]);
    if(!q.rowCount)return fail('지점이나 동의 상태가 변경됐습니다.');
    Object.assign(v,q.rows[0]);
  }else{
    v.id=mem.tryons.length+1;v.created_at=new Date().toISOString();
    mem.tryons.push(JSON.parse(JSON.stringify(v)));
  }
  return {ok:true,id:v.id,summary:tryVisitText(v)};
}
async function tryHistory(c){
  if(!c||!(await getConsent(c.id))?.required)return [];
  const visits=ready?(await pool.query('SELECT id,created_at,favorite,choices,after_ratings AS "after" FROM tryon_sessions WHERE customer_id=$1 AND store=$2 ORDER BY id DESC',[c.id,c.store])).rows:
    mem.tryons.filter(v=>v.customer_id===+c.id&&v.store===c.store).reverse();
  return visits.map(v=>({id:v.id,created_at:v.created_at,summary:tryVisitText(v),favorite:v.favorite,choices:v.choices,after:v.after}));
}


module.exports={init,recordTryOn,tryHistory};
