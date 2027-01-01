'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const B=require('../public/assets/basic-exam-core'),V=require('../public/assets/refraction-core'),I=require('../public/assets/instrument-core'),E=require('../public/assets/exam-core');
const {fixture,record,rx}=require('./fixtures/basic-exam');
test('existing wizard captures separate measured values and accepts only explicitly checked complete final',()=>{
 const v=B.normalize(fixture());assert.equal(B.status(v).ready,true);assert.equal(v.subjective.vd,null);assert.deepEqual(V.normalize(record(v)).basic,v);
 assert.equal(V.normalize(record(v,null)).final,null);
 assert.throws(()=>V.normalize(record(v,{...rx,R:{S:-2,C:-.5,A:90}})));
 for(const key of ['R','L','B','distanceCm']){const x=fixture();x.corrected[key]=null;assert.equal(B.status(B.normalize(x)).ready,false);assert.throws(()=>V.normalize(record(x)))}
});
test('optional and near review, omitted CYL, and risk are never converted to a normal final',()=>{
 for(const mutate of [x=>x.checks.jcc='',x=>x.checks.sphere='deferred',x=>x.binocular.status='deferred',x=>x.hold=true,x=>x.intake.risk=['r_dip'],x=>x.intake.use='near',x=>x.subjective.pair.L.C=null]){
  const x=fixture();mutate(x);const y=B.normalize(x);assert.equal(B.status(y).ready,false);assert.doesNotThrow(()=>V.normalize(record(y,null)));assert.throws(()=>V.normalize(record(y)));
 }
 const x=fixture();x.intake.use='near';x.near.review='not-indicated';assert.equal(B.status(B.normalize(x)).ready,true);
 x.intake.near=true;x.near={ADD:1.5,acuity:{B:.8,distanceCm:40},review:'performed'};assert.throws(()=>V.normalize(record(B.normalize(x))));assert.equal(V.normalize({...record(B.normalize(x)),ADD:1.5}).ADD,1.5);
});
test('selected device original remains preserved, edited result loses matching provenance',()=>{
 const x=fixture();const plan=I.parse('EYE,SPH,CYL,AXIS\nOD,-1,-0.5,90\nOS,-2,0,','autoref','file',E.rx);
 x.imports=[{kind:plan.kind,source:plan.source,readings:plan.readings,selected:{R:1,L:2}}];
 let v=B.normalize(x);assert.equal(B.source(v),'csv');assert.deepEqual(B.provenance(v).R,{source:'file',row:1,reading:1});assert.equal(V.normalize(record(v)).basic.imports[0].readings.length,2);
 x.objective.pair.R.S=-1.25;v=B.normalize(x);assert.equal(B.source(v),'manual');assert.equal(B.provenance(v).R,null);assert.equal(v.imports[0].readings[0].rx.S,-1);
 x.imports[0].selected.R=2;assert.throws(()=>B.normalize(x));
});
test('empty, invalid axis and mismatched summaries cannot create a record',()=>{
 const x=fixture();x.objective.pair.R.A=90.5;assert.throws(()=>B.normalize(x));
 const y=fixture();y.objective.pair.R={S:-1,C:-.5,A:null};const v=B.normalize(y);assert.equal(B.status(v).ready,false);assert.throws(()=>V.normalize({...record(v,null),objective:rx}));
 const z=fixture();z.intake.glasses=true;assert.equal(B.status(B.normalize(z)).ready,false);
});
test('database JSONB key reordering preserves canonical retry payload',()=>{
 const v=B.normalize(fixture()),rev=x=>Array.isArray(x)?x.map(rev):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).reverse().map(([k,v])=>[k,rev(v)])):x;
 const a=V.normalize(record(v));assert.equal(JSON.stringify(V.normalize(rev(a))),JSON.stringify(a));
});
test('comparison normalizes plus-cylinder notation and does not invent missing axis',()=>{
 const a={R:{S:-1,C:-1,A:10},L:{S:-1,C:0,A:null}},b={R:{S:-2,C:1,A:100},L:{S:-.75,C:0,A:null}};
 assert.deepEqual(B.compare(a,b),{R:{sphere:0,cylinder:0,sphericalEquivalent:0,axis:0},L:{sphere:.25,cylinder:0,sphericalEquivalent:.25,axis:null}});
});
const C=require('../public/assets/chart-core'),{randomUUID}=require('node:crypto');
function chartRun(over={}){return {format:C.format,strategy:C.strategy,id:randomUUID(),step:'unaided-R',type:'E',calibration:{widthMm:52,heightMm:52,distanceCm:400,dpr:1,luminance:null},trials:[{n:1,level:5,direction:'right',response:'unsure',elapsedMs:100}],ended:'operator-stop',...over}}
test('v2 raw digital chart responses persist without determining acuity or final Rx; v1 is backward compatible',()=>{
 const old=fixture();old.format=B.format1;delete old.chartRuns;delete old.intakeRef;delete old.intakeRiskReviewed;delete old.detail;delete old.selfRefs;
 const v1=B.normalize(old);assert.equal(v1.format,'BV-BASIC-1');assert.equal(V.normalize(record(v1)).basic.format,B.format1);assert.ok(!Object.hasOwn(v1,'chartRuns'));
 const f=fixture(),run=chartRun();f.chartRuns=[run];f.unaided.R=null;
 const v=B.normalize(f);assert.deepEqual(v.chartRuns,[run]);assert.equal(v.unaided.R,null);assert.equal(B.status(v).ready,false);
 assert.equal(V.normalize(record(v,null)).final,null);assert.throws(()=>V.normalize(record(v)));
 // Chart-only observation is stored explicitly, not converted into a clinical value.
 for(const k of ['unaided','habitual','corrected'])for(const field of Object.keys(f[k]))f[k][field]=null;
 for(const k of ['objective','subjective'])f[k].pair={R:null,L:null};
 const raw=B.normalize(f),stored=V.normalize(record(raw,null));assert.equal(stored.objective,null);assert.equal(stored.final,null);assert.equal(stored.basic.chartRuns.length,1);
});
test('chart scope, duplicate id, capture format and maximum are enforced independently of UI',()=>{
 const a=fixture(),r=chartRun();
 for(const runs of [[{...r,step:'habitual-R'}],[{...r,step:'near-va-B'}],[r,r],[{...r,trials:[{...r.trials[0],n:2}]}],Array.from({length:C.maxRuns+1},()=>chartRun())]){
  assert.throws(()=>B.normalize({...a,chartRuns:runs}));
 }
 const remote=chartRun({format:C.format2,step:'corrected-B',display:{mode:'separate-window',width:900,height:650,screenWidth:1280,screenHeight:800}});
 assert.deepEqual(B.normalize({...a,chartRuns:[remote]}).chartRuns,[remote]);
 assert.deepEqual(B.chartSteps({glasses:false,near:false},'va'),['unaided-R','unaided-L']);
 assert.ok(B.chartSteps({glasses:true,near:true}).includes('near-va-B'));
});

test('v3 intake reference and reviewed unknown risk are structured; earlier formats remain readable',()=>{
 const v=B.normalize({...fixture(),intakeRef:27,intakeRiskReviewed:true});assert.equal(v.intakeRef,27);assert.equal(V.normalize(record(v)).basic.intakeRiskReviewed,true);
 assert.throws(()=>B.normalize({...fixture(),intakeRef:0}));assert.throws(()=>B.normalize({...fixture(),intakeRiskReviewed:true}));
 const prior=fixture();prior.format=B.format2;delete prior.intakeRef;delete prior.intakeRiskReviewed;delete prior.detail;delete prior.selfRefs;assert.equal(B.normalize(prior).format,'BV-BASIC-2');
 const v3=fixture();v3.format=B.format3;delete v3.detail;delete v3.selfRefs;assert.equal(B.normalize(v3).format,'BV-BASIC-3');
});

test('binocular shortcut must be explicit and never hide measured or deferred evidence',()=>{
 const B=require('../public/assets/basic-exam-core');
 assert.equal(B.canSkipBinocular({balance:'',phoria:null,far:'',near:''}),true);
 for(const options of [{reviewRequired:true},{balance:'performed'},{phoria:'deferred'},{far:0},{near:'0'},{detail:{trials:[{kind:'balance'}]}},{detail:{functional:[{}]}}]){
  assert.equal(B.canSkipBinocular({balance:'',phoria:null,far:'',near:'',...options}),false);
 }
});

