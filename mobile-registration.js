'use strict';
// Atomic walk-in registration for the isolated PRO pilot; no parallel CRM or automatic prescription.
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const check=(ok,message,status=400)=>{if(!ok)fail(status,message)};
function consentPolicy(db){return {version:db.CONSENT_VERSION,requiredText:db.CONSENT_TEXT.required,marketingText:db.CONSENT_TEXT.marketing}}
function normalize(v,policy){
 check(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===5&&['name','phone','required','marketing','version'].every(k=>Object.hasOwn(v,k)),'등록 정보를 확인하세요.');
 check(v.version===policy.version,'동의 문구가 바뀌었습니다. 다시 불러와 확인하세요.',409);
 check(v.required===true&&typeof v.marketing==='boolean','고객의 필수 기록 동의를 확인하세요.');
 check(typeof v.name==='string'&&v.name.length<=100&&!/[\p{C}]/u.test(v.name),'고객 이름을 확인하세요.');
 const name=v.name.trim().replace(/\s+/g,' ');
 check(name.length>0&&name.length<=60,'고객 이름을 확인하세요.');
 check(typeof v.phone==='string'&&v.phone.length<=24&&/^[0-9 -]+$/.test(v.phone),'전화번호 숫자를 확인하세요.');
 const phone=v.phone.replace(/[^0-9]/g,'');
 check(/^0\d{8,10}$/.test(phone),'전화번호 9~11자리를 확인하세요.');
 return {name,phone,marketing:v.marketing};
}
async function register(q,staff,v,policy){
 check(staff?.role==='store'&&staff.permission==='optical'&&typeof staff.store==='string'&&staff.store&&staff.username,'검안 담당 매장 계정 전용입니다.',403);
 const {name,phone,marketing}=normalize(v,policy);
 // Same store/name/phone is an exact duplicate candidate; do not silently merge, revive consent, or create another row.
 await q('SELECT pg_advisory_xact_lock(hashtext($1))',['bv:walkin:'+JSON.stringify([staff.store,phone])]);
 const [duplicate]=await q("SELECT id FROM customers WHERE store=$1 AND regexp_replace(coalesce(phone,''),'[^0-9]','','g')=$2 AND lower(regexp_replace(btrim(name),'[[:space:]]+',' ','g'))=lower($3) LIMIT 1",[staff.store,phone,name]);
 check(!duplicate,'같은 이름과 연락처의 등록 이력이 있습니다. 고객 검색 또는 기존 동의 확인을 이용하세요.',409);
 const [c]=await q("INSERT INTO customers(name,phone,store,seg) VALUES($1,$2,$3,'신규') RETURNING id",[name,phone,staff.store]);
 const [consent]=await q("INSERT INTO consents(customer_id,required,marketing,version,source,created_by) VALUES($1,true,$2,$3,'PRO 매장 등록',$4) RETURNING id",[c.id,marketing,policy.version,staff.username]);
 return {ok:true,customerId:c.id,consentId:consent.id,store:staff.store};
}
module.exports={consentPolicy,normalize,register};
