'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),P=require('../public/assets/previsit-core');
const f={format:P.format,age:36,use:'far',glasses:false,symptoms:['none'],risk:[],riskStatus:'answered'};
test('no complaint yields no extra symptom prompt, not an automatic conclusion',()=>assert.deepEqual(P.prompts(f),{near:false,comfort:false,binocular:false,risk:false}));
test('near symptoms and task, poor comfort and uncertain risk prompt targeted review',()=>{
 assert.deepEqual(P.prompts({...f,symptoms:['near-blur','fit','headache'],riskStatus:'unsure'}),{near:true,comfort:true,binocular:true,risk:true});
 assert.ok(P.prompts({...f,use:'vdt'}).near);assert.ok(P.prompts({...f,risk:['r_dip']}).risk);
});
test('blank or contradictory symptoms and extra fields are rejected',()=>{
 for(const invalid of [{...f,symptoms:[]},{...f,symptoms:['none','near-blur']},{...f,customerId:3},{...f,riskStatus:''},{...f,glasses:'false'}])assert.throws(()=>P.normalize(invalid));
});
