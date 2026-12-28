'use strict';
(()=>{
 const M=BVTrialSim,$=id=>document.getElementById(id),make=(tag,t)=>{const n=document.createElement(tag);if(t!==undefined)n.textContent=t;return n};
 let state=null;
 for(const [v,p] of Object.entries(M.phases))$('simPhase').append(new Option(p.label,v));
 function draw(){
  const t=M.task(state),p=M.phases[state.phase],root=$('simTask'),buttons=$('simResponses');root.replaceChildren();buttons.replaceChildren();
  if(t){root.append(make('strong',p.candidates[t.a]+(t.b===null?'':' / '+p.candidates[t.b])),make('p',p.type==='pair'?'합성 비교 제시 순서 '+(state.turn+1)+'/2':p.type==='ordered'?'우안/좌안 구분 고정':'동일 조건의 반복 적녹 응답'));
   for(const choice of t.allowed){const b=make('button',M.labels[choice]);b.type='button';b.className='btn ghost small';b.dataset.response=choice;b.onclick=()=>{state=M.respond(state,choice);draw()};buttons.append(b)}
  }else root.append(make('strong',state.status==='stopped'?'중단':'검토 대기'));
  $('simResult').textContent=state.finding?M.messages[state.finding]:'합성 응답을 선택하세요.';
  if(state.finding==='candidate-observation')root.append(make('p','관찰 일치 후보: '+p.candidates[state.anchor]+' · 실제 처방 아님'));
  $('simRetry').hidden=!(state.status==='review'&&['uncertain','conflict','tie'].includes(state.finding)&&state.repeat<M.maxRepeats&&state.attempt<M.maxAttempts);
  $('simStop').disabled=state.status==='stopped';
  $('simHistory').replaceChildren(...state.history.map(r=>{const row=make('div','#'+r.n+' · '+p.candidates[r.a]+(r.b===null?'':' / '+p.candidates[r.b])+' · '+M.labels[r.response]);row.className='trial';return row}));
 }
 $('simStart').onclick=()=>{state=M.init($('simPhase').value);draw()};$('simPhase').onchange=$('simStart').onclick;$('simStop').onclick=()=>{state=M.stop(state);draw()};$('simRetry').onclick=()=>{state=M.retry(state);draw()};
 const cases=M.score();$('simScore').textContent=cases.filter(c=>c.pass).length+'/'+cases.length+' 합성 사례 동작 일치';
 for(const c of cases){const row=make('div',c.id+' · '+M.phases[c.phase].label+' · '+(c.pass?'일치':'불일치')+' · '+M.messages[c.expected]);row.className='trial';$('simCases').append(row)}
 $('simStart').click()
})();
