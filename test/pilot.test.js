const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
delete process.env.DATABASE_URL;
process.env.DEMO_SEED='on';
const db=require('../db');
const lab=require('../public/assets/pd-lab');
const file=name=>fs.readFileSync(path.join(__dirname,'../public',name),'utf8');
const sample={id:1,method:'app',cm:35,gaze:'화면',far:64,near:62,width:141,state:'성공',ref:64};
test('do not pool repeatability across distances, gaze, people, or methods',()=>{
  const list=[63,64,65].map(far=>({...sample,far}));
  assert.equal(lab.stats(list).sd,1);
  for(const diff of [{method:'rgb',near:null},{gaze:'카메라'},{cm:30},{id:2}]){
    assert.equal(lab.stats([...list,{...sample,...diff}]).sd,null);
  }
  assert.equal(lab.stats(list.map(r=>({...r,cm:null}))).sd,null);
  assert.equal(lab.stats(list.map(r=>({...r,gaze:'미확인'}))).sd,null);
});
test('paired errors, missing reference, failure and CSV roundtrip',()=>{
  const fail={...sample,far:null,near:null,width:null,state:'인식 실패'};
  const list=[sample,{...sample,far:65,near:63},fail,{...sample,id:2,ref:null}];
  const s=lab.stats(list);
  assert.deepEqual([s.n,s.fail,s.pairs,s.mae,s.max,s.bias],[3,1,2,.5,1,.5]);
  assert.equal(lab.stats([fail]).mae,null);
  const csv=lab.encode(list);
  assert.deepEqual(lab.decode(csv),list);
  for(const x of ['=1+1','-2','0','42mm','<input>'])assert.throws(()=>lab.decode(csv.replace('64,62',x+',62')));
  assert.throws(()=>lab.decode(csv.replace('성공,64','성공,69')));
  assert.equal(lab.stats(lab.decode(lab.encode(Array.from({length:90},(_,i)=>({...sample,id:1+Math.floor(i/3)}))))).n,90);
});
test('legacy CSV has no assumed gaze or camera distance',()=>{
  const items=lab.decode('단계인원,번호,동공계_원거리_mm,EyeMeasure_1,EyeMeasure_2,EyeMeasure_3,BV_RGB_1,BV_RGB_2,BV_RGB_3\r\n1,1,64,64.1,64.2,63.9,,장비 오류,');
  assert.equal(items[3].method,'rgb');assert.equal(lab.stats(items).sd,null);assert.equal(lab.stats(items).fail,1);
});
function camera(){
  const ctx={window:{}};
  const src=file('assets/bv-measure.js').replace('window.BVMeasure = {','window.BVMeasure = { inspect,summarize,');
  vm.runInNewContext(src,ctx);
  return ctx.window.BVMeasure;
}
function face(){
  const L=[];
  for(const [id,x,y] of [[1,500,500],[10,500,160],[152,500,840],[234,200,500],[454,800,500],[468,364,450],[473,636,450],[469,339,450],[471,389,450],[474,611,450],[476,661,450],[159,364,440],[145,364,460],[386,636,440],[374,636,460]])L[id]={x:x/1000,y:y/1000};
  return L;
}
test('camera gates roll, blinks, missing eyes, mismatched irises and unstable estimates',()=>{
  const cam=camera(), shot=L=>cam.inspect(L,1000,1000);
  const good=shot(face());assert.ok(Math.abs(good.iris-50)<.001);
  for(const change of [L=>L[473].y+=.05,L=>L[145].y=L[159].y,L=>delete L[474],L=>L[476].x+=.019,L=>L[1].x+=.1,L=>L[234].x=.01]){
    const x=face();change(x);assert.ok(shot(x).reason);
  }
  const frames=Array(16).fill(good);
  assert.ok(cam.summarize(frames.slice(0,10)).reason);
  assert.ok(cam.summarize(frames.map((r,i)=>({...r,pd:i%2?60:65}))).reason);
  const out=cam.summarize(frames,'web');
  assert.equal(out.provisional,true);assert.equal(out.method,'iris_scale');assert.equal(out.qc.frames,16);
});
test('late camera permission after cancellation stops the stream, no stale result',async()=>{
  const vid={style:{}};
  let allow,stops=0,errors=0;
  const ctx={window:{},document:{getElementById:()=>vid},navigator:{mediaDevices:{getUserMedia:()=>new Promise(ok=>allow=ok)}},setTimeout,clearTimeout};
  vm.runInNewContext(file('assets/bv-measure.js').replace('var landmarker = null','var landmarker = {}'),ctx);
  const cam=ctx.window.BVMeasure;
  cam.measure({},()=>assert.fail(),()=>errors++);
  await new Promise(r=>setImmediate(r));cam.cancel();allow({getTracks:()=>[{stop:()=>stops++}]});
  await new Promise(r=>setImmediate(r));assert.equal(stops,1);assert.equal(errors,1);assert.equal(vid.srcObject,null);
});
test('new script entry points and store screens parse',()=>{
  for(const page of ['counter','fit','store','hq','measure','customer']){
    for(const m of file(page+'.html').matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
  }
  new vm.Script(file('assets/bv-nav.js'));
  const page=file('pd-lab.html'),keys=new Set([...page.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]));
  for(const m of file('assets/pd-lab.js').matchAll(/\$\('([^']+)'\)/g))assert.ok(keys.has(m[1]),m[1]);
});
const shop={username:'test',role:'store',store:'성수점'};
const target={gap:145,bendAt:111,bendAngle:41,panto:6,vd:12};
const fit={customer_id:1,actual:{...target,pressure:'없음'},target};
const order={customer_id:1,sku:'CL-M',centration:{pdR:31.2,pdL:33,hR:22,hL:19.5}};
const yes={answers:['y','y','y','y','y']};
test('handoff links only its own D7 and D30, guards consent and prevents double scheduling',async t=>{
  await db.init();
  const clock=Date.now;
  t.after(()=>{Date.now=clock;});
  assert.equal((await db.addFitResult(fit,shop)).ok,false);
  await db.addConsent({customer_id:1,required:true},shop);
  await db.saveMeasurement('adhoc',{customer_id:1,method:'manual',manual_checked:true,provisional:false,
    pd:64.2,face_width:139.5,ear_depth:105,ear_left:80,ear_right:80,nose_height:12,wrap_angle:5},shop);
  const w=await db.createWorkorder(order);assert.ok(w.ok,w.error);
  const first={...fit,workorder_id:w.workorder.id,delivered:true,schedule:'external'};
  for(const patch of [{schedule:''},{workorder_id:999999},{actual:{gap:145}},{actual:{...target,pressure:''}},{actual:{...fit.actual,vd:Infinity}}]){
    assert.equal((await db.addFitResult({...first,...patch},shop)).ok,false);
  }
  assert.equal((await db.addFitResult(first,{...shop,store:'홍대점'})).ok,false);
  const now=Date.parse('2026-12-31T15:01:00Z');
  Date.now=()=>now;
  const [a,b]=await Promise.all([db.addFitResult(first,shop),db.addFitResult(first,shop)]);
  assert.equal(+a.ok+ +b.ok,1);
  const result=a.ok?a:b;
  assert.deepEqual(result.dates,['2027-01-08','2027-01-31']);
  const linked=(await db.listAftercare(shop.store)).filter(x=>x.fit_result_id===result.id);
  assert.equal(linked.length,2);
  const d7=linked.find(x=>x.check_day===7),d30=linked.find(x=>x.check_day===30);
  assert.equal(d7.order_id,first.workorder_id);
  assert.equal((await db.recordAftercare(d7.id,yes)).ok,false);
  const nextOrder=(await db.createWorkorder(order)).workorder;
  await db.recordSale(shop.store,'2027-01-01','카드',[{cat:'테',sku:'CL-M',qty:1,name:'fixture',amount:100000}],1,0,80);
  const existing=(await db.fitPrefill(1)).saleChecks.find(x=>x.date==='2027-01-01');assert.ok(existing);
  const second={...first,workorder_id:nextOrder.id,schedule:existing.id,actual:{...fit.actual,pressure:'있음'},reason:'안경사 판단'};
  const res2=await db.addFitResult(second,shop);assert.ok(res2.ok,res2.error);
  assert.equal((await db.getAftercare(existing.id)).fit_result_id,res2.id);
  assert.equal((await db.fitSummary()).d7.due,0);
  Date.now=()=>now+7*86400000;
  assert.equal((await db.recordAftercare(d7.id,{})).ok,false);
  assert.equal((await db.recordAftercare(d7.id,{...yes,source:'손님 앱'})).ok,false);
  assert.ok((await db.recordAftercare(d7.id,yes)).ok);
  assert.equal((await db.recordAftercare(d7.id,yes)).ok,false);
  const no={answers:['y','y','y','y','n'],judge:'다시 맞춤'};
  const actions=await Promise.all([db.recordAftercare(existing.id,no),db.recordAftercare(existing.id,no)]);
  assert.equal(actions.filter(x=>x.as_id).length,1);
  assert.match((await db.getAftercare(existing.id)).issues,/귀 뒤 압박/);
  let summary=await db.fitSummary();
  assert.deepEqual([summary.d7.done,summary.d30.due,summary.okRateIn,summary.okRateOff],[2,0,100,0]);
  Date.now=()=>now+30*86400000;
  assert.ok((await db.recordAftercare(d30.id,{status:'연락 안 됨'})).ok);
  summary=await db.fitSummary();
  assert.deepEqual([summary.d30.due,summary.d30.unreached,summary.d30.done,summary.okRateIn],[2,1,0,100]);
  assert.equal((await db.calibration()).overrides.fitBelow.rate,0);
  assert.ok((await db.customerTimeline(1)).events.some(x=>x.kind==='30일 확인'));
  await db.addConsent({customer_id:1,required:false},shop);
  assert.equal((await db.fitSummary()).d7.done,0);
  assert.equal((await db.listAftercare(shop.store)).filter(x=>x.fit_result_id).length,0);
});
test('lab client renders, records and separates participants and methods',()=>{
  const page=file('pd-lab.html'), ui={};
  function element(){
    return {value:'',options:[],children:[],append(...nodes){this.children.push(...nodes);},
      add(o){this.options.push(o);if(!this.value)this.value=o.value;},
      insertRow(){const r=element();this.append(r);return r;},
      insertCell(){const td=element();this.append(td);return td;},
      replaceChildren(){this.children=[];},reportValidity(){return true;}};
  }
  for(const m of page.matchAll(/ id="([^"]+)"/g))ui[m[1]]=element();
  ui.record.reset=()=>{ui.state.value='성공';for(const k of ['far','near','width'])ui[k].value='';};
  ui.method.value='app';ui.gaze.value='화면';
  const ctx={document:{getElementById:k=>ui[k],createElement:element},window:{addEventListener(){}},
    confirm:()=>true,Option:function(name,value){this.value=String(value);this.textContent=name;}};
  vm.runInNewContext(file('assets/pd-lab.js'),ctx);
  ui.cm.value='40';
  for(const x of [61,62,63]){ui.far.value=String(x);ui.record.onsubmit({preventDefault(){}});}
  assert.equal(ui.log.children.length,3);
  assert.equal(ui.conditions.children[0].children[4].textContent,'1.00');
  ui.ref.value='62';ui.setRef.onclick();
  assert.equal(ui.conditions.children[0].children[5].textContent,'0.67');
  ui.method.value='rgb';ui.method.onchange();
  assert.equal(ui.log.children.length,0);assert.equal(ui.camera.hidden,false);
  ui.next.onclick();assert.equal(ui.ref.value,'');
  assert.equal(ui.totals.children[0].children[3].textContent,3);
});
