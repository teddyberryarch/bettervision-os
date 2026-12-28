'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../public/assets/exam-core'),V=require('../public/assets/refraction-core');
const F=require('./fixtures/guided-exam');
const copy=structuredClone;
test('Workflow branches on operator-selected near need and existing spectacles, not guessed age',()=>{
 const a=E.steps(F.config),b=E.steps({...F.config,glasses:true,near:true});
 assert.equal(a.some(s=>s.id.startsWith('lensmeter-')),false);
 assert.equal(a.some(s=>s.id.startsWith('near-add-')),false);
 for(const id of ['lensmeter-R','habitual-L','near-add-R','near-va-B'])assert.ok(b.some(s=>s.id===id));
 assert.equal(new Set(b.map(s=>s.id)).size,b.length)
});
test('Uncertainty cannot count as confirmation; review branches to the unresolved trial',()=>{
 const p=F.protocol();const s=E.steps(p.config).find(s=>s.id==='sphere-R');
 const ix=p.events.findIndex(o=>o.step===s.id);p.events[ix]={...p.events[ix],response:'unsure',state:'continue'};
 assert.equal(E.report(E.normalize(p)).next,s.id);
 assert.equal(E.report(p).ready,false);assert.throws(()=>E.normalize({...p,events:p.events.map(o=>o.step===s.id?{...o,state:'confirmed'}:o)}));
 p.events.push(F.event(s,100));assert.equal(E.report(E.normalize(p)).ready,true);assert.equal(p.events.filter(o=>o.step===s.id).length,2)
});
test('Explicit optional exclusion is preserved; incomplete or deferred required tests block final',()=>{
 const p=F.protocol(),final={R:F.base,L:F.base};
 assert.equal(E.report(E.normalize(p)).ready,true);
 assert.deepEqual(V.normalize(F.record(p,final)).final,final);
 p.events=p.events.filter(o=>o.step!=='corrected-B');
 assert.equal(E.report(p).ready,false);assert.throws(()=>V.normalize(F.record(p,final)));
 assert.ok(V.normalize(F.record(p)).protocol);
 p.events.push(F.event(E.steps(p.config).find(s=>s.id==='corrected-B'),100,{state:'deferred',response:null,a:null,b:null,value:null,reason:'not-indicated',distanceCm:null}));
 assert.equal(E.report(p).ready,false)
});
test('Data encoding rejects bogus numbers, unknown fields, disallowed file source and unsorted events',()=>{
 const p=F.protocol();
 for(const modify of [
  q=>q.events[0].value=null,q=>q.events[0].distanceCm=null,q=>q.events[0].value='0.8',q=>q.events[0].method='csv',
  q=>q.events[0].patientName='unexpected',q=>q.events[1].elapsedMs=-1,q=>q.events[1].step='unsafe',
  q=>q.config.complaints=['other','other'],q=>q.events[0].a={S:0,C:0,A:null}]){const q=copy(p);modify(q);assert.throws(()=>E.normalize(q))}
});
test('Repeat objective measurements preserved, inconsistent raw observations visible, final never inferred',()=>{
 const p=F.protocol();const s=E.steps(p.config).find(s=>s.id==='objective-R');
 p.events.push(F.event(s,100,{a:{S:-2,C:0,A:null},method:'csv',state:'continue'}));
 const a=E.normalize(p);assert.ok(E.report(a).flags.some(f=>f.step===s.id&&f.reason.includes('서로 다릅니다')));
 assert.equal(E.pair(a,'objective'),null);assert.equal(V.normalize(F.record(a)).final,null);
 p.events.push(F.event(s,101,{a:{S:-2,C:0,A:null},method:'csv'}));
 const q=E.normalize(p);assert.equal(E.pair(q,'objective').R.S,-2);assert.equal(E.source(q),'manual');
 const record=F.record(q);record.objective.R={S:-1,C:0,A:null};assert.throws(()=>V.normalize(record));
});
test('Hold prevents final even if every planned step is confirmed; only exam-only snapshot accepted',()=>{
 const p=F.protocol({hold:true}),final={R:F.base,L:F.base};
 assert.equal(E.report(p).ready,false);
 assert.throws(()=>V.normalize(F.record(p,final)));assert.equal(V.normalize(F.record(p)).final,null)
});
test('No protocol schema regression for legacy result-only record; guided protocol cannot smuggle final with extra fields',()=>{
 const previous={depth:null,objective:null,source:null,subjective:null,final:{R:F.base,L:F.base},ADD:0};
 assert.deepEqual(V.normalize(previous),previous);
 assert.throws(()=>V.normalize({...F.record(F.protocol(),previous.final),protocol:null}));
 const p=F.protocol();p.events=p.events.slice(0,1);assert.throws(()=>V.normalize({...F.record(p),final:previous.final,ADD:0}));
});
