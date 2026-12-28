const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const C=require('../public/assets/chart-core'),E=require('../public/assets/exam-core'),Q=require('../public/assets/exam-evidence'),P=require('../public/assets/refraction-plan'),V=require('../public/assets/refraction-core'),g=require('./fixtures/guided-exam');
const cal={widthMm:50,heightMm:55,distanceCm:600,dpr:1,luminance:null};
function run(over={}){return {format:C.format,strategy:C.strategy,id:randomUUID(),step:'unaided-R',type:'E',calibration:cal,trials:[{n:1,level:0,direction:'up',response:'up',elapsedMs:100}],ended:'completed',...over}}
function proto(over={}){return {...g.protocol(),format:E.format3,policy:Q.policy,review:[],chartRuns:[run()],...over}}
test('nominal chart geometry at 6 m, independent X/Y calibration and rendering floor',()=>{
 const t=C.target(cal,0);assert.ok(Math.abs(t.heightMm-8.72665)<.001);assert.equal(t.nominalDecimal,1);assert.ok(t.widthCss>t.heightCss);assert.equal(t.renderable,true);
 assert.equal(C.target({...cal,distanceCm:40},0).renderable,false);assert.throws(()=>C.target({...cal,widthMm:0},0));assert.throws(()=>C.target(cal,1.5));
});
test('chart directions, sequence, resolution, summary and validation',()=>{
 const r=run();assert.deepEqual(C.normalize(r),r);assert.equal(C.dirs('E').length,4);assert.equal(C.dirs('C').length,8);
 for(const v of [{...r,step:'sphere-R'},{...r,trials:[{...r.trials[0],n:2}]},{...r,trials:[{...r.trials[0],direction:'down-right'}]},{...r,calibration:{...cal,distanceCm:10}},{...r,ended:'diagnosed'}])assert.throws(()=>C.normalize(v));
 assert.deepEqual(C.summary([...r.trials,{...r.trials[0],response:'unsure'},{...r.trials[0],response:'left'}]).levels,[{level:0,n:3,correct:1,incorrect:1,unsure:1}]);
});
test('experimental presentation suggestion only, not a visual acuity determination',()=>{
 const rows=Array.from({length:5},(_,i)=>({...run().trials[0],n:i+1}));
 assert.equal(C.suggestion(rows,0).kind,'offer-smaller');assert.equal(C.suggestion(rows.map(x=>({...x,response:'left'})),0).kind,'offer-larger');
 assert.equal(C.suggestion(rows.slice(0,4),0).kind,'collect');assert.equal(C.suggestion(Array(40).fill(rows[0]),0).kind,'stop');
});
test('v3 raw chart-only record is valid but never makes a clinical stage or final Rx ready',()=>{
 const p=proto({events:[]});const normalized=E.normalize(p);assert.deepEqual(normalized.chartRuns,p.chartRuns);assert.equal(E.report(normalized).resolved,0);assert.equal(E.report(normalized).ready,false);
 assert.equal(V.normalize(g.record(p)).final,null);assert.throws(()=>V.normalize({...g.record(p),final:{R:g.base,L:g.base},ADD:0}));
 assert.throws(()=>E.normalize({...p,chartRuns:[p.chartRuns[0],p.chartRuns[0]]}));assert.throws(()=>E.normalize({...p,chartRuns:[run({step:'habitual-R'})]}));
 assert.throws(()=>E.normalize({...p,format:E.format2}));assert.equal(E.normalize(g.protocol()).format,E.format);
});
test('refraction plan only checks prerequisites and repeats existing evidence',()=>{
 const p=proto({events:[]}),sphere=E.steps(p.config).find(s=>s.id==='sphere-R');
 let v=P.inspect(p,sphere,E.report(p));assert.equal(v.action,'check-prerequisite');assert.equal(v.todo.length,2);assert.equal(v.repeat,null);
 const a={S:-1,C:0,A:null},b={S:-1.25,C:0,A:null};
 p.events=[g.event(E.steps(p.config).find(s=>s.id==='unaided-R'),1),g.event(E.steps(p.config).find(s=>s.id==='objective-R'),2),g.event(sphere,3,{a,b,response:'first'}),g.event(sphere,4,{a,b,response:'second'})];
 v=P.inspect(p,sphere,E.report(p));assert.equal(v.action,'review-evidence');assert.deepEqual(v.repeat,{a,b});assert.ok(!Object.hasOwn(v,'prescription'));
 const near=g.protocol({near:true});near.events=[];const ns=E.steps(near.config).find(s=>s.id==='near-va-B');assert.equal(P.inspect(near,ns,E.report(near)).context,true);
});
