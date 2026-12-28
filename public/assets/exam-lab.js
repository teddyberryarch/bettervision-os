'use strict';
(()=>{
 const C=BVExamCases,E=BVExam,Q=BVEvidence,el=id=>document.getElementById(id);
 const make=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
 const out=C.score(C.enginePredictions());
 el('labSummary').textContent=out.correct+'/'+out.cases+' 사례 일치 · 누락 '+out.fn+'건 · 추가 검출 '+out.fp+'건 (가상 QA 기준)';
 for(const c of C.cases)el('caseSelect').append(new Option(c.id+' · '+c.title,c.id));
 const rx=v=>v?[v.S,v.C,v.A??'—'].join(' / '):'—';
 function draw(){
  const c=C.cases.find(x=>x.id===el('caseSelect').value),a=Q.analyze(c.protocol,E.steps(c.protocol.config));
  el('caseDesc').textContent=c.desc;el('caseEvents').replaceChildren();el('caseFindings').replaceChildren();
  for(const [i,v] of c.protocol.events.entries()){const row=make('div','#'+(i+1)+' · '+v.step+' · A '+rx(v.a)+' · B '+rx(v.b)+' · 응답 '+v.response);row.className='trial';el('caseEvents').append(row)}
  for(const f of a.issues){const row=make('div',f.label+' · '+f.message+' 기록 '+f.refs.map(i=>'#'+i).join(', '));row.className='evidence-item';el('caseFindings').append(row)}
  if(!a.issues.length)el('caseFindings').append(make('p','이 사례에는 추가 응답 비교 검토 항목이 없습니다.'));
  const result=out.items.find(x=>x.id===c.id);
  el('expected').textContent='가상 QA 기대 결과 '+result.expected.length+'건 / 검출 '+result.predicted.length+'건 · '+(result.pass?'일치':'불일치');
 }
 el('caseSelect').onchange=draw;draw()
})();
