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
