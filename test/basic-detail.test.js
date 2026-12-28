'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const D=require('../public/assets/basic-detail-core'),B=require('../public/assets/basic-exam-core'),V=require('../public/assets/refraction-core'),F=require('./fixtures/basic-exam');
const r=(S)=>({S,C:-.5,A:90});
const t=(p={})=>({id:randomUUID(),kind:'sphere',eye:'R',a:r(-1),b:r(-1.25),response:'first',method:'mpmva',instrument:'phoropter',target:'line',distanceCm:400,acuityA:null,acuityB:null,...p});
const func=()=>({id:randomUUID(),kind:'npc',eye:'B',method:'target',status:'observed',distanceCm:40,correction:'trial',values:{breakCm:12,recoveryCm:14},response:null,reason:null});
test('same conditions and reversed A/B preserve actual response without prescribing a lens',()=>{
 const a=t(),b=t({a:a.b,b:a.a,response:'second'});
 const v=D.append(D.append(D.empty(),a),b),x=D.analyze(v.trials)[0];assert.equal(x.count,2);assert.equal(x.decision.action,'review-preference');assert.equal(x.issue,false);assert.deepEqual(v.trials,[a,b]);assert.ok(!Object.hasOwn(x.decision,'recommendedRx'));
});
test('conflict or uncertain response requires explicit current issue review; new response invalidates stale review',()=>{
 const a=t(),b=t({a:a.b,b:a.a,response:'first'});let v=D.append(D.append(D.empty(),a),b);
 assert.equal(D.analyze(v.trials)[0].decision.action,'repeat-review');
 const f={...F.fixture(),detail:v};assert.equal(B.status(B.normalize(f)).ready,false);assert.throws(()=>V.normalize(F.record(f)));
 v=D.normalize({...v,review:[{id:b.id,reason:'repeat-reviewed'}]});assert.equal(B.status(B.normalize({...f,detail:v})).ready,true);
 const c=t({response:'unsure'});v=D.append(v,c);assert.equal(v.review.length,0);assert.equal(D.analyze(v.trials)[0].issue,true);
 assert.throws(()=>D.normalize({...v,review:[{id:b.id,reason:'repeat-reviewed'}]}))
});
test('different actual comparison contexts are not combined; equivalent lens preference is a check issue',()=>{
 const a=t(),b=t({distanceCm:300,response:'second'}),v=D.normalize({...D.empty(),trials:[a,b]});assert.equal(D.analyze(v.trials).length,2);
 const eq=D.normalize({...D.empty(),trials:[t({b:{S:-1.5,C:.5,A:180}})]});
 assert.equal(D.analyze(eq.trials)[0].decision.action,'check-condition')
});
test('optional functional records stay raw, unknown field and duplicate identities fail',()=>{
 const f=func(),v=D.normalize({...D.empty(),functional:[f]});assert.deepEqual(v.functional,[f]);assert.throws(()=>D.normalize({...v,functional:[f,f]}));
 assert.throws(()=>D.normalize({...v,functional:[{...f,values:{breakCm:12,recoveryCm:14,diagnosis:1}}]}));
 assert.equal(B.status(B.normalize({...F.fixture(),detail:v})).ready,true);
 const blank=F.fixture();blank.unaided={R:null,L:null,distanceCm:null};blank.corrected={R:null,L:null,B:null,distanceCm:null};blank.objective={pair:{R:null,L:null},method:''};blank.subjective={pair:{R:null,L:null},vd:null};blank.detail=v;
 assert.equal(B.hasObservation(B.normalize(blank)),true);assert.doesNotThrow(()=>V.normalize(F.record(blank,null)));
});
test('observed optional comparison cannot be marked not indicated; approval remains operator action',()=>{
 const d=D.append(D.empty(),t({kind:'jcc-axis',method:'jcc',a:{S:-1,C:-.5,A:90},b:{S:-1,C:-.5,A:95}})),b=B.normalize({...F.fixture(),detail:d,checks:{...F.fixture().checks,jcc:'not-indicated'}});
 assert.ok(B.status(b).pending.some(x=>x.includes('난시')));assert.throws(()=>V.normalize(F.record(b)));
 assert.throws(()=>D.trial(t({kind:'balance',eye:'R'})));assert.throws(()=>D.trial(t({kind:'duochrome',method:'duochrome',response:'red',b:r(-1)})));
});
