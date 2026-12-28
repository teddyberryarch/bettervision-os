const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const E=require('../public/assets/exam-core'),I=require('../public/assets/instrument-core'),Q=require('../public/assets/exam-evidence'),J=require('../public/assets/exam-decision'),V=require('../public/assets/refraction-core'),g=require('./fixtures/guided-exam');
const base={S:-1.25,C:-0.5,A:90};
const cfg={...g.config,glasses:true};
const step=id=>E.steps(cfg).find(s=>s.id===id);
function cap(over={}){return {adapter:I.adapter,batch:randomUUID(),row:1,reading:1,kind:'autoref',source:'serial',...over}}
function event(id,c,over={}){return {step:id,elapsedMs:1,state:'continue',response:'observed',a:base,b:null,value:null,reason:null,method:'instrument',distanceCm:null,capture:c,...over}}
function p(events){return {format:E.format5,config:cfg,events,resumeFrom:null,chartRuns:[],decision:J.empty(),policy:Q.policy,review:[]}}
test('strict instrument file, clipboard, serial and OCR candidates retain original eyes and raw values',()=>{
 const csv='EYE,SPH,CYL,AXIS\nOD,-1.25,-0.50,90\nOS,+1.00,0,';
 const r=I.parse(csv,'autoref','file',E.rx);assert.equal(r.readings.length,2);assert.deepEqual(r.readings[0].rx,base);assert.equal(r.readings[1].eye,'L');assert.equal(r.readings[1].rx.A,null);
 const text='EYE SPH CYL AXIS\nOD -1.25 -0.50 90\nOS +1.00 0 NA';assert.equal(I.parse(text,'lensmeter','ocr',E.rx).source,'ocr');
 const one=I.parse('OD S=-1.25 C=-0.50 A=90','lensmeter','serial',E.rx);assert.equal(one.readings.length,1);assert.deepEqual(one.readings[0].rx,base);
 assert.equal(I.parse('EYE;SPH;CYL;AXIS;READING\nOS;-1.00;0;;2','autoref','clipboard',E.rx).readings[0].reading,2);
});
test('unknown device protocol, missing OCR sign, invalid ax and identifiers are rejected',()=>{
 for(const raw of ['OD 1.25 -0.50 90','EYE SPH CYL AXIS\nOD 1.25 -0.50 90','EYE SPH CYL AXIS\nOD -1.25 -0.50 190','NAME,EYE,SPH,CYL,AXIS\nNAME,OD,-1.25,-0.50,90','EYE SPH CYL AXIS READING\nOD -1.25 -0.50 90 01\nOD -1.25 -0.50 90 1','EYE SPH CYL AXIS\nOD -1.25 O.50 90'])assert.throws(()=>I.parse(raw,'autoref','ocr',E.rx));
 assert.throws(()=>I.parse('x'.repeat(I.maxBytes+1),'autoref','serial',E.rx));
 assert.throws(()=>I.parse('EYE,SPH,CYL,AXIS\nOD,-1.25,-0.50,','autoref','file',E.rx));
});
test('serial configuration requires explicit known values; bounded UTF-8 buffer',()=>{
 const opts={baudRate:9600,dataBits:8,stopBits:1,parity:'none',flowControl:'none'};assert.deepEqual(I.serialSettings(opts),opts);assert.throws(()=>I.serialSettings({...opts,baudRate:0}));
 const b=I.buffer(),enc=new TextEncoder();b.push(enc.encode('EYE,SPH'));b.push(enc.encode(',CYL,AXIS\nOD,-1.25,-0.50,90'));assert.match(b.finish(),/OD,-1.25/);assert.throws(()=>b.finish());
 const c=I.buffer();assert.throws(()=>c.push(new Uint8Array(I.maxBytes+1)));assert.throws(()=>c.finish());
});
test('v5 instrument source and origin validation, lensmeter separate from objective',()=>{
 const c=cap(),o=event('objective-R',c);assert.deepEqual(E.observation(o,step(o.step)),o);
 const done={...o,elapsedMs:2,state:'confirmed'};const v=p([o,done]);assert.deepEqual(E.normalize(v).events,v.events);assert.equal(E.report(v).ready,false);
 assert.throws(()=>E.normalize(p([done])));assert.throws(()=>E.normalize(p([o,{...done,a:{...base,S:-1.5}}])));
 assert.throws(()=>E.normalize(p([o,{...done,capture:{...c,source:'ocr'}}])));
 assert.throws(()=>E.normalize({...v,format:E.format4}));
 const lm=event('lensmeter-R',cap({kind:'lensmeter',source:'ocr'}));assert.deepEqual(E.normalize(p([lm])).events,[lm]);
 assert.throws(()=>E.normalize(p([{...lm,capture:{...lm.capture,kind:'autoref'}}])));
 assert.throws(()=>E.normalize(p([{...o,method:'instrument',capture:{...c,kind:'lensmeter'}}])));
 assert.throws(()=>E.normalize(p([{...o,method:'manual'}])));
});
test('confirmed dual instrument values keep source and cannot generate a final from incomplete exam',()=>{
 const r=event('objective-R',cap()),l=event('objective-L',cap(),{elapsedMs:2}),v=p([r,l,{...r,state:'confirmed',elapsedMs:3},{...l,state:'confirmed',elapsedMs:4}]);assert.equal(E.source(v),'instrument');assert.equal(V.normalize(g.record(v)).source,'instrument');
 assert.throws(()=>V.normalize({...g.record(v),source:'manual'}));assert.throws(()=>V.normalize({...g.record(v),final:{R:base,L:base},ADD:0}));
 const leftManual=g.event(step('objective-L'),5);const mixed=p([...v.events,leftManual]);assert.equal(E.source(mixed),'mixed');assert.equal(V.normalize(g.record(mixed)).source,'mixed');
});
