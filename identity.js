'use strict';
// Individual staff/customer principals. Staff and customer session namespaces never overlap.
const crypto=require('node:crypto'),{promisify}=require('node:util'),scrypt=promisify(crypto.scrypt);
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const check=(ok,msg='입력을 확인하세요.',status=400)=>{if(!ok)fail(status,msg)};
const keys=(v,a)=>check(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===a.length&&a.every(k=>Object.hasOwn(v,k)));
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const token=(prefix)=>prefix+crypto.randomBytes(32).toString('hex');
const username=v=>{check(typeof v==='string'&&/^[a-z][a-z0-9._-]{2,39}$/.test(v),'계정 ID는 3~40자 영문 소문자·숫자·.-_입니다.');return v};
const password=v=>{check(typeof v==='string'&&v.length>=12&&v.length<=128,'비밀번호는 12~128자로 설정하세요.');return v};
async function passHash(p){const salt=crypto.randomBytes(16).toString('hex');return salt+'$'+(await scrypt(password(p),salt,32)).toString('hex')}
async function verify(p,h){
 if(typeof p!=='string'||p.length>128||typeof h!=='string')return false;
 const [salt,d]=h.split('$');if(!/^[0-9a-f]{32}$/.test(salt)||!/^[0-9a-f]{64}$/.test(d))return false;
 return crypto.timingSafeEqual(Buffer.from(d,'hex'),await scrypt(p,salt,32))
}
let init;
async function ensure(pool){
 if(!init)init=pool.query(`CREATE TABLE IF NOT EXISTS bv_principals(
 id SERIAL PRIMARY KEY,username TEXT NOT NULL UNIQUE,kind TEXT NOT NULL CHECK(kind IN ('staff','customer')),
 role TEXT NOT NULL CHECK(role IN ('hq','store','customer')),permission TEXT NOT NULL,store TEXT,customer_id INT REFERENCES customers(id),
 pass_hash TEXT,enabled BOOLEAN NOT NULL DEFAULT true,invite_hash TEXT,invite_until TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 CHECK((kind='staff' AND customer_id IS NULL AND role IN ('hq','store')) OR (kind='customer' AND customer_id IS NOT NULL AND role='customer')));
 CREATE UNIQUE INDEX IF NOT EXISTS bv_one_customer_login ON bv_principals(customer_id) WHERE kind='customer';
 CREATE TABLE IF NOT EXISTS bv_sessions(token_hash TEXT PRIMARY KEY,principal_id INT NOT NULL REFERENCES bv_principals(id),expires_at TIMESTAMPTZ NOT NULL,created_at TIMESTAMPTZ DEFAULT now());
 CREATE INDEX IF NOT EXISTS bv_session_principal ON bv_sessions(principal_id);
 CREATE TABLE IF NOT EXISTS bv_identity_audit(id BIGSERIAL PRIMARY KEY,actor TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL,store TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS bv_customer_feedback(id SERIAL PRIMARY KEY,request_id UUID NOT NULL UNIQUE,customer_id INT NOT NULL REFERENCES customers(id),store TEXT NOT NULL,pair_id INT NOT NULL,issue TEXT NOT NULL,created_at TIMESTAMPTZ DEFAULT now(),seen_by TEXT,seen_at TIMESTAMPTZ);
 CREATE INDEX IF NOT EXISTS bv_feedback_store ON bv_customer_feedback(store,id DESC);
 CREATE TABLE IF NOT EXISTS bv_customer_favorites(customer_id INT NOT NULL REFERENCES customers(id),sku TEXT NOT NULL,created_at TIMESTAMPTZ DEFAULT now(),PRIMARY KEY(customer_id,sku));`).catch(e=>{init=null;throw e});
 await init
}
async function transaction(pool,fn){const c=await pool.connect();try{await c.query('BEGIN');const r=await fn(async(s,p)=>(await c.query(s,p)).rows);await c.query('COMMIT');return r}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
const audit=(q,actor,action,target,store)=>q('INSERT INTO bv_identity_audit(actor,action,target,store) VALUES($1,$2,$3,$4)',[actor,action,String(target),store||null]);
const principal=u=>({username:u.username,role:u.role,store:u.store||null,permission:u.permission,kind:u.kind,principalId:u.id});
const qfn=pool=>async(s,v)=>(await pool.query(s,v)).rows;
async function bootstrap(pool,env){
 await ensure(pool);
 await transaction(pool,async q=>{
  await q("SELECT pg_advisory_xact_lock(hashtext('bv_identity_admin'))");
  const [u]=await q("SELECT id FROM bv_principals WHERE kind='staff' AND role='hq' AND enabled AND pass_hash IS NOT NULL LIMIT 1");
  if(u)return;
  const id=username(env.PILOT_ADMIN_USER),p=await passHash(env.PILOT_ADMIN_PASS);
  await q("INSERT INTO bv_principals(username,kind,role,permission,pass_hash) VALUES($1,'staff','hq','admin',$2)",[id,p]);
  await audit(q,id,'bootstrap',id,null)
 })
}
// Process-local throttling. A shared rate limiter is still needed for multiple replicas.
const attempts=new Map();
function throttle(key,limit=8){
 const now=Date.now();if(attempts.size>=10000)for(const [k,v] of attempts){if(v.until<=now)attempts.delete(k)}
 if(attempts.size>=10000&&!attempts.has(key))fail(429,'잠시 후 다시 시도하세요.');
 let r=attempts.get(key);if(!r||r.until<=now)r={n:0,until:now+5*60000};
 r.n++;attempts.set(key,r);check(r.n<=limit,'잠시 후 다시 시도하세요.',429)
}
async function signIn(pool,name,pass,kind){
 await ensure(pool);const id=typeof name==='string'?name:'';throttle(kind+':'+id.slice(0,40));
 const q=qfn(pool);
 const [u]=await q('SELECT * FROM bv_principals WHERE username=$1 AND kind=$2',[id,kind]);
 // Match work for unknown users without an account oracle.
 const valid=await verify(pass,u?.pass_hash||'00000000000000000000000000000000$'+'0'.repeat(64));
 if(!u||!u.enabled||!valid)return {ok:false,error:'아이디 또는 비밀번호가 틀렸습니다.'};
 return transaction(pool,async q=>{
  const [current]=await q('SELECT * FROM bv_principals WHERE id=$1 FOR UPDATE',[u.id]);
  check(current.enabled&&current.pass_hash===u.pass_hash,'다시 로그인하세요.',401);
  if(kind==='customer')await customerConsent(q,current.customer_id);
  const t=token(kind==='staff'?'id_':'cu_');
  await q('DELETE FROM bv_sessions WHERE principal_id=$1 AND expires_at<=now()',[u.id]);
  await q("INSERT INTO bv_sessions(token_hash,principal_id,expires_at) VALUES($1,$2,now()+interval '8 hours')",[hash(t),u.id]);
  await audit(q,u.username,'login',u.username,u.store);
  return {ok:true,token:t,...principal(current)}
 })
}
async function staffExists(pool,name){await ensure(pool);return (await pool.query("SELECT 1 FROM bv_principals WHERE kind='staff' AND username=$1",[name])).rowCount>0}
async function byToken(pool,t,kind){
 if(typeof t!=='string'||!new RegExp('^'+(kind==='staff'?'id_':'cu_')+'[a-f0-9]{64}$').test(t))return null;
 await ensure(pool);
 const [u]=await qfn(pool)('SELECT p.* FROM bv_sessions s JOIN bv_principals p ON p.id=s.principal_id WHERE s.token_hash=$1 AND s.expires_at>now() AND p.enabled AND p.kind=$2',[hash(t),kind]);
 return u?{...principal(u),...(kind==='customer'?{customerId:u.customer_id}:{})}:null
}
async function logout(pool,t,kind){
 const p=await byToken(pool,t,kind);if(!p)return;
 await transaction(pool,async q=>{await q('DELETE FROM bv_sessions WHERE token_hash=$1',[hash(t)]);await audit(q,p.username,'logout',p.username,p.store)})
}
async function issueStaff(pool,staff,v,stores){
 keys(v,['username','role','permission','store']);const n=username(v.username);
 check(['hq','store'].includes(v.role));
 check(v.role==='hq'?v.permission==='admin'&&v.store===null:stores.includes(v.store)&&['optical','operations'].includes(v.permission),'역할과 매장을 확인하세요.');
 const code=token('en_');
 return transaction(pool,async q=>{
  // Disallow names already reserved by the legacy compatibility accounts.
  const [legacy]=await q('SELECT 1 FROM users WHERE username=$1',[n]);check(!legacy,'기존 공용 계정과 다른 ID를 사용하세요.',409);
  await q("INSERT INTO bv_principals(username,kind,role,permission,store,invite_hash,invite_until) VALUES($1,'staff',$2,$3,$4,$5,now()+interval '24 hours')",[n,v.role,v.permission,v.store,hash(code)]);
  await audit(q,staff.username,'invite_staff',n,v.store);return {ok:true,username:n,code,expiresMinutes:1440}
 })
}
async function staffAction(pool,staff,v){
 keys(v,['username','action']);username(v.username);check(['disable','reissue'].includes(v.action));check(v.username!==staff.username,'본인 계정을 비활성화할 수 없습니다.',409);
 return transaction(pool,async q=>{
  await q("SELECT pg_advisory_xact_lock(hashtext('bv_identity_admin'))");
  const [u]=await q("SELECT * FROM bv_principals WHERE kind='staff' AND username=$1 FOR UPDATE",[v.username]);check(u,'계정 없음',404);
  if(u.role==='hq'&&u.enabled&&u.pass_hash){const [count]=await q("SELECT count(*)::int AS n FROM bv_principals WHERE kind='staff' AND role='hq' AND enabled AND pass_hash IS NOT NULL");check(count.n>1,'마지막 본사 관리자 계정은 변경할 수 없습니다.',409)}
  await q('DELETE FROM bv_sessions WHERE principal_id=$1',[u.id]);
  if(v.action==='disable'){await q('UPDATE bv_principals SET enabled=false,invite_hash=NULL,invite_until=NULL WHERE id=$1',[u.id]);await audit(q,staff.username,'disable_staff',v.username,u.store);return {ok:true}}
  const code=token('en_');await q("UPDATE bv_principals SET enabled=true,pass_hash=NULL,invite_hash=$1,invite_until=now()+interval '24 hours' WHERE id=$2",[hash(code),u.id]);await audit(q,staff.username,'reissue_staff',v.username,u.store);return {ok:true,username:v.username,code,expiresMinutes:1440}
 })
}
async function customerConsent(q,id,store){
 const [c]=await q('SELECT id,name,phone,store FROM customers WHERE id=$1 FOR UPDATE',[id]);check(c&&(!store||c.store===store),'해당 고객의 권한을 확인하세요.',403);
 const [consent]=await q('SELECT id,required FROM consents WHERE customer_id=$1 ORDER BY id DESC LIMIT 1',[id]);check(consent?.required,'고객 동의를 다시 확인하세요.',409);return {...c,consentId:consent.id}
}
async function inviteCustomer(pool,staff,v){
 keys(v,['customerId']);check(Number.isInteger(v.customerId)&&v.customerId>0);
 return transaction(pool,async q=>{
  const c=await customerConsent(q,v.customerId,staff.store);const [old]=await q("SELECT * FROM bv_principals WHERE kind='customer' AND customer_id=$1 FOR UPDATE",[c.id]);
  const code=token('en_'),n=old?.username||'customer-'+crypto.randomBytes(9).toString('hex');
  if(old){await q('DELETE FROM bv_sessions WHERE principal_id=$1',[old.id]);await q("UPDATE bv_principals SET enabled=true,pass_hash=NULL,invite_hash=$1,invite_until=now()+interval '15 minutes',store=$2 WHERE id=$3",[hash(code),c.store,old.id])}
  else await q("INSERT INTO bv_principals(username,kind,role,permission,store,customer_id,invite_hash,invite_until) VALUES($1,'customer','customer','self',$2,$3,$4,now()+interval '15 minutes')",[n,c.store,c.id,hash(code)]);
  await audit(q,staff.username,'invite_customer',c.id,c.store);return {ok:true,username:n,code,expiresMinutes:15}
 })
}
async function activate(pool,v){
 keys(v,['username','code','password']);const n=username(v.username);throttle('activate:'+n,6);password(v.password);
 check(typeof v.code==='string'&&/^en_[a-f0-9]{64}$/.test(v.code),'활성화 코드가 잘못되었습니다.');
 const p=await passHash(v.password);
 return transaction(pool,async q=>{
  const [u]=await q('SELECT * FROM bv_principals WHERE username=$1 AND enabled AND invite_hash=$2 AND invite_until>now() FOR UPDATE',[n,hash(v.code)]);
  check(u,'유효한 초대가 아닙니다.',401);
  if(u.kind==='customer')await customerConsent(q,u.customer_id);
  await q('UPDATE bv_principals SET pass_hash=$1,invite_hash=NULL,invite_until=NULL WHERE id=$2',[p,u.id]);await audit(q,n,'activate',n,u.store);return {ok:true,kind:u.kind}
 })
}
async function customerRead(pool,p){
 return transaction(pool,async q=>{
  const c=await customerConsent(q,p.customerId);
  // Only explicit fields; no staff notes, visit record, POS or other customer identity.
   const pairs=await q(`SELECT b.id,b.created_at,w.frame,w.lens,w.sku,b.record->>'front' AS front,b.record->>'temple' AS temple FROM bv_eyewear b JOIN workorders w ON w.id=b.order_id AND w.customer_id=b.customer_id AND w.store=b.store WHERE b.customer_id=$1 AND b.store=$2 AND b.pair_id IS NULL ORDER BY b.id DESC LIMIT 50`,[c.id,c.store]);
  const feedback=await q('SELECT id,pair_id,issue,created_at,seen_at FROM bv_customer_feedback WHERE customer_id=$1 ORDER BY id DESC LIMIT 50',[c.id]);
  const previsit=await require('./previsit').latest(q,c,c.consentId);
  const selfEvidence=await require('./self-evidence').latest(q,c,c.consentId);
  const reservations=require('./mobile-reservations'),bookings=await reservations.listCustomer(q,c),orders=await reservations.listOrders(q,c);
  const care=await require('./mobile-care').customerView(q,c),shop=await require('./mobile-shop').view(q,c,require('./db'));
  await audit(q,p.username,'view_self',c.id,c.store);return {ok:true,accountScope:hash(JSON.stringify(['bv-ui-account-v1',p.principalId,c.id,c.store])),customer:{name:c.name,store:c.store},pairs,feedback,previsit,selfEvidence,bookings,orders,...care,...shop}
 })
}
const issues=['편함','흘러내림','코 눌림','귀 눌림','관자놀이 압박','먼 곳 불편','가까운 곳 불편','기타 불편'];
async function feedback(pool,p,v){
 keys(v,['pair','issue','requestId']);check(Number.isInteger(v.pair)&&v.pair>0&&issues.includes(v.issue)&&typeof v.requestId==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v.requestId));
 return transaction(pool,async q=>{
  const c=await customerConsent(q,p.customerId);
  const [pair]=await q('SELECT id,store FROM bv_eyewear WHERE id=$1 AND customer_id=$2 AND pair_id IS NULL',[v.pair,c.id]);check(pair,'본인의 인도 안경만 선택하세요.',403);
  const [old]=await q('SELECT id,customer_id,pair_id,issue FROM bv_customer_feedback WHERE request_id=$1',[v.requestId]);
  if(old){check(old.customer_id===c.id&&old.pair_id===v.pair&&old.issue===v.issue,'이미 사용한 요청입니다.',409);return {ok:true,id:old.id}}
  // New customer feedback is an inbox item, not a verified fitting outcome.
  const [r]=await q('INSERT INTO bv_customer_feedback(request_id,customer_id,store,pair_id,issue) VALUES($1,$2,$3,$4,$5) RETURNING id',[v.requestId,c.id,c.store,pair.id,v.issue]);await audit(q,p.username,'feedback',r.id,c.store);return {ok:true,id:r.id}
 })
}
async function inbox(pool,staff){
 return {ok:true,items:await qfn(pool)(`SELECT f.id,f.pair_id,f.issue,f.created_at,f.seen_at,c.id AS customer_id,c.name FROM bv_customer_feedback f JOIN customers c ON c.id=f.customer_id AND c.store=f.store JOIN LATERAL(SELECT required FROM consents WHERE customer_id=c.id ORDER BY id DESC LIMIT 1) v ON v.required WHERE f.store=$1 ORDER BY f.id DESC LIMIT 100`,[staff.store])}
}
async function acknowledge(pool,staff,v){
 keys(v,['id']);check(Number.isInteger(v.id)&&v.id>0);
 return transaction(pool,async q=>{
  const [r]=await q('SELECT customer_id FROM bv_customer_feedback WHERE id=$1 AND store=$2',[v.id,staff.store]);check(r,'해당 매장 응답을 확인하세요.',403);await customerConsent(q,r.customer_id,staff.store);
  await q('UPDATE bv_customer_feedback SET seen_at=coalesce(seen_at,now()),seen_by=coalesce(seen_by,$1) WHERE id=$2',[staff.username,v.id]);await audit(q,staff.username,'feedback_seen',v.id,staff.store);return {ok:true}
 })
}
async function parse(req){
 check(req.headers['x-bv-identity']==='1'&&/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')&&(!req.headers['sec-fetch-site']||req.headers['sec-fetch-site']==='same-origin'),'같은 OS에서 다시 시도하세요.',403);
 let b='',size=0;req.setEncoding('utf8');for await(const s of req){size+=Buffer.byteLength(s);if(size<=8192)b+=s}check(size<=8192,'입력이 너무 큽니다.',413);try{return JSON.parse(b)}catch{fail(400,'입력을 확인하세요.')}
}
async function api(req,res,url,staff,pool,auth,stores,customerToken,secure){
 const cookie=(t,max)=>'bv_customer='+t+'; Path=/; Max-Age='+max+'; HttpOnly; SameSite=Strict'+(secure?'; Secure':'');
 const send=(status,v,headers={})=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',...headers});res.end(JSON.stringify(v))};
 try{
  check(auth&&pool,'인증·DB가 설정된 파일럿에서 사용할 수 있습니다.',503);await ensure(pool);const path=url.pathname.slice('/api/identity'.length);
  if(req.method==='POST'&&path==='/activate')return send(200,await activate(pool,await parse(req)));
  if(req.method==='POST'&&path==='/customer/login'){
   const v=await parse(req);keys(v,['username','password']);const r=await signIn(pool,v.username,v.password,'customer');if(!r.ok)return send(401,r);return send(200,{ok:true},{'Set-Cookie':cookie(r.token,28800)})
  }
  if(path.startsWith('/customer/')){
   const p=await byToken(pool,customerToken,'customer');check(p,'고객 로그인이 필요합니다.',401);
   if(req.method==='POST'&&path==='/customer/logout'){await parse(req);await logout(pool,customerToken,'customer');return send(200,{ok:true},{'Set-Cookie':cookie('',0)})}
   // Ensure table exists if first customer was enrolled before a delivery.
   await require('./optical-visits').initialize(pool);await require('./eyewear').ensure(pool);await require('./previsit').ensure(pool);await require('./self-evidence').ensure(pool);
   if(req.method==='GET'&&path==='/customer/me'){await require('./frame-master').ensure(pool);return send(200,await customerRead(pool,p));}
   if(req.method==='GET'&&path==='/customer/reservations/availability'){
    const params=url.searchParams;check(params.size===2&&params.getAll('date').length===1&&params.getAll('time').length===1,'날짜와 시간을 확인하세요.');
    return send(200,await transaction(pool,async q=>{const c=await customerConsent(q,p.customerId);return require('./mobile-reservations').availability(q,c,params.get('date'),params.get('time'))}));
   }
   if(req.method==='POST'&&path==='/customer/previsit'){
    const v=await parse(req);
    return send(201,await transaction(pool,async q=>{
     const c=await customerConsent(q,p.customerId),id=await require('./previsit').submit(q,c,c.consentId,v);
     await audit(q,p.username,'submit_previsit',id,c.store);return {ok:true,id}
    }))
   }
   if(req.method==='POST'&&path==='/customer/self-evidence'){
    const v=await parse(req);return send(201,await transaction(pool,async q=>{
     const c=await customerConsent(q,p.customerId),id=await require('./self-evidence').submit(q,c,c.consentId,v);
     await audit(q,p.username,'submit_self_evidence',id,c.store);return {ok:true,id}
    }))
   }
   if(req.method==='POST'&&['/customer/reservations','/customer/reservations/cancel'].includes(path)){
    const v=await parse(req),reservations=require('./mobile-reservations'),cancel=path.endsWith('/cancel');
    return send(cancel?200:201,await transaction(pool,async q=>{const c=await customerConsent(q,p.customerId),r=await (cancel?reservations.cancel:reservations.create)(q,c,v);await audit(q,p.username,cancel?'reservation_cancel':'reservation_create',r.booking.id,c.store);return r}));
   }
   if(req.method==='POST'&&path==='/customer/feedback')return send(201,await feedback(pool,p,await parse(req)));
   if(req.method==='POST'&&['/customer/pickups','/customer/pickups/cancel'].includes(path)){
    const v=await parse(req),shop=require('./mobile-shop'),cancel=path.endsWith('/cancel');
    return send(cancel?200:201,await transaction(pool,async q=>{const c=await customerConsent(q,p.customerId),r=await (cancel?shop.cancel(q,c,v):shop.create(q,c,v,require('./db').CATALOG));await audit(q,p.username,cancel?'pickup_cancel':'pickup_request',r.pickup.id,c.store);return r}));
   }
   if(req.method==='POST'&&path==='/customer/frame-match'){
    const v=await parse(req),c=await transaction(pool,q=>customerConsent(q,p.customerId));return send(200,await require('./mobile-shop').match(c,v,require('./db')));
   }
   if(req.method==='POST'&&['/customer/favorite','/customer/as','/customer/aftercare/respond'].includes(path)){
    const v=await parse(req),care=require('./mobile-care'),db=require('./db');
    return send(path==='/customer/as'?201:200,await transaction(pool,async q=>{
     const c=await customerConsent(q,p.customerId);
     const r=path==='/customer/favorite'?await care.favorite(q,c,v,db.CATALOG):path==='/customer/as'?await care.openCase(q,c,v):await care.respond(q,c,v,db.CARE_ISSUES);
     await audit(q,p.username,path.slice(10),r.id||r.sku,c.store);return r
    }));
   }
   fail(404,'지원하지 않는 경로입니다.')
  }
  check(staff&&['store','hq'].includes(staff.role),'직원 로그인이 필요합니다.',401);
  if(path.startsWith('/staff')){
   check(staff.role==='hq','본사 전용입니다.',403);
   if(req.method==='GET'&&path==='/staff'){
    const q=qfn(pool);return send(200,{ok:true,accounts:await q("SELECT username,role,permission,store,enabled,pass_hash IS NOT NULL AS activated,invite_until FROM bv_principals WHERE kind='staff' ORDER BY username"),audit:await q("SELECT actor,action,target,store,created_at FROM bv_identity_audit WHERE action IN ('bootstrap','invite_staff','disable_staff','reissue_staff','activate','login','logout') ORDER BY id DESC LIMIT 100")})
   }
   if(req.method==='POST'&&path==='/staff/invite')return send(201,await issueStaff(pool,staff,await parse(req),stores));
   if(req.method==='POST'&&path==='/staff/action')return send(200,await staffAction(pool,staff,await parse(req)))
  }
  check(staff.role==='store'&&staff.permission!=='operations','검안·피팅 업무 담당 매장 계정이 필요합니다.',403);
  if(req.method==='POST'&&path==='/invite-customer')return send(201,await inviteCustomer(pool,staff,await parse(req)));
  if(req.method==='GET'&&path==='/reservations')return send(200,{ok:true,bookings:await require('./mobile-reservations').listStaff(qfn(pool),staff.store,url.searchParams.get('date'))});
  if(req.method==='POST'&&path==='/reservations/check-in'){
   const v=await parse(req),reservations=require('./mobile-reservations');return send(200,await transaction(pool,async q=>{const cid=await reservations.ownedCustomer(q,staff.store,v),c=await customerConsent(q,cid,staff.store),r=await reservations.checkIn(q,c,v);await audit(q,staff.username,'reservation_check_in',r.booking.id,c.store);return r}));
  }
  if(req.method==='POST'&&path==='/reservations/complete'){
   const v=await parse(req),reservations=require('./mobile-reservations');return send(200,await transaction(pool,async q=>{const cid=await reservations.ownedCustomer(q,staff.store,v),c=await customerConsent(q,cid,staff.store),r=await reservations.completeVisit(q,c,v);await audit(q,staff.username,'reservation_visit_complete',r.booking.id,c.store);return r}));
  }
  if(req.method==='GET'&&path==='/feedback')return send(200,await inbox(pool,staff));
  if(req.method==='POST'&&path==='/feedback/seen')return send(200,await acknowledge(pool,staff,await parse(req)));
  if(req.method==='GET'&&path==='/care')return send(200,await require('./mobile-care').staffView(qfn(pool),staff.store));
  if(req.method==='GET'&&path==='/pickups')return send(200,{ok:true,pickups:await require('./mobile-shop').staffView(qfn(pool),staff.store)});
  if(req.method==='GET'&&path==='/pro/customers')return send(200,await require('./mobile-pro').customers(qfn(pool),staff.store));
  if(path==='/pro/face-reference'&&['GET','POST'].includes(req.method)){
   check(staff.permission==='optical','검안 담당 매장 계정 전용입니다.',403);
   const f=require('./mobile-face-reference'),write=req.method==='POST',v=write?await parse(req):null;
   if(write)keys(v,['customerId','requestId','record']);
   const id=write?v.customerId:Number(url.searchParams.get('customerId'));
   check(Number.isInteger(id)&&id>0&&id<=2147483647);
   await f.ensure(pool);
   return send(200,await transaction(pool,async q=>{
    const c=await customerConsent(q,id,staff.store);
    if(write){const r=await f.save(q,c,staff,v);if(!r.replay)await audit(q,staff.username,'face_photo_reference',r.reference.id,c.store);return r}
    return f.latest(q,c);
   }));
  }
  if(req.method==='POST'&&path==='/pro/frame-match'){
    check(staff.permission==='optical','검안 담당 매장 계정 전용입니다.',403);
    const v=await parse(req);keys(v,['customerId','face','temple','pd']);check(Number.isInteger(v.customerId)&&v.customerId>0&&v.customerId<=2147483647);
    const c=await transaction(pool,q=>customerConsent(q,v.customerId,staff.store));
    const r=await require('./mobile-shop').match(c,{face:v.face,temple:v.temple,pd:v.pd},require('./db'));return send(200,{...r,customerId:c.id});
   }
   if(path==='/pro/register'&&['GET','POST'].includes(req.method)){
    check(staff.permission==='optical','검안 담당 매장 계정 전용입니다.',403);
    const reg=require('./mobile-registration'),policy=reg.consentPolicy(require('./db'));
    if(req.method==='GET')return send(200,{ok:true,store:staff.store,...policy});
    const v=await parse(req);
    return send(201,await transaction(pool,async q=>{const r=await reg.register(q,staff,v,policy);await audit(q,staff.username,'pro_walkin_register',r.customerId,staff.store);return r}));
   }
   if(path==='/pro/chart-profiles'&&['GET','POST'].includes(req.method)){
   check(staff.permission==='optical','검안 담당 매장 계정 전용입니다.',403);
   const profiles=require('./chart-profiles');await profiles.ensure(pool);
   if(req.method==='GET')return send(200,await profiles.list(qfn(pool),staff,url.searchParams.get('deviceId')));
   const v=await parse(req);return send(200,await transaction(pool,q=>profiles.save(q,staff,v)));
  }
  if(path==='/pro/exam-handoffs'&&['GET','POST'].includes(req.method)){
   check(staff.permission==='optical','검안 담당 매장 계정 전용입니다.',403);
   const handoff=require('./mobile-exam-handoff');await handoff.ensure(pool);
   if(req.method==='GET')return send(200,await handoff.list(qfn(pool),staff.store));
   const v=await parse(req);check(v&&Number.isInteger(v.customerId)&&v.customerId>0&&v.customerId<=2147483647);
   return send(200,await transaction(pool,async q=>{const c=await customerConsent(q,v.customerId,staff.store),r=await handoff.mutate(q,c,staff.username,v);if(r.changed)await audit(q,staff.username,'exam_handoff_'+v.action,r.requestId,c.store);return r}));
  }
  if(req.method==='GET'&&path==='/pro/exam-today'){
   await require('./optical-visits').initialize(pool);
   return send(200,await require('./mobile-pro').examToday(qfn(pool),staff.store));
  }
  if(req.method==='POST'&&path==='/pro/workorder-progress'){
    check(staff.permission==='optical','검안 담당 매장 계정 전용입니다.',403);
    const v=await parse(req);keys(v,['customerId','orderId','from','to','confirmed']);check(Number.isInteger(v.customerId)&&v.customerId>0&&v.customerId<=2147483647);
    await require('./optical-visits').initialize(pool);await require('./eyewear').ensure(pool);
    return send(200,await transaction(pool,async q=>{const c=await customerConsent(q,v.customerId,staff.store),r=await require('./mobile-pro').workorderProgress(q,c,v);if(r.changed)await audit(q,staff.username,'workorder_fabrication_'+(r.status==='가공 중'?'start':'complete'),r.orderId,c.store);return r}));
   }
   if(req.method==='GET'&&path==='/pro/workorders'){
   await require('./optical-visits').initialize(pool);await require('./eyewear').ensure(pool);
   await require('./frame-master').ensure(pool);
   return send(200,await require('./mobile-pro').workorders(qfn(pool),staff.store));
  }
  if(req.method==='GET'&&path==='/pro/entry'){
    const v=url.searchParams,kind=v.get('kind'),cid=Number(v.get('customerId')),id=Number(v.get('id'));
    check(Number.isInteger(cid)&&cid>0&&cid<=2147483647&&Number.isInteger(id)&&id>0&&id<=2147483647&&['booking','pickup','quote','exam'].includes(kind));
    if(kind==='exam')await require('./optical-visits').initialize(pool);
    return send(200,await transaction(pool,async q=>{const c=await customerConsent(q,cid,staff.store);return require('./mobile-pro').entry(q,c,kind,id)}));
   }
   if(req.method==='GET'&&path==='/pro/overview')return send(200,await require('./mobile-pro').overview(qfn(pool),staff.store,url.searchParams.get('date'),require('./db')));
  if(req.method==='POST'&&path==='/pickups/progress'){
   const v=await parse(req),shop=require('./mobile-shop');
   return send(200,await transaction(pool,async q=>{const cid=await shop.owned(q,staff.store,v),c=await customerConsent(q,cid,staff.store),r=await shop.progress(q,c,v);await audit(q,staff.username,'pickup_consultation_progress',r.pickup.id,c.store);return r}));
  }
  if(req.method==='GET'&&path==='/crm'){
   const r=await require('./mobile-care').crmView(qfn(pool),staff.store),visible=new Set(r.customers.map(x=>x.id));
   const due=await require('./db').recallList(staff.store);
   return send(200,{...r,recall:due.items.filter(x=>visible.has(x.id)).map(x=>({id:x.id,name:x.name,due:x.due,reasons:x.reasons,marketing:x.marketing}))});
  }
  if(req.method==='POST'&&['/care/as/progress','/care/aftercare/judge','/crm/segment','/crm/contact'].includes(path)){
   const v=await parse(req),care=require('./mobile-care');
   return send(200,await transaction(pool,async q=>{
    const cid=path.startsWith('/care/')?await care.owned(q,staff.store,v,path==='/care/as/progress'?'as_cases':'aftercare'):v.customerId;
    check(Number.isInteger(cid)&&cid>0);
    const c=await customerConsent(q,cid,staff.store);
    let r;
    if(path==='/care/aftercare/judge'){keys(v,['id','judge']);r=await require('./db').judgeAftercare(v.id,v.judge,q);check(r.ok,r.error,409);r.id=v.id;}
    else r=path==='/care/as/progress'?await care.progress(q,c,v,require('./db').AS_CAUSES):path==='/crm/segment'?await care.updateSegment(q,c,v):await care.contact(q,c,v,staff);
    await audit(q,staff.username,path.slice(1),r.id,c.store);return r
   }));
  }
  fail(404,'지원하지 않는 경로입니다.')
 }catch(e){send(e.status||(e.code==='23505'?409:503),{ok:false,error:e.status?e.message:e.code==='23505'?'이미 등록된 계정 또는 요청입니다.':'처리 결과를 확인하세요.'})}
}
module.exports={api,ensure,bootstrap,signIn,byToken,logout,staffExists,throttle};

