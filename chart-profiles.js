'use strict';
const P=require('./public/assets/chart-profile-core');
const fail=(status,m)=>{throw Object.assign(Error(m),{status})};
const checked=fn=>{try{return fn()}catch(e){fail(400,e.message)}};
let init;
async function ensure(pool){
 if(!init)init=pool.query(`CREATE TABLE IF NOT EXISTS bv_chart_profiles(
  store TEXT NOT NULL, device_id UUID NOT NULL, name TEXT NOT NULL,
  display JSONB NOT NULL, calibration JSONB NOT NULL, updated_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(store,device_id,name))`).catch(e=>{init=null;throw e});
 await init;
}
function context(staff,deviceId){if(staff?.role!=='store'||staff.permission!=='optical'||!staff.store||!staff.username)fail(403,'검안 담당 매장 계정 전용입니다.');return {store:staff.store,account:staff.username,deviceId:checked(()=>P.device(deviceId))}}
async function list(q,staff,deviceId){
 const c=context(staff,deviceId);
 const profiles=await q('SELECT name,display,calibration,updated_at FROM bv_chart_profiles WHERE store=$1 AND device_id=$2 ORDER BY name LIMIT 20',[c.store,c.deviceId]);
 return {ok:true,...c,profiles};
}
async function save(q,staff,v){
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==6||!['deviceId','expectedStore','expectedAccount','name','display','calibration'].every(k=>Object.hasOwn(v,k)))fail(400,'보정 설정을 확인하세요.');
 const c=context(staff,v.deviceId);if(c.store!==v.expectedStore||c.account!==v.expectedAccount)fail(409,'로그인 매장 또는 담당 계정이 변경됐습니다. 목록을 다시 조회하세요.');
 const p=checked(()=>P.setting({name:v.name,display:v.display,calibration:v.calibration}));
 await q('SELECT pg_advisory_xact_lock(hashtext($1))',['bv-chart-profile|'+JSON.stringify([c.store,c.deviceId])]);
 const [n]=await q('SELECT count(*)::int AS n, count(*) FILTER (WHERE name=$3)::int AS matching FROM bv_chart_profiles WHERE store=$1 AND device_id=$2',[c.store,c.deviceId,p.name]);
 if(n.n>=P.maxProfiles&&!n.matching)fail(409,'이 검안 PC에는 설정을 최대 20개 저장할 수 있습니다. 기존 이름을 선택해 수정하세요.');
 const [profile]=await q(`INSERT INTO bv_chart_profiles(store,device_id,name,display,calibration,updated_by)
 VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6) ON CONFLICT(store,device_id,name) DO UPDATE
 SET display=EXCLUDED.display,calibration=EXCLUDED.calibration,updated_by=EXCLUDED.updated_by,updated_at=now()
 RETURNING name,display,calibration,updated_at`,[c.store,c.deviceId,p.name,JSON.stringify(p.display),JSON.stringify(p.calibration),c.account]);
 return {ok:true,...c,profile};
}
module.exports={ensure,list,save};
