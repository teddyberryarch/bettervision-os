'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const S=require('../showcase-server'),D=require('../public/assets/exam-demo'),E=require('../public/assets/exam-core'),R=require('../public/assets/exam-route');
test('three synthetic examples cover confirmed, selective scope, and conflict; no patient records',()=>{
 const b=D.create('basic'),n=D.create('near'),c=D.create('conflict');
 assert.equal(E.report(b).ready,true);assert.equal(E.report(n).ready,false);assert.equal(R.inspect(n,E.report(n)).nearPrompt,true);
 assert.equal(E.report(c).ready,false);assert.ok(E.report(c).analysis.open.some(x=>x.id.startsWith('response-variation')));
 for(const v of [b,n,c]){assert.equal(v.resumeFrom,null);assert.equal(v.format,E.format6);assert.equal(Object.hasOwn(v,'customer'),false)}
 assert.throws(()=>D.create('actual-patient'));
});
test('standalone and mounted showcase deny data access/writes, serve all allowlisted pages and isolate API URLs',async()=>{
 for(const prefix of ['','/showcase']){
  const server=prefix?http.createServer(S.createHandler({prefix})):S.createServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
   const base='http://127.0.0.1:'+server.address().port+prefix;
   assert.deepEqual(await fetch(base+'/health').then(r=>r.json()),{ok:true,mode:'showcase',database:false,write:false});
   const home=await fetch(base+'/');assert.equal(home.status,200);assert.match(await home.text(),/가상 데이터 시연/);
   assert.match(home.headers.get('content-security-policy'),/form-action 'none'/);
   for(const p of S.pages)assert.equal((await fetch(base+'/'+p)).status,200,p);
   for(const p of S.assets)assert.equal((await fetch(base+'/assets/'+p)).status,200,p);
   const assets=await fetch(base+'/assets/guided-exam.js').then(r=>r.text());
   assert.ok(assets.includes("fetch('"+prefix+"/api/optical-visits'"));
   assert.equal((await fetch(base+'/api/optical-visits')).status,403);
   assert.equal((await fetch(base+'/api/frame-master',{method:'POST',body:'{}'})).status,405);
   assert.equal((await fetch(base+'/api/optical-visits/1',{method:'POST',body:'{}'})).status,405);
   const m=await fetch(base+'/api/frame-master').then(r=>r.json());assert.equal(m.demo,true);assert.equal(m.combinations.length,1);
   const h=await fetch(base+'/guided-exam.html').then(r=>r.text());assert.ok(h.includes('src="'+prefix+'/assets/exam-demo.js"'));
   const deny=await fetch(base+'/assets/scan/app.js',{redirect:'manual'});assert.equal(deny.status,302);assert.equal(deny.headers.get('location'),prefix+'/showcase.html');
   assert.equal((await fetch(base+'/hq.html',{redirect:'manual'})).status,302);
  }finally{await new Promise(resolve=>server.close(resolve))}
 }
});
