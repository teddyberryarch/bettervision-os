const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const J=require('../public/assets/exam-decision'),E=require('../public/assets/exam-core'),Q=require('../public/assets/exam-evidence'),C=require('../public/assets/chart-core'),V=require('../public/assets/refraction-core'),g=require('./fixtures/guided-exam');
const a={S:-1,C:0,A:null},b={S:-1.25,C:0,A:null};
const cfg=g.config;
function step(id){return E.steps(cfg).find(s=>s.id===id)}
const ev=(id,i,over={})=>g.event(step(id),i,{state:'continue',response:'first',a,b,reason:null,...over});
const ctx=(ref,over={})=>({ref,method:'mpmva',instrument:'phoropter',target:'line',distanceCm:400,acuityA:null,acuityB:null,...over});
function p(events=[],contexts=[],functional=[]){return {format:E.format4,config:cfg,events,resumeFrom:null,chartRuns:[],policy:Q.policy,review:[],decision:{policy:J.policy,contexts,functional}}}
function func(over={}){return {id:randomUUID(),kind:'npc',eye:'B',method:'target',status:'observed',distanceCm:40,correction:'trial',values:{breakCm:8,recoveryCm:null},response:null,reason:null,...over}}
test('sphere comparison differentiates observed preference from prescription and requires repeat presentation',()=>{
 let v=p([ev('sphere-R',1)],[ctx(1,{acuityA:0.8,acuityB:0.8})]);let x=J.inspect(v,step('sphere-R'));assert.equal(x.action,'repeat-comparison');assert.deepEqual(x.repeat.a,b);assert.deepEqual(x.repeat.b,a);assert.equal(x.acuityComparison.higherPlus,'A');assert.equal(x.acuityComparison.equal,true);
 v.events.push(ev('sphere-R',2,{a:b,b:a,response:'second'}));v.decision.contexts.push(ctx(2));x=J.inspect(v,step('sphere-R'));assert.equal(x.action,'review-preference');assert.equal(x.preference,'second');assert.equal(x.counts.second,2);assert.equal(x.repeat,null);assert.ok(!Object.hasOwn(x,'prescription'));
});
test('inconsistent response, different conditions, incomplete context and same response',()=>{
 let v=p([ev('sphere-R',1),ev('sphere-R',2,{a:b,b:a,response:'first'})],[ctx(1),ctx(2)]);
 assert.equal(J.inspect(v,step('sphere-R')).action,'repeat-review');v.decision.contexts[0].distanceCm=300;assert.equal(J.inspect(v,step('sphere-R')).action,'repeat-comparison');
 v.decision.contexts.pop();assert.equal(J.inspect(v,step('sphere-R')).action,'record-context');
 v.events=[ev('sphere-R',1,{response:'same'}),ev('sphere-R',2,{a:b,b:a,response:'same'})];v.decision.contexts=[ctx(1),ctx(2)];assert.equal(J.inspect(v,step('sphere-R')).action,'review-endpoint');
});
test('JCC axis wrap and power, color and eye-ordered binocular context',()=>{
 const x={S:-1,C:-1,A:175},y={S:-1,C:-1,A:5};
 assert.equal(J.isolation('jcc-axis',x,y),'axis-only');let v=p([ev('jcc-axis-R',1,{a:x,b:y})],[ctx(1,{method:'jcc'})]);assert.equal(J.inspect(v,step('jcc-axis-R')).optics.axisDifference,10);
 assert.equal(J.isolation('jcc-power',x,{S:-0.875,C:-1.25,A:175}),'cylinder-change');assert.equal(J.isolation('sphere',x,y),'mixed');
 v=p([ev('duochrome-R',1,{a:x,b:null,response:'red'}),ev('duochrome-R',2,{a:x,b:null,response:'red'})],[ctx(1,{method:'duochrome'}),ctx(2,{method:'duochrome'})]);assert.equal(J.inspect(v,step('duochrome-R')).preference,'red');
 v=p([ev('balance-B',1)],[ctx(1,{method:'prism'})]);assert.deepEqual(J.inspect(v,step('balance-B')).repeat.a,a);assert.deepEqual(J.inspect(v,step('balance-B')).repeat.b,b);
});
test('v4 validated context, immutable shape, references and legacy compatibility',()=>{
 const v=p([ev('sphere-R',1)],[ctx(1)],[func()]);assert.deepEqual(E.normalize(v).decision,v.decision);
 for(const invalid of [ctx(2),ctx(1,{method:'duochrome'}),ctx(1,{distanceCm:0})])assert.throws(()=>E.normalize({...v,decision:{...v.decision,contexts:[invalid]}}));
 assert.throws(()=>E.normalize({...v,decision:{...v.decision,contexts:[ctx(1),ctx(1)]}}));assert.equal(E.normalize(g.protocol()).format,E.format);
 assert.throws(()=>E.normalize({...v,format:E.format3}));
});
test('functional endpoints are preserved without inferred diagnosis or acuity, no final from functional-only',()=>{
 const f=func();assert.deepEqual(J.functionalRecord(f),f);assert.equal(J.functionalRecord(f).values.recoveryCm,null);
 const v=p([],[],[f]);assert.equal(E.report(E.normalize(v)).ready,false);assert.equal(V.normalize(g.record(v)).final,null);
 assert.throws(()=>V.normalize({...g.record(v),final:{R:a,L:a},ADD:0}));
 assert.throws(()=>J.functionalRecord({...f,values:{breakCm:null,recoveryCm:null}}));
 assert.throws(()=>J.functionalRecord(func({kind:'pra',method:'lens',values:{diopters:2}})));
 const sup=func({kind:'suppression',method:'worth',values:{},response:'three'});assert.deepEqual(J.functionalRecord(sup),sup);
 const deferred=func({status:'deferred',distanceCm:null,correction:null,values:null,response:null,reason:'equipment'});assert.deepEqual(J.functionalRecord(deferred),deferred);
 assert.throws(()=>E.normalize(p([],[],[f,f])));
});
test('separate patient display provenance and fit validation, no clinical result',()=>{
 const r={format:C.format2,strategy:C.strategy,id:randomUUID(),step:'unaided-R',type:'E',calibration:{widthMm:52,heightMm:52,distanceCm:400,dpr:1,luminance:null},trials:[{n:1,level:5,direction:'right',response:'right',elapsedMs:100}],ended:'completed',display:{mode:'separate-window',width:900,height:650,screenWidth:1280,screenHeight:800}};
 assert.deepEqual(C.normalize(r),r);assert.throws(()=>C.normalize({...r,display:{...r.display,width:10}}));assert.throws(()=>C.normalize({...r,format:C.format}));assert.throws(()=>C.normalize({...r,trials:[{...r.trials[0],level:13}],display:{...r.display,width:100}}));
 const v=p();v.chartRuns=[r];assert.equal(E.report(E.normalize(v)).ready,false);
});

test('near and phoria numerical readings remain contextual observations, not calculated add or diagnosis',()=>{
 const c={...cfg,near:true},st=E.steps(c).find(s=>s.id==='near-add-R'),v={config:c,events:[g.event(st,1,{value:1,distanceCm:40}),g.event(st,2,{value:1.25,distanceCm:33})],decision:J.empty()};
 let d=J.inspect(v,st);assert.equal(d.action,'check-condition');assert.equal(d.observation.latest,1.25);assert.equal(d.observation.prior,1);assert.ok(!Object.hasOwn(d,'prescription'));
 v.events[1].distanceCm=40;assert.equal(J.inspect(v,st).action,'repeat-review');
});
