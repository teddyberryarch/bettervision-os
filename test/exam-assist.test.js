'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),A=require('../public/assets/exam-assist');
test('existing exam workflow reuses exact documented output; both eyes selected without inference',()=>{
 const p=A.importPlan('EYE,SPH,CYL,AXIS\nOD,-1.25,-0.50,90\nOS,-1.00,0,','autoref','clipboard');
 const v=A.chosen(p,{R:'1',L:'2'});assert.deepEqual(v.R.rx,{S:-1.25,C:-.5,A:90});assert.deepEqual(v.L.rx,{S:-1,C:0,A:null});
 assert.throws(()=>A.chosen(p,{R:'2'}));assert.throws(()=>A.chosen(p,{}));
});
test('repeat measurement remains inspector-selected, OCR ambiguity and unsupported formats rejected',()=>{
 const src='EYE,SPH,CYL,AXIS,READING\nOD,-1.25,-0.50,90,1\nOD,-1.50,-0.50,90,2\nOS,-1,0,,1';
 const p=A.importPlan(src,'lensmeter','file');assert.equal(A.chosen(p,{R:'2'}).R.rx.S,-1.5);assert.equal(A.chosen(p,{R:'1'}).R.rx.S,-1.25);
 assert.throws(()=>A.importPlan('EYE,SPH,CYL,AXIS\nOD,1.2,-0.50,90','autoref','ocr'));
 assert.throws(()=>A.importPlan('name,SPH\nSample,1','autoref','file'));
});
