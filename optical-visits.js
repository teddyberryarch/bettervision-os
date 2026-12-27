'use strict';
const pairs=require('./eyewear'),pairCore=require('./public/assets/eyewear-core');
const core=require('./public/assets/refraction-core');
const send=(res,status,obj)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'});res.end(JSON.stringify(obj))};
const fail=(status,message)=>{throw Object.assign(new Error(message),{visitStatus:status})};
async function parse(req,link) {
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')||req.headers['x-bv-visit']!=='1'||req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')fail(403,'같은 OS 창에서 다시 시도하세요.');
  let buf='',size=0;req.setEncoding('utf8');
  for await(const chunk of req){size+=Buffer.byteLength(chunk);if(size<=8192)buf+=chunk}
  if(size>8192)fail(413,'입력이 너무 큽니다.');
  try{return (link?pairCore:core).request(JSON.parse(buf))}catch{fail(400,link?'연결할 안경과 확인 항목을 점검하세요.':'측정값과 좌우 도수, 확인 항목을 점검하세요.')}
}
const schema=`CREATE TABLE IF NOT EXISTS bv_optical_visits(
  id SERIAL PRIMARY KEY, request_id UUID NOT NULL UNIQUE, customer_id INT NOT NULL REFERENCES customers(id),
  store TEXT NOT NULL, staff TEXT NOT NULL, consent_id INT NOT NULL REFERENCES consents(id),
  record JSONB NOT NULL, exam_id INT REFERENCES vision_exams(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
let init;
async function initialize(pool){
  if(!init)init=pool.query(schema).then(()=>pool.query('CREATE INDEX IF NOT EXISTS bv_optical_history ON bv_optical_visits(customer_id,store,id DESC)')).catch(e=>{init=null;throw e});
  await init;
}
async function access(pool,staff,id,write=null,link=false){
  await initialize(pool);
  if(link)await pairs.ensure(pool);
  const tx=await pool.connect();
  try{
    await tx.query('BEGIN');
    const q=async(sql,values)=>(await tx.query(sql,values)).rows;
    const [customer]=await q('SELECT id,name,store FROM customers WHERE id=$1 AND store=$2 FOR UPDATE',[id,staff.store]);
    if(!customer)fail(403,'현재 지점의 손님만 확인할 수 있습니다.');
    const [consent]=await q('SELECT id,required FROM consents WHERE customer_id=$1 ORDER BY id DESC LIMIT 1',[id]);
    if(!consent?.required||write&&write.consentId!==consent.id)fail(409,'고객 이력에서 동의를 확인하고 새로 시작하세요.');
    if(link){
      const data=await pairs.handle(q,staff,id,write);
      await tx.query('COMMIT');
      return {ok:true,customer,consentId:consent.id,...data}
    }
    let receipt=null;
    if(write){
      const {requestId,record}=write;
      const [old]=await q('SELECT id,exam_id,record,staff,consent_id FROM bv_optical_visits WHERE request_id=$1 AND customer_id=$2 AND store=$3',[requestId,id,staff.store]);
      if(old){
        if(old.staff!==staff.username||old.consent_id!==consent.id||JSON.stringify(core.normalize(old.record))!==JSON.stringify(record))fail(409,'이전 요청과 내용이 다릅니다. 저장 이력을 확인하세요.');
        receipt={id:old.id,exam_id:old.exam_id};
      }else{
        let exam=null;
        if(record.final){
          const rx={...record.final,ADD:record.ADD};
          const [ex]=await q("INSERT INTO vision_exams(customer_id,member,grp,date,rx) VALUES($1,'본인',$2,to_char(now() AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD'),$3) RETURNING id",[id,rx.ADD>0?'노안·누진':'일반',JSON.stringify(rx)]);
          exam=ex.id;
          await q('UPDATE customers SET rx=$1 WHERE id=$2',['OD '+rx.R.S.toFixed(2)+' / OS '+rx.L.S.toFixed(2),id]);
        }
        [receipt]=await q('INSERT INTO bv_optical_visits (request_id,customer_id,store,staff,consent_id,record,exam_id) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id,exam_id',[requestId,id,staff.store,staff.username,consent.id,JSON.stringify(record),exam]);
      }
    }
    const visits=await q('SELECT id,created_at,record,exam_id FROM bv_optical_visits WHERE customer_id=$1 AND store=$2 ORDER BY id DESC LIMIT 20',[id,staff.store]);
    await tx.query('COMMIT');
    return {ok:true,customer,consentId:consent.id,receipt,visits}
  }catch(e){await tx.query('ROLLBACK');throw e}finally{tx.release()}
}
async function api(req,res,url,staff,pool,authOn){
  try{
    if(['/api/optical-visits/outcomes','/api/optical-visits/quality'].includes(url.pathname)&&req.method==='GET'){
      if(!authOn)return send(res,200,{ok:true,demo:true,items:[]});
      if(!staff)fail(401,'본사 로그인이 필요합니다.');
      if(staff.role!=='hq'||!staff.username)fail(403,'본사 계정만 볼 수 있습니다.');
      if(!pool)fail(503,'DB 연결을 확인하세요.');
      await initialize(pool);await pairs.ensure(pool);
      const report=require('./wear-report');
      return send(res,200,{ok:true,items:await (url.pathname.endsWith('/quality')?report.quality(pool):report(pool))});
    }
    if(!authOn)fail(503,'데모 모드입니다. 직원 로그인이 적용된 매장에서만 기록을 저장할 수 있습니다.');
    if(!staff)fail(401,'매장 로그인이 필요합니다.');
    if(staff.role!=='store'||!staff.store||!staff.username)fail(403,'소속 매장 계정으로 로그인하세요.');
    if(!pool)fail(503,'DB 연결을 확인하세요. 임시 메모리에 저장하지 않습니다.');
    if(url.pathname==='/api/optical-visits'&&req.method==='GET'){
      const {rows}=await pool.query("SELECT id,name,right(regexp_replace(coalesce(phone,''),'[^0-9]','','g'),4) AS tail FROM customers WHERE store=$1 ORDER BY name,id",[staff.store]);
      return send(res,200,{ok:true,store:staff.store,customers:rows});
    }
    if(url.pathname==='/api/optical-visits/due'&&req.method==='GET'){
      await initialize(pool);
      return send(res,200,{ok:true,items:await pairs.due(pool,staff)});
    }
    const m=url.pathname.match(/^\/api\/optical-visits\/([1-9]\d{0,9})(\/eyewear)?$/);
    if(!m||+m[1]>2147483647||!['GET','POST'].includes(req.method))fail(400,'손님을 선택하세요.');
    const data=req.method==='POST'?await parse(req,!!m[2]):null;
    const result=await access(pool,staff,+m[1],data,!!m[2]);
    send(res,data?201:200,result)
  }catch(e){send(res,e.visitStatus||503,{ok:false,error:e.visitStatus?e.message:'DB 처리 결과를 확인할 수 없습니다. 재시도 전 기록을 확인하세요.'})}
}
module.exports={api,access,initialize};
