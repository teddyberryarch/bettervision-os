const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
// Never connect these fixtures to a persistent database.
delete process.env.DATABASE_URL;
process.env.DEMO_SEED='on';
const db = require('../db');
const file = name => fs.readFileSync(path.join(__dirname,'../public',name),'utf8');
const user={username:'fixture'};
const manual={customer_id:1,method:'manual',manual_checked:true,provisional:false,
  pd:64.2,face_width:139.5,ear_depth:105,ear_left:80,ear_right:80,nose_height:12,wrap_angle:5};
const save=b=>db.saveMeasurement('adhoc',b,user);
const order={customer_id:1,sku:'CL-M',centration:{pdR:31.2,pdL:33,hR:22,hL:19.5}};
test.before(async()=>{await db.init()});
test('consent and valid measurements required before updating the cache',async()=>{
  await db.addConsent({customer_id:1,required:false},user);
  assert.equal((await save(manual)).ok,false);
  await db.addConsent({customer_id:1,required:true},user);
  for(const pd of [null,0,NaN,81,'64mm']) assert.equal((await save({...manual,pd})).ok,false);
  assert.equal((await save({...manual,manual_checked:false})).cache_updated,false);
  assert.equal((await save(manual)).cache_updated,true);
  assert.equal((await db.getCustomer(1)).pd,'64.2mm');
});
test('unverified readings never replace a checked record, even with a high quality score',async()=>{
  await db.addConsent({customer_id:1,required:true},user);
  await save(manual);
  for (const method of ['iris_scale','truedepth','rig_stereo','unknown']){
    const r=await save({...manual,pd:60,method,confidence:1});
    assert.equal(r.provisional,true);
    assert.equal(r.cache_updated,false);
  }
  assert.equal((await db.saveMeasurement('adhoc',{...manual,pd:60},null)).provisional,true);
  assert.equal((await db.getCustomer(1)).pd,'64.2mm');
  const f=(await db.fitPrefill(1)).values;
  assert.equal(f.pd,64.2);
  assert.equal(f.pdR,undefined);
  assert.equal(f.pdL,undefined);
});
test('preview has no invented PD or heights; missing and impossible inputs rejected',async()=>{
  const preview=(await db.judgeFrames(1)).items.find(x=>x.sku===order.sku);
  assert.ok(preview.R.idx);
  assert.equal(preview.R.pd,undefined);
  assert.equal(preview.L.ocH,undefined);
  for(const value of [null,{}, {hR:22,pdL:32,pdR:32}, {...order.centration,hL:99}, {...order.centration,pdR:-1}, {...order.centration,hR:'22'}])
    assert.equal((await db.createWorkorder({...order,centration:value})).ok,false);
});
test('asymmetric measurements survive order creation, fitting and printed SVG',async()=>{
  const res=await db.createWorkorder(order);
  assert.ok(res.ok,res.error);
  const {R,L,spec}=res.workorder.calc;
  assert.deepEqual([R.pd,L.pd,R.ocH,L.ocH],[31.2,33,22,19.5]);
  const f=(await db.fitPrefill(1)).values;
  assert.deepEqual([f.pdR,f.pdL],[31.2,33]);
  const html=file('workorder.html');
  const svg=vm.runInNewContext(html.slice(html.indexOf('function ocSvg('),html.indexOf('function listLoad('))+';ocSvg(spec,R,L)',{spec,R,L});
  const marks=[...svg.matchAll(/<circle cx="([0-9.]+)" cy="([0-9.]+)"/g)];
  assert.equal(marks.length,2);
  assert.equal(+marks[1][2]-marks[0][2],2.5);
  assert.equal(+marks[1][1]-marks[0][1],64.2);
});
test('session isolation and legacy record handling',()=>{
  const map=new Map([['bv_active_record','{"oh":22,"pdR":31}']]);
  const ctx={window:{},sessionStorage:{getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)}};
  vm.runInNewContext(file('assets/bv-record.js'),ctx);
  const rec=ctx.window.BVRecord;
  assert.equal(rec.load(),null);
  rec.save({customerId:1,pd:64.2,photo:'test'});
  rec.save({customerId:'1',rx:{}});
  assert.equal(rec.load().pd,64.2);
  rec.save({customerId:2});
  assert.equal(rec.load().photo,undefined);
  assert.equal(rec.load().rx,undefined);
});
test('camera: median, sample deviation and separate quality score',()=>{
  const js=file('assets/bv-measure.js');
  const ctx={};
  vm.runInNewContext(js.slice(js.indexOf('  function med('),js.indexOf('  function emptyResult(')),ctx);
  assert.equal(ctx.med([5,1,3,2]),2.5);
  assert.ok(Math.abs(ctx.stdev([2,2,5])-Math.sqrt(3))<1e-8);
  assert.doesNotMatch(file('customer.html'),/BVMeasure\.submit\(DEMO_CUSTOMER_ID/);
});
test('camera estimates and failed captures cannot replace the operator’s blank form',async()=>{
  const html=file('measure.html');
  const ui={};
  for(const match of html.matchAll(/ id="([^"]+)"/g)){
    ui[match[1]]={value:'',style:{},validity:{valid:false},removeAttribute(){},reportValidity(){return this.validity.valid}};
  }
  const ctx={window:null,document:{getElementById:k=>ui[k]},BVRecord:{load:()=>null},BVSizeEngine:{},fetch(){throw Error('unexpected network')}};
  ctx.window=ctx;
  vm.runInNewContext(html.slice(html.indexOf('var E=window'),html.indexOf('upd(); loadCusts();')),ctx);
  ctx.pickCust();
  ctx.BVMeasure={measure:(_,cb)=>cb({pd:67.3,face_width:139,confidence:0.85})};
  ctx.camMeasure();
  assert.match(ui.camStat.textContent,/67.3/);
  assert.equal(ui.PD.value,'');
  assert.equal(ui.FW.value,'');
  ui.PD.value='61.4';
  ctx.BVMeasure.measure=(_,cb,err)=>err('failed');
  ctx.camMeasure();
  assert.equal(ui.PD.value,'61.4');
  ctx.pickCust();
  assert.equal(ui.PD.value,'');
  assert.equal(ui.measured.checked,false);
  await ctx.proceed();
});
test('reject impossible lens blank without saving an order',async()=>{
  await db.addConsent({customer_id:1,required:true},user);
  await save({...manual,face_width:151.4});
  const rejected=await db.createWorkorder({...order,sku:'CL-L'});
  assert.equal(rejected.ok,false);
  assert.match(rejected.error,/블랭크/);
});
test('inline JS parses on every changed screen',()=>{
  for(const screen of ['customer','exam','fit','measure','store','trust','workorder']){
    for(const m of file(screen+'.html').matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(m[1]);
  }
});
