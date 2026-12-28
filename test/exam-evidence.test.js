'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../public/assets/exam-core'),Q=require('../public/assets/exam-evidence'),D=require('../public/assets/exam-device-core'),C=require('../public/assets/exam-cases'),V=require('../public/assets/refraction-core'),F=require('./fixtures/guided-exam');
const copy=structuredClone,base=()=>({...F.protocol(),format:E.format2,policy:Q.policy,review:[]});
const final={R:F.base,L:F.base};
function withVariation(){
 const p=base(),step=E.steps(p.config).find(s=>s.id==='sphere-R'),a=F.base,b={S:-2,C:0,A:null};
 p.events=p.events.map(e=>e.step===step.id?{...e,a,b,response:'first'}:e);
 p.events.push(F.event(step,100,{a:b,b:a,response:'first'}));return p
}
test('All 16 manually labelled synthetic QA cases match, not clinical accuracy',()=>{
 const a=C.score(C.enginePredictions());assert.equal(a.correct,16);assert.equal(a.fp,0);assert.equal(a.fn,0);
 const wrong=C.enginePredictions();wrong[1].issues=[];wrong[0].issues=['unfounded'];const score=C.score(wrong);assert.equal(score.fn,1);assert.equal(score.fp,1);assert.throws(()=>C.score(wrong.slice(1)));
});
test('Comparison notation is equivalent under transposition and 180° wrap; original preserved',()=>{
 const a={S:-2,C:1,A:90},b={S:-1,C:-1,A:180};
 assert.deepEqual(Q.canonical(a),b);assert.deepEqual(Q.delta(a,b),{S:0,C:0,A:0,equivalent:true});assert.equal(a.C,1);
 assert.equal(Q.delta({S:0,C:-1,A:179},{S:0,C:-1,A:1}).A,2);
 assert.equal(Q.delta({S:0,C:0,A:0},{S:0,C:-1,A:1}).A,null);
 assert.equal(Q.delta(null,b),null);
});
test('Reverse A/B order does not reverse the recorded preference; binocular groups preserve eye ordering',()=>{
 const good=E.report(C.cases[0].protocol).analysis;
 assert.equal(good.groups.length,1);const g=good.groups[0];
 assert.equal(g.counts.first===2||g.counts.second===2,true);
 assert.equal(good.open.length,0);
 assert.equal(E.report(C.cases[1].protocol).analysis.open.length,1);
 assert.equal(E.report(C.cases[10].protocol).analysis.open.length,0);
});
test('V2 final requires review of unresolved evidence, server recalculates not trusts client',()=>{
 const p=withVariation(),r=E.report(p);assert.equal(r.resolved,r.total);assert.equal(r.ready,false);assert.equal(r.next,'sphere-R');
 assert.throws(()=>V.normalize(F.record(p,final)));
 assert.ok(V.normalize(F.record(p)).protocol);
 const id=r.analysis.open[0].id;
 p.review=[{id,reason:'repeat-reviewed'}];assert.ok(E.report(E.normalize(p)).ready);
 assert.deepEqual(V.normalize(F.record(p,final)).final,final);
 const forged=copy(p);forged.review=[{id:'fake',reason:'repeat-reviewed'}];assert.throws(()=>E.normalize(forged));
 const duplicated=copy(p);duplicated.review.push({...p.review[0]});assert.throws(()=>E.normalize(duplicated));
 const stale=copy(p);stale.events.push({...stale.events.at(-1),elapsedMs:101});assert.throws(()=>E.normalize(stale));
 stale.review=[];assert.equal(E.report(stale).ready,false);
});
test('Old protocol remains readable and V2 cannot change unknown policy or inject free text',()=>{
 assert.equal(E.normalize(F.protocol()).format,E.format);assert.equal(E.normalize(base()).format,E.format2);
 const p=withVariation(),id=E.report(p).analysis.open[0].id;
 assert.throws(()=>E.normalize({...p,policy:'invented'}));
 assert.throws(()=>E.normalize({...p,review:[{id,reason:'custom text'}]}));
 assert.throws(()=>E.normalize({...p,review:[{id,reason:'repeat-reviewed',notes:'extra'}]}));
});
test('Multi-reading CSV parsed in source order, no averaging, no inferred values',()=>{
 const raw='EYE,READING,SPH,CYL,AXIS\r\nOD,2,-1.25,0,\r\nOS,1,-2,-0.5,180\r\nOD,1,-1,0,';
 const p=D.parse(raw,E.rx);assert.equal(p.adapter,D.adapter);
 assert.deepEqual(p.readings.map(x=>[x.eye,x.reading,x.rx.S]),[['R',2,-1.25],['L',1,-2],['R',1,-1]]);
 const two=D.parse('EYE\tSPH\tCYL\tAXIS\nR\t-1\t0\t\nL\t-1\t0\t',E.rx);assert.equal(two.readings.length,2);
 for(const wrong of [raw+',x',raw.replace('OD,2','OD,1'),raw.replace('OS,1','OD,3'),raw.replace('AXIS','PATIENT'),raw.replace('-1.25',''),raw.replace('180','181'),raw.replace('OD,2','OD,0')])assert.throws(()=>D.parse(wrong,E.rx));
});
test('CSV source receipt: validate raw capture, confirmation cannot forge or overwrite a raw row',()=>{
 const p=base(),s=E.steps(p.config).find(i=>i.id==='objective-R'),batch='12345678-1234-1234-1234-123456789abc',capture={adapter:D.adapter,batch,row:1,reading:1};
 const raw=F.event(s,100,{method:'csv',state:'continue',capture}),confirmed={...raw,elapsedMs:101,state:'confirmed'};
 p.events.push(raw,confirmed);
 const n=E.normalize(p);assert.deepEqual(n.events.at(-1).capture,capture);assert.equal(E.report(n).analysis.issues.length,0);
 const bad=copy(p);bad.events.at(-1).a={S:-9,C:0,A:null};assert.throws(()=>E.normalize(bad));
 const missing=copy(p);missing.events.splice(-2,1);assert.throws(()=>E.normalize(missing));
 const duplicate=copy(p);duplicate.events.push({...raw,elapsedMs:102});assert.throws(()=>E.normalize(duplicate));
 const legacy={...F.protocol(),events:[...F.protocol().events,raw]};assert.throws(()=>E.normalize(legacy));
});
