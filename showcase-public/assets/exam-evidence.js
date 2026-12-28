// BV-EVIDENCE-1: deterministic analysis of recorded lens presentations.
// No clinical cutoffs, treatment recommendations, lens setting, or prescription.
'use strict';
const BVEvidence=(()=>{
 const policy='BV-EVIDENCE-1';
 const reasons=['repeat-reviewed','conditions-differ','source-verified'];
 const reasonLabels={'repeat-reviewed':'반복 기록을 대조·검토함','conditions-differ':'검사 조건 차이를 확인함','source-verified':'원본 입력·표기를 확인함'};
 const fmt=n=>Math.round(n*1e6)/1e6||0;
 // Compare equivalent sphero-cylinder notation only. Retain the raw Rx in events.
 function canonical(r){
  if(!r||![r.S,r.C].every(Number.isFinite)||(r.C!==0&&(!Number.isInteger(r.A)||r.A<0||r.A>180)))return null;
  const C=fmt(-Math.abs(r.C)),S=fmt(r.S+(r.C>0?r.C:0));
  const A=C===0?null:((r.A+(r.C>0?90:0))%180||180);
  return {S,C,A}
 }
 const key=r=>JSON.stringify(canonical(r));
 function delta(a,b){
  const x=canonical(a),y=canonical(b);if(!x||!y)return null;
  const axis=x.A===null||y.A===null?null:Math.min(Math.abs(x.A-y.A),180-Math.abs(x.A-y.A));
  return {S:fmt(y.S-x.S),C:fmt(y.C-x.C),A:axis,equivalent:key(x)===key(y)}
 }
 function tally(){return {first:0,second:0,same:0,unsure:0,red:0,green:0,balanced:0,observed:0}}
 function analyze(v,plan){
  const groups=[],issues=[],stats={attempts:v.events.length,uncertain:0,comparisonGroups:0,repeatedGroups:0,variableGroups:0};
  const issue=(kind,step,refs,message)=>{const indexes=[...new Set(refs)].sort((a,b)=>a-b);issues.push({id:kind+':'+step.id+':'+indexes.join('.'),kind,step:step.id,refs:indexes,message,label:step.label})};
  for(const step of plan){
   const events=v.events.map((e,i)=>({e,i:i+1})).filter(x=>x.e.step===step.id&&x.e.state!=='deferred');
   stats.uncertain+=events.filter(x=>x.e.response==='unsure').length;
   if(step.type==='compare'||step.type==='color'){
    const map=new Map();
    for(const {e,i} of events){
     const a=canonical(e.a),b=canonical(e.b);if(!a||step.type==='compare'&&!b)continue;
     const ka=key(a),kb=key(b);
     // Binocular balance A/B identify eye conditions, not interchangeable presentation positions.
     const swap=step.type==='compare'&&step.eye!=='B'&&ka>kb;
     const pair=step.type==='color'?[a]:swap?[b,a]:[a,b];
     const k=pair.map(key).join('|');
     if(!map.has(k))map.set(k,{id:step.id+'#'+i,step:step.id,label:step.label,eye:step.eye,type:step.type,conditions:pair,counts:tally(),refs:[],ordered:step.eye==='B'});
     const g=map.get(k);
     const response=swap&&['first','second'].includes(e.response)?(e.response==='first'?'second':'first'):e.response;
     g.refs.push(i);g.counts[response]++;
    }
    for(const g of map.values()){
     groups.push(g);stats.comparisonGroups++;
     if(g.refs.length>1)stats.repeatedGroups++;
     const determined=g.type==='color'?['red','green','balanced']:['first','second','same'];
     if(determined.filter(x=>g.counts[x]>0).length>1){
      stats.variableGroups++;
      issue('response-variation',step,g.refs,'같은 기록 조건에서 응답이 달랐습니다. 검사 조건과 반복 응답을 확인하세요.');
     }
     if(g.type==='compare'&&!g.ordered&&key(g.conditions[0])===key(g.conditions[1])&&(g.counts.first||g.counts.second)){
      issue('equal-power-choice',step,g.refs,'기록된 A/B 도수 표기가 광학적으로 같습니다. 실제 제시 조건 또는 입력을 확인하세요.');
     }
    }
   }else if(step.type==='rx'){
    // A CSV confirmation is not a second device measurement.
    const measured=events.filter(({e},i)=>e.response==='observed'&&e.a&&!(e.capture&&e.state==='confirmed')&&!(e.method==='csv'&&e.state==='confirmed'&&i>0&&events[i-1].e.method==='csv'&&events[i-1].e.state==='continue'&&key(events[i-1].e.a)===key(e.a)));
    const unique=new Set(measured.map(x=>key(x.e.a)));
    if(unique.size>1)issue('record-value-change',step,measured.map(x=>x.i),'같은 단계에 서로 다른 도수 기록이 있습니다. 원본과 재확인 결과를 대조하세요.');
   }
  }
  return {policy,groups,issues,stats}
 }
 function normalizeReview(entries,analysis){
  if(!Array.isArray(entries)||entries.length>analysis.issues.length)throw Error('판단 근거 검토 기록을 확인하세요.');
  const by=new Map();
  for(const item of entries){
   if(!item||typeof item!=='object'||Array.isArray(item)||Object.keys(item).length!==2||!Object.hasOwn(item,'id')||!Object.hasOwn(item,'reason')||!reasons.includes(item.reason)||by.has(item.id)||!analysis.issues.some(i=>i.id===item.id))throw Error('변경된 검사 근거는 다시 확인해야 합니다.');
   by.set(item.id,item.reason)
  }
  return analysis.issues.filter(i=>by.has(i.id)).map(i=>({id:i.id,reason:by.get(i.id)}))
 }
 function review(analysis,entries=[]){
  const checked=new Map(entries.map(x=>[x.id,x.reason]));
  return {...analysis,issues:analysis.issues.map(i=>({...i,reviewed:checked.has(i.id),reason:checked.get(i.id)||null})),
   open:analysis.issues.filter(i=>!checked.has(i.id))}
 }
 return {policy,reasons,reasonLabels,canonical,delta,analyze,normalizeReview,review}
})();
if(typeof module!=='undefined')module.exports=BVEvidence;
