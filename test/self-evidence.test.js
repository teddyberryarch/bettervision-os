'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const S=require('../public/assets/self-evidence-core'),C=require('../public/assets/chart-core'),B=require('../public/assets/basic-exam-core'),V=require('../public/assets/refraction-core'),F=require('./fixtures/basic-exam'),db=require('../self-evidence');
const face={format:S.format,kind:'face',method:'device',pdMm:63.5,faceWidthMm:null};
const chart={format:S.format,kind:'chart',run:{format:C.format,strategy:C.strategy,id:randomUUID(),step:'unaided-R',type:'E',calibration:{widthMm:52,heightMm:52,distanceCm:400,dpr:1,luminance:null},trials:[{n:1,level:5,direction:'right',response:'unsure',elapsedMs:100}],ended:'operator-stop'}};
test('self evidence retains exact source, null values and raw chart without deriving a clinical value',()=>{
 assert.deepEqual(S.normalize(face),face);assert.deepEqual(S.normalize(chart),chart);assert.equal(S.slot(chart),'unaided-R');
 assert.match(S.describe(chart),/불확실 1/);assert.match(S.describe(face),/기기 추정값/);
 for(const bad of [{...face,verified:true},{...face,pdMm:'63'},{...face,pdMm:null},{...face,method:'verified'},{...chart,run:{...chart.run,step:'corrected-R'}},{...chart,customerId:1}])assert.throws(()=>S.normalize(bad));
});
test('linked app references do not fill missing clinical values or create a visit',()=>{
 const v=F.fixture();v.selfRefs=[12,3];v.unaided.R=null;
 const n=B.normalize(v);assert.deepEqual(n.selfRefs,[3,12]);assert.equal(n.unaided.R,null);assert.equal(B.status(n).ready,false);
 assert.throws(()=>V.normalize(F.record(n)));assert.throws(()=>B.normalize({...v,selfRefs:[1,1]}));assert.throws(()=>B.normalize({...v,selfRefs:[1,2,3,4,5,6]}));
 const old=F.fixture();old.format=B.format4;delete old.selfRefs;assert.equal(B.normalize(old).format,'BV-BASIC-4');
});
test('database contract scopes every linked reference and rejects missing, expired or foreign records',async()=>{
 const c={id:7,store:'synthetic'},q=async(sql,params)=>{assert.match(sql,/customer_id=\$1 AND store=\$2 AND consent_id=\$3/);assert.match(sql,/7 days/);assert.deepEqual(params,[7,'synthetic',6,[1,2]]);return [{id:1}]};
 await assert.rejects(()=>db.verify(q,c,6,[1,2]),e=>e.visitStatus===409);
 await db.verify(()=>{throw Error('should not read')},c,6,[]);
});
