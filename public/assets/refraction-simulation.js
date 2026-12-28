// BV-TRIAL-SIM-1 — bounded, synthetic review bench. No customer input, device commands,
// clinical endpoint, dose recommendation or prescription. Candidate sets are authored fixtures.
'use strict';
const BVTrialSim=(()=>{
 const policy='BV-TRIAL-SIM-1',maxAttempts=18,maxRepeats=2;
 const phases={
  sphere:{label:'구면/MPMVA 비교',type:'pair',candidates:['합성 구면 조건 1','합성 구면 조건 2','합성 구면 조건 3']},
  'jcc-axis':{label:'JCC 축 비교',type:'pair',candidates:['합성 축 조건 1','합성 축 조건 2','합성 축 조건 3']},
  'jcc-power':{label:'JCC 원주도수 비교',type:'pair',candidates:['합성 원주 조건 1','합성 원주 조건 2','합성 원주 조건 3']},
  near:{label:'근용 비교',type:'pair',candidates:['합성 근용 조건 1','합성 근용 조건 2','합성 근용 조건 3']},
  duochrome:{label:'적녹 응답 비교',type:'color',candidates:['합성 적녹 제시 조건']},
  balance:{label:'양안균형 비교',type:'ordered',candidates:['합성 우안 조건','합성 좌안 조건']}
 };
 const responses={pair:['first','second','same','unsure'],ordered:['first','second','same','unsure'],color:['red','green','balanced','unsure']};
 const labels={first:'첫 번째',second:'두 번째',same:'차이 없음',unsure:'불확실',red:'빨간색',green:'초록색',balanced:'같음'};
 const check=(b,m='가상 분기 입력을 확인하세요.')=>{if(!b)throw Error(m)};
 function init(phase){
  check(Object.hasOwn(phases,phase));return {policy,mode:'synthetic',phase,anchor:0,challenger:1,turn:0,attempt:0,repeat:0,history:[],status:'collect',finding:null,prior:null}
 }
 function task(s){
  check(s.mode==='synthetic'&&s.policy===policy&&Object.hasOwn(phases,s.phase));
  if(s.status!=='collect')return null;const p=phases[s.phase];
  if(p.type==='color')return {a:0,b:null,allowed:responses.color.slice()};
  if(p.type==='ordered')return {a:0,b:1,allowed:responses.ordered.slice()};
  return {a:s.turn===0?s.anchor:s.challenger,b:s.turn===0?s.challenger:s.anchor,allowed:responses.pair.slice()}
 }
 function respond(s,response){
  const t=task(s);check(t&&t.allowed.includes(response)&&s.history.length<maxAttempts);
  const type=phases[s.phase].type,canon=type==='pair'&&['first','second'].includes(response)?(response==='first'?t.a:t.b):response;
  const next={...s,attempt:s.attempt+1,history:[...s.history,{n:s.attempt+1,a:t.a,b:t.b,response,canonical:canon}],status:'collect',finding:null};
  if(next.attempt>=maxAttempts)return {...next,status:'review',finding:'limit'};
  if(response==='unsure')return {...next,status:'review',finding:'uncertain'};
  if(s.turn===0)return {...next,turn:1,prior:canon};
  if(s.prior!==canon)return {...next,status:'review',finding:'conflict'};
  if(type!=='pair')return {...next,status:'review',finding:canon==='same'||canon==='balanced'?'no-difference':'consistent-observation'};
  if(canon==='same')return {...next,status:'review',finding:'tie'};
  // Only already supplied synthetic candidate IDs can be selected. No power calculated.
  const picked=canon;const challenger=s.challenger+1;
  if(challenger>=phases[s.phase].candidates.length)return {...next,anchor:picked,status:'review',finding:'candidate-observation'};
  return {...next,anchor:picked,challenger,turn:0,prior:null,repeat:0,finding:'next-candidate'}
 }
 function retry(s){
  check(s.status==='review'&&['uncertain','conflict','tie'].includes(s.finding)&&s.repeat<maxRepeats&&s.attempt<maxAttempts,'재검사 제한 또는 검토 상태를 확인하세요.');
  return {...s,turn:0,prior:null,repeat:s.repeat+1,status:'collect',finding:null}
 }
 function stop(s){check(s.status==='collect'||s.status==='review');return {...s,status:'stopped',finding:'operator-stop'}}
 const messages={'limit':'시범 응답 수 제한에 도달했습니다. 검토 필요.','uncertain':'불확실 응답: 검사자가 원인과 제시 조건을 검토합니다.','conflict':'같은 합성 비교의 응답 방향이 달랐습니다. 원본을 확인합니다.','tie':'두 합성 조건의 차이가 없었습니다. 도수를 임의 선택하지 않습니다.','no-difference':'기록된 차이 없음/균형 응답. 임상 종료 판정 아님.','consistent-observation':'같은 제시 조건의 반복 응답 일치. 자동 도수 변경 없음.','candidate-observation':'제공된 합성 후보 안에서 반복 관찰이 일치한 후보 원본을 검토합니다. 실제 처방이 아닙니다.','next-candidate':'관찰이 일치한 합성 후보를 다음 이미 제공된 후보와 비교합니다.','operator-stop':'검사자가 시뮬레이션을 중단했습니다.'};
 const qa=[
  {id:'T01',phase:'sphere',responses:['first','second','first','second'],expected:'candidate-observation',anchor:0},
  {id:'T02',phase:'sphere',responses:['first','first'],expected:'conflict'},
  {id:'T03',phase:'jcc-axis',responses:['second','first','second','first'],expected:'candidate-observation',anchor:2},
  {id:'T04',phase:'jcc-power',responses:['same','same'],expected:'tie'},
  {id:'T05',phase:'near',responses:['unsure'],expected:'uncertain'},
  {id:'T06',phase:'duochrome',responses:['red','green'],expected:'conflict'},
  {id:'T07',phase:'duochrome',responses:['balanced','balanced'],expected:'no-difference'},
  {id:'T08',phase:'balance',responses:['first','first'],expected:'consistent-observation'},
  {id:'T09',phase:'balance',responses:['first','second'],expected:'conflict'},
  {id:'T10',phase:'near',responses:['first','second','second','first'],expected:'candidate-observation',anchor:2}
 ];
 function score(){return qa.map(c=>{let s=init(c.phase);for(const r of c.responses)s=respond(s,r);return {id:c.id,phase:c.phase,expected:c.expected,actual:s.finding,pass:s.finding===c.expected&&(c.anchor===undefined||s.anchor===c.anchor)}})}
 return {policy,maxAttempts,maxRepeats,phases,labels,messages,init,task,respond,retry,stop,qa,score}
})();
if(typeof module!=='undefined')module.exports=BVTrialSim;
