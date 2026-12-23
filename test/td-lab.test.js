const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const file = fs.readFileSync(require.resolve('../public/td-lab.html'), 'utf8');
function load(){
 const el=()=>({value:'',textContent:'',children:[],append(e){this.children.push(e)},replaceChildren(){this.children=[]}});
 const ui=Object.fromEntries([...file.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],el()]));
 const handlers={};
 const sandbox={document:{getElementById:id=>ui[id],createElement:el},window:{addEventListener(k,f){handlers[k]=f}}};
 vm.runInNewContext(file.match(/<script>([\s\S]+?)<\/script>/)[1],sandbox);
 return {...sandbox,ui,handlers};
}
const code=(g,d,s)=>'BV1-'+g+'-'+d+'-'+String(s).padStart(3,'0')+'-'+String((31*g+17*d+7*s)%97).padStart(2,'0');
test('BV1 matches the native fixed test vector and rejects transcription errors',()=>{
 const {decode}=load();
 for(const c of ['BV1-640-400-000-62','64040000062','bv164040000062'])assert.equal(decode(c).gap,64);
 for(const c of ['BV1-640-401-000-62','',code(640,560,0),code(640,400,21),code(860,400,0),'65.5'])assert.equal(decode(c),null);
});
test('Require exactly three valid captures, compare distance before reporting a range',()=>{
 const {compare}=load();
 const a=code(640,400,2), b=code(642,397,8);
 for(const t of [a,a+' '+b,[a,a,b,b].join(' '),[a,b,code(642,413,1)].join(' '),a+' '+b+' bad'])assert.ok(compare(t,'').error);
 const s=compare([a,b,code(635,412,3)].join('\n'),'65.5');
 assert.equal(s.median,64);assert.equal(s.dist,15);assert.ok(Math.abs(s.range-0.7)<1e-8);assert.match(s.delta,/-1.5/);
 assert.ok(compare([a,b,a].join(' '),'').duplicate);
});
test('Example is locked and clearly marked, clear/pagehide remove all values, errors remove stale results',()=>{
 const {ui,handlers}=load();
 ui.example.onclick(); assert.match(ui.warning.textContent,/예시/);assert.equal(ui.codes.readOnly,true);
 assert.match(ui.range.textContent,/0.5/);assert.equal(ui.body.children.length,3);
 ui.clear.onclick(); assert.equal(ui.codes.readOnly,false);assert.equal(ui.ref.value,'');assert.equal(ui.warning.textContent,'');
 ui.codes.value='bad';ui.codes.oninput();assert.equal(ui.range.textContent,'비교 대기');assert.equal(ui.delta.textContent,'');
 ui.example.onclick();assert.equal(ui.codes.value,'bad');
 handlers.pagehide();assert.equal(ui.codes.value,'');
 assert.doesNotMatch(file,/localStorage|sessionStorage|fetch\(|XMLHttpRequest|https?:\/\//);
});
