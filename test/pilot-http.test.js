const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const net=require('node:net');
const {once}=require('node:events');
test('local demo API: role, consent, workorder, delivery and customer separation',{timeout:15000},async t=>{
  const pwd=randomUUID(), probe=net.createServer();
  probe.listen(0,'127.0.0.1');await once(probe,'listening');
  const port=probe.address().port;
  await new Promise(r=>probe.close(r));
  const child=spawn(process.execPath,['server.js'],{cwd:path.resolve(__dirname,'..'),
    env:{...process.env,DATABASE_URL:'',PORT:String(port),BV_LISTEN_HOST:'127.0.0.1',DEMO_SEED:'on',AUTH_ON:'true',HQ_PASS:pwd,STORE_PASS:pwd}});
  t.after(()=>child.kill());
  await once(child.stdout,'data');
  const base='http://127.0.0.1:'+port;
  let cookie='';
  async function api(p,body,status=200){
    const r=await fetch(base+'/api/'+p,{method:body?'POST':'GET',headers:{cookie,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
    const data=await r.json();
    assert.equal(r.status,status,p+' '+(data.error||''));
    if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];
    return data;
  }
  assert.equal((await fetch(base+'/pd-lab.html',{redirect:'manual'})).status,302);
  assert.equal((await fetch(base+'/try-on.html',{redirect:'manual'})).status,302);
  assert.equal((await fetch(base+'/td-lab.html',{redirect:'manual'})).status,302);
  const ratings={side:'편안함',nose:'눌림',ear:'당김',feel:'보통'};
  const visit={source:'manual',customer_id:1,favorite:'MM',choices:[{key:'MM',...ratings}],after:{...ratings,nose:'편안함'}};
  await api('try-on',visit,401);
  await api('fit/result',{},401);
  await api('login',{username:'hongdae',pass:pwd});
  await api('try-on',visit,403);
  await api('try-on?customer_id=1',null,403);
  await api('fit/result',{customer_id:1},403);
  await api('login',{username:'seongsu',pass:pwd});
  for(const page of ['pd-lab.html','td-lab.html','try-on.html','assets/bv-measure.js','assets/pd-lab.js','fit.html','counter.html']){
    const r=await fetch(base+'/'+page,{redirect:'manual',headers:{cookie}});
    assert.equal(r.status,200);assert.ok((await r.text()).length>500);
  }
  await api('fit/result',{customer_id:1},400);
  await api('try-on',visit,400);
  await api('consent',{customer_id:1,required:true},201);
  for(const bad of [{favorite:'SL'},{source:'sample'},{code:'BF1'},{choices:[...visit.choices,...visit.choices]},{after:{...ratings,pd:70}},{after:{...ratings,ear:'없는 값'}}])await api('try-on',{...visit,...bad},400);
  await api('try-on',visit,201);
  const latest=await api('try-on?customer_id=1');
  assert.equal(latest.visits.length,1);
  assert.match(latest.visits[0].summary,/조정 후/);
  assert.ok((await api('customer/timeline?id=1')).events.some(e=>e.kind==='착용 비교'));
  assert.equal((await api('fit/prefill?customer_id=1')).tryOn.favorite,'MM');
  await api('consent',{customer_id:1,required:false},201);
  assert.equal((await api('try-on?customer_id=1')).visits.length,0);
  assert.equal((await api('fit/prefill?customer_id=1')).tryOn,null);
  assert.ok(!(await api('customer/timeline?id=1')).events.some(e=>e.kind==='착용 비교'));
  await api('consent',{customer_id:1,required:true},201);
  await api('measure/sessions/adhoc/result',{customer_id:1,method:'manual',manual_checked:true,pd:64.2,
    face_width:139.5,ear_depth:105,ear_left:80,ear_right:80,nose_height:12,wrap_angle:5},201);
  const {workorder}=await api('workorders',{customer_id:1,sku:'CL-M',centration:{pdR:31.2,pdL:33,hR:22,hL:19.5}},201);
  const pre=await api('fit/prefill?customer_id=1');
  assert.equal(pre.frame.workorder,workorder.id);
  const target={gap:145,bendAt:110,bendAngle:40,panto:7,vd:12};
  const fitting={customer_id:1,workorder_id:workorder.id,target,actual:{...target,pressure:'없음'},schedule:'external',delivered:true};
  const fit=await api('fit/result',fitting,201);
  await api('fit/result',fitting,400);
  const pending=(await api('aftercare')).items.filter(x=>x.fit_result_id===fit.id);
  assert.equal(pending.length,2);
  assert.deepEqual((await api('aftercare/mine?customer_id=1')).items,[]);
  await api('aftercare/respond',{id:pending[0].id,customer_id:1},403);
  await api('aftercare/record',{id:pending[0].id,status:'연락 안 됨'},400);
  await api('login',{username:'hongdae',pass:pwd});
  assert.ok(!(await api('aftercare')).items.some(x=>x.fit_result_id===fit.id));
  await api('aftercare/record',{id:pending[0].id,status:'연락 안 됨'},403);
  await api('login',{username:'hq',pass:pwd});
  assert.equal((await api('calibration')).fit.d30.done,0);
});
