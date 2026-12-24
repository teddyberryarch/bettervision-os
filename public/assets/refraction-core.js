// Client and server use identical numeric and field checks. These are data-entry
// limits, not clinical cutoffs. Only the final, reviewed pair goes to vision_exams.
'use strict';
const BVVisit=(()=>{
  function check(ok,msg='항목 또는 값의 형식을 확인하세요.'){if(!ok)throw new Error(msg)}
  function keys(o,list){check(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===list.length&&list.every(k=>Object.hasOwn(o,k)))}
  function number(x,min,max,label){
    check(typeof x==='number'||(typeof x==='string'&&/^[+-]?(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(x.trim())),label+' 값을 입력하세요.');
    const n=Number(x);check(Number.isFinite(n)&&n>=min&&n<=max,label+' 입력 범위를 확인하세요.');return n
  }
  function eye(v,label){
    keys(v,['S','C','A']);
    const S=number(v.S,-25,25,label+' SPH'),C=number(v.C,-8,8,label+' CYL');
    const A=(v.A===null||v.A==='')&&C===0?null:number(v.A,0,180,label+' AXIS');
    check(A===null||Number.isInteger(A),'축은 정수로 입력하세요.');
    return {S,C,A}
  }
  function pair(v){keys(v,['R','L']);return {R:eye(v.R,'오른눈'),L:eye(v.L,'왼눈')}}
  function csv(text){
    check(typeof text==='string'&&text.length<=2048,'양쪽 눈의 수치만 담은 CSV를 사용하세요.');
    const rows=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(line=>line.split(',').map(x=>x.trim()));
    check(rows.length===3&&rows[0].join(',').toUpperCase()==='EYE,SPH,CYL,AXIS','첫 줄 EYE,SPH,CYL,AXIS 다음에 R과 L을 한 줄씩 넣으세요.');
    const result={};
    for(const row of rows.slice(1)){
      const [side,S,C,A]=row;
      check(row.length===4&&['R','L'].includes(side)&&!Object.hasOwn(result,side),'오른눈 R과 왼눈 L을 한 줄씩 넣으세요.');
      result[side]={S,C,A}
    }
    return pair(result)
  }
  function depth(v){
    const ranges={gapMM:[40,85],distanceMM:[350,450],rangeMM:[0,2],width8MM:[60,220],width14MM:[60,220],relief8MM:[-20,60],relief14MM:[-20,60]};
    keys(v,['format','samples',...Object.keys(ranges)]);
    check(v.format==='BV-FIT-1'&&v.samples===12,'BVDepth 한 번에 측정 결과를 사용하세요.');
    const d={format:v.format,samples:12};
    for(const [k,[lo,hi]] of Object.entries(ranges)){
      check(typeof v[k]==='number'); d[k]=number(v[k],lo,hi,k)
    }
    return d
  }
  function normalize(v){
    keys(v,['depth','objective','source','subjective','final','ADD']);
    const d=v.depth===null?null:depth(v.depth);
    const o=v.objective===null?null:pair(v.objective),s=v.subjective===null?null:pair(v.subjective);
    const f=v.final===null?null:pair(v.final);
    check(d||o||s||f,'기록할 수치를 먼저 입력하세요.');
    check(o?['manual','csv'].includes(v.source):v.source===null);
    check(f||v.ADD===null,'가입도와 최종 도수를 함께 입력하세요.');
    return {depth:d,objective:o,source:v.source,subjective:s,final:f,ADD:f?number(v.ADD,0,4,'ADD'):null}
  }
  function request(v){
    keys(v,['requestId','consentId','reviewed','record']);
    check(typeof v.requestId==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v.requestId));
    check(v.reviewed===true&&Number.isSafeInteger(v.consentId)&&v.consentId>0,'저장 동의와 확인이 필요합니다.');
    return {requestId:v.requestId,consentId:v.consentId,reviewed:true,record:normalize(v.record)}
  }
  return {csv,depth,normalize,request,pair}
})();
if(typeof module!=='undefined')module.exports=BVVisit;
