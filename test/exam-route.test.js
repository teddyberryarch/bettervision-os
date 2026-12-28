const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../public/assets/exam-route'),E=require('../public/assets/exam-core'),J=require('../public/assets/exam-decision'),Q=require('../public/assets/exam-evidence'),M=require('../public/assets/refraction-simulation'),g=require('./fixtures/guided-exam');
function p(config={}){return {...g.protocol(config),format:E.format6,policy:Q.policy,review:[],chartRuns:[],decision:J.empty(),route:R.empty()}}
test('near scope addition preserves initial scope and requires new observations',()=>{
 const v=p();assert.equal(E.report(v).ready,true);const count=v.events.length;
 v.route=R.addNear(v,'operator');assert.equal(v.config.near,false);assert.equal(E.plan(v).length,count+3);assert.equal(E.report(v).ready,false);
 for(const [j,s] of E.plan(v).filter(s=>s.id.startsWith('near-')).entries())v.events.push(g.event(s,count+j,{value:s.type==='add'?1:0.8,distanceCm:40}));
 assert.deepEqual(E.normalize(v).route,v.route);assert.equal(E.report(v).ready,true);
 const bad=structuredClone(v);bad.route.changes[0].atEvent=count+1;assert.throws(()=>E.normalize(bad));
});
test('near complaint requires human scope review, not automatically mandatory exam',()=>{
 const v=p({use:'screen'});assert.equal(R.needsNear(v),true);assert.equal(E.report(v).ready,false);assert.equal(R.inspect(v,E.report(v)).next.kind,'near-review');
 v.route=R.declineNear(v);assert.equal(E.report(v).ready,true);assert.equal(R.inspect(v,E.report(v)).nearPrompt,false);
 v.route=R.addNear(v,'reported');assert.equal(E.report(v).ready,false);assert.equal(R.hasNear(v),true);
 assert.throws(()=>R.addNear(v,'operator'));
});
test('scope is strict and append-only with valid recorded index',()=>{
 const v=p();v.route=R.declineNear(v);v.route=R.addNear(v,'operator');assert.equal(R.normalize(v.route,v.config,v.events.length).changes.length,2);
 for(const changes of [[...v.route.changes].reverse(),[v.route.changes[0],v.route.changes[0]],[{...v.route.changes[1],atEvent:v.events.length+1}]])assert.throws(()=>R.normalize({policy:R.policy,changes},v.config,v.events.length));
 assert.throws(()=>R.normalize(v.route,{...v.config,near:true},v.events.length));
});
test('recorded cylinder and fatigue prompt review without automatically excluding or prescribing',()=>{
 const v=p({complaints:['fatigue']});v.events=v.events.filter(e=>e.step!=='jcc-axis-R');v.events.find(e=>e.step==='objective-R').a={S:-1,C:-0.5,A:90};
 const r=E.report(v),w=R.inspect(v,r);assert.ok(w.prompts.some(x=>x.step==='jcc-axis-R'&&x.refs.length));assert.ok(w.prompts.some(x=>x.step==='balance-B'));assert.ok(w.optionalMissing.includes('jcc-axis-R'));assert.equal(r.ready,false);assert.ok(!Object.hasOwn(w,'prescription'));
});
test('hold and unresolved basic stages have priority; legacy protocols stay valid',()=>{
 const v=p({hold:true});v.events=[];assert.equal(R.inspect(v,E.report(v)).next.kind,'hold');v.config.hold=false;assert.equal(R.inspect(v,E.report(v)).next.kind,'basic');assert.equal(E.normalize(g.protocol()).format,E.format);
});
test('ten synthetic authored response scenarios and bounded pair order',()=>{
 assert.equal(M.score().length,10);assert.ok(M.score().every(x=>x.pass));
 let s=M.init('sphere');assert.deepEqual([M.task(s).a,M.task(s).b],[0,1]);s=M.respond(s,'first');assert.deepEqual([M.task(s).a,M.task(s).b],[1,0]);s=M.respond(s,'second');assert.equal(M.task(s).b,2);assert.ok(!Object.hasOwn(s,'prescription'));
});
test('synthetic uncertain and color responses never infer a prescription; retry capped',()=>{
 let s=M.init('jcc-axis');for(let i=0;i<3;i++){s=M.respond(s,'unsure');assert.equal(s.finding,'uncertain');if(i<2)s=M.retry(s)}assert.throws(()=>M.retry(s));assert.equal(M.task(s),null);
 s=M.init('duochrome');s=M.respond(M.respond(s,'red'),'green');assert.equal(s.finding,'conflict');assert.equal(M.task(s),null);assert.equal(M.stop(s).status,'stopped');
 assert.throws(()=>M.init('real-patient'));
});
