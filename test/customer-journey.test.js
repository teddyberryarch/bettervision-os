'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),J=require('../public/assets/customer-journey');
const rx={R:{S:-1,C:0,A:null},L:{S:-1,C:0,A:null}};
const base=()=>({customer:{id:31},visits:[],orders:[],fittings:[],sizes:[],pairs:[],pos:[],cares:[]});
const status=(d,id)=>J.derive(d,id,'2026-12-29').stages.map(s=>s.state);
test('journey opens real customer and distinguishes no records',()=>{
 const d=base(),j=J.derive(d);assert.deepEqual(status(d),['done','pending','pending','pending','pending','pending','pending','pending']);
 assert.equal(j.stages[1].href,'measure.html?customer=31');assert.equal(j.stages[2].href,'exam.html?customer=31');
 assert.equal(j.stages[4].href,null)
});
test('latest held visit cannot silently complete a new order',()=>{
 const d={...base(),visits:[{id:1,exam_id:2,record:{final:rx}},{id:3,exam_id:null,record:{objective:rx}}]};
 assert.equal(status(d)[2],'review');assert.equal(J.derive(d).visit.id,3);assert.equal(J.derive(d).master,'master-order.html?customer=31')
});
test('order-specific links preserve exam and fitting identity, not latest prescription',()=>{
 const d={...base(),visits:[{id:1,exam_id:2,record:{final:rx}},{id:3,exam_id:4,record:{final:rx}}],orders:[{id:10,frame:'M',calc:{master:{visit:1}}},{id:11,frame:'L'}],fittings:[{id:15,workorder_id:11},{id:16,workorder_id:null}],sizes:[{id:44,face_width:140}]};
 assert.equal(J.derive(d,10).visit.id,1);assert.equal(J.derive(d,10).stages[4].state,'pending');
 assert.equal(J.derive(d,10).stages[5].href,'eyewear.html?customer=31&order=10&visit=1');
 assert.equal(J.derive(d).visit,null);assert.equal(J.derive(d).stages[2].state,'pending');assert.equal(J.derive(d).stages[4].state,'done');
 assert.equal(J.derive(d,'new').visit.id,3)
});
test('handover and followup attach only to selected pair; POS is reference only',()=>{
 const d={...base(),visits:[{id:1,exam_id:2,record:{final:rx}}],orders:[{id:10,frame:'M',calc:{master:{visit:1}}}],fittings:[{id:19,workorder_id:10}],pairs:[{id:20,day:'2026-12-15',record:{order:10,visit:1,fitting:19,care:null},checks:[{id:21,day:'2026-12-22',record:{stage:'7'}}]}],pos:[{id:30,order_id:10,void_at:'2026-12-20'},{id:29,order_id:10,void_at:null}]};
 assert.deepEqual(status(d),['done','pending','done','done','done','done','done','scheduled']);
 const j=J.derive(d);assert.equal(j.pos.id,29);assert.equal(j.sale,null);assert.equal(j.stages[7].href,'eyewear.html?customer=31&pair=20');
 assert.equal(J.derive(d,null,'2027-01-15').stages[7].state,'due');
});

 test('follow-up uses exact pair and unique care linkage; never silently chooses a newer pair or unrelated order',()=>{
 const d={...base(),orders:[{id:10,frame:'M'},{id:11,frame:'L'}],pairs:[{id:20,day:'2026-12-15',record:{order:10,care:50}},{id:21,day:'2026-12-16',record:{order:10,care:51}},{id:22,day:'2026-12-17',record:{order:11,care:null}}]};
 assert.deepEqual(J.followupSelection(d,'pair',20),{order:10,pair:20});
 assert.equal(J.derive(d,10,'2026-12-29',20).stages[5].href,'eyewear.html?customer=31&pair=20');
 assert.deepEqual(J.followupSelection(d,'care',51),{order:10,pair:21});
 assert.deepEqual(J.followupSelection(d,'care',99),{order:'new',pair:null});
 assert.deepEqual(J.followupSelection(d,'pair',999),{order:'new',pair:null});
 d.pairs[2].record.care=51;assert.deepEqual(J.followupSelection(d,'care',51),{order:'new',pair:null});
 });

test('explicit EXAM handoff selects the exact confirmed original, not the most recent record, and holds unconfirmed or missing originals',()=>{
 const d={...base(),visits:[{id:1,exam_id:2,record:{final:rx}},{id:3,exam_id:null,record:{objective:rx}},{id:5,exam_id:6,record:{final:rx}}],orders:[{id:10,frame:'M',calc:{master:{visit:5}}}]};
 const pick=id=>J.derive(d,'new','2027-01-02',null,id);
 assert.equal(pick(1).visit.id,1);assert.equal(pick(1).master,'master-order.html?customer=31&visit=1');
 assert.equal(pick(3).visit.id,3);assert.equal(pick(3).master,null);assert.equal(pick(3).stages[3].href,null);
 assert.equal(pick(999).visit,null);assert.equal(pick(999).master,null);
 assert.equal(J.derive(d,10,'2027-01-02',null,1).visit.id,5);
 assert.equal(J.derive(d,'new').visit.id,5);
});
