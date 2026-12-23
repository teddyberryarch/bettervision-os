const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const file=fs.readFileSync(require.resolve('../public/try-on.html'),'utf8');
function load(){
 const el=()=>({value:'',textContent:'',children:[],attrs:{},append(e){this.children.push(e)},replaceChildren(){this.children=[]},classList:{toggle(){}},setAttribute(k,v){this.attrs[k]=v}});
 const ui=Object.fromEntries([...file.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],el()]));
 const handlers={};
 const sandbox={document:{getElementById:id=>ui[id],createElement:()=>{const e=el();Object.defineProperty(e,'id',{set:id=>ui[id]=e});return e}},window:{confirm:()=>true,addEventListener(k,f){handlers[k]=f}}};
 vm.runInNewContext(file.match(/<script>([\s\S]+?)<\/script>/)[1],sandbox);
 return {...sandbox,ui,handlers,sandbox};
}
test('BF1 native fixture, bounds and manual errors',()=>{
 const {decodeProfile,ui}=load();
 const code='BF1-1400-1400-300-300-29';
 assert.equal(JSON.stringify(decodeProfile(code)),'[[140,10],[140,10]]');
 assert.equal(decodeProfile('bf11400140030030029')[1][1],10);
 for(const v of ['','BV1-640-400-000-62',code.replace('1400','1401'),code+'x'])assert.equal(decodeProfile(v),null);
 ui.code.value=code;ui.code.oninput();assert.match(ui.profile.textContent,/140.0/);
 ui.code.value='bad';ui.code.oninput();assert.doesNotMatch(ui.profile.textContent,/140.0/);
 assert.equal(ui.rows.children.length,0);
});
test('Nine independent pairs work without native capture, missing feedback is not invented',()=>{
 const {ui,csv}=load();
 const buttons=ui.grid.children.filter(x=>x.onclick);
 assert.equal(buttons.length,9);
 for(const b of buttons){
  b.onclick();ui.save.onclick();assert.match(ui.notice.textContent,/네 항목/);
  for(const f of ['side','nose','ear','feel'])ui[f].value='편안함';
  ui.save.onclick();
 }
 assert.equal(ui.rows.children.length,9);assert.equal(csv().split('\r\n').length,10);
 buttons[0].onclick();ui.ear.value='남음';ui.save.onclick();
 assert.equal(ui.rows.children.length,9);assert.match(csv(),/남음/);
 ui.clear.onclick();assert.equal(ui.rows.children.length,0);
});
test('Fictional comparisons are labelled, never export the face code, erased on page exit',()=>{
 const {ui,handlers,csv}=load();ui.demo.onclick();
 assert.match(ui.comparison.textContent,/당김 → 편안함/);
 assert.match(csv(),/가상 예시,M,L/);assert.doesNotMatch(csv(),/BF1|1400/);
 assert.equal(ui.code.readOnly,true);
 handlers.pagehide();assert.equal(ui.code.value,'');assert.equal(ui.rows.children.length,0);
 assert.equal(ui.comparison.textContent.includes('당김'),false);
 assert.doesNotMatch(file,/localStorage|sessionStorage|fetch\(|XMLHttpRequest|https?:\/\//);
});
test('A suggested trial keeps one component fixed',()=>{
 const {guide}=load();
 assert.match(guide('MM',{ear:'당김',side:'편안함'}),/프런트 M \/ 템플 L/);
 assert.match(guide('MM',{ear:'편안함',side:'조임'}),/프런트 L \/ 템플 M/);
});

test('Fit change report follows the selected pair only and clears when switching',()=>{
 const {ui,snapshot}=load();ui.demo.onclick();
 for(const k of ['side','nose','ear','feel'])ui['after_'+k].value='편안함';
 ui.after_ear.value='당김';ui.checkFit.onclick();
 assert.match(ui.beforeAfter.textContent,/귀 뒤쪽 당김/);
 assert.equal(snapshot().after.ear,'당김');
 assert.equal(snapshot().source,'sample');
 ui.rows.children[0].children[5].children[0].onclick();
 assert.equal(snapshot().after,null);
 assert.equal(ui.after_ear.value,'');
 assert.doesNotMatch(JSON.stringify(snapshot()),/BF1/);
});
test('CRM bridge binds to selected customer and sends only rated combinations, never face data',async()=>{
 const {ui,sandbox}=load();
 const posted=[];
 Object.assign(sandbox,{location:{protocol:'http:',search:'?customer=1'},URLSearchParams,
  fetch:async(path,args)=>{if(args.method)posted.push(JSON.parse(args.body));return {ok:true,json:async()=>({ok:true,id:1,customer:{id:1,store:'매장',name:'예시'},consent:true,visits:[]})}}});
 vm.runInNewContext(fs.readFileSync(require.resolve('../public/assets/try-visit.js'),'utf8'),sandbox);
 await new Promise(r=>setImmediate(r));assert.equal(ui.attach.disabled,true);
 ui.code.value='BF1-1400-1400-300-300-29';ui.code.oninput();
 ui.grid.children.find(x=>x.onclick).onclick();
 for(const k of ['side','nose','ear','feel'])ui[k].value='편안함';
 ui.save.onclick();ui.rows.children[0].children[5].children[0].onclick();
 assert.equal(ui.attach.disabled,false);
 await ui.attach.onclick();await ui.attach.onclick();
 assert.equal(posted.length,1);assert.equal(posted[0].customer_id,1);assert.equal(posted[0].favorite,'SS');
 assert.doesNotMatch(JSON.stringify(posted),/BF1|1400|매장|예시/);
 assert.equal(ui.goFit.href,'fit.html?customer=1');
});
