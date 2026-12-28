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
    check(typeof text==='string'&&text.length<=2048,'양쪽 눈의 수치만 담은 파일을 사용하세요.');
    const lines=text.replace(/^\uFEFF/,'').replace(/[\r\n]+$/,'').split(/\r\n?|\n/);
    check(lines.length===3,'첫 줄은 항목명, 다음 두 줄은 오른눈과 왼눈입니다.');
    const sep=[',',';','\t'].filter(c=>lines[0].split(c).length===4);
    check(sep.length===1,'쉼표, 세미콜론 또는 탭 하나를 구분자로 사용하세요.');
    const [head,...rows]=lines.map(l=>l.split(sep[0]).map(x=>x.trim().replace(/^"([^"]*)"$/,'$1').trim().toUpperCase()));
    const aliases=[['EYE','SIDE','눈','좌우'],['SPH','SPHERE','S','구면'],['CYL','CYLINDER','C','원주'],['AXIS','AX','A','축']];
    const idx=aliases.map(group=>head.findIndex(x=>group.includes(x)));
    check(idx.every(i=>i>=0),'눈, 구면, 원주, 축 네 항목만 있는 파일을 사용하세요.');
    const result={};
    for(const row of rows){
      const [side,S,C,A]=idx.map(i=>row[i]?.replace(/−/g,'-').replace(/°$/,(i===idx[3]?'':'°')));
      const eye=['R','OD','우','우안'].includes(side)?'R':['L','OS','좌','좌안'].includes(side)?'L':null;
      check(row.length===4&&eye&&!Object.hasOwn(result,eye),'오른눈 R/OD와 왼눈 L/OS를 한 줄씩 넣으세요.');
      result[eye]={S,C,A}
    }
    return pair(result)
  }
  const points={nose:['코받침 두 점',4,55],temples:['양쪽 관자놀이',80,215],leftEar:['왼쪽 눈꼬리~귀',35,170],rightEar:['오른쪽 눈꼬리~귀',35,170]};
  function describe(d){
    return d?.landmarks?'\n두 점 직접 표시 · 3D 직선거리 (참고)\n'+Object.entries(points).filter(([k])=>d.landmarks[k]!=null).map(([k,[name]])=>name+' '+d.landmarks[k].toFixed(1)+' mm').join(' · '):''
  }
  function depth(v){
    const ranges={gapMM:[40,85],distanceMM:[350,450],rangeMM:[0,2],width8MM:[60,220],width14MM:[60,220],relief8MM:[-20,60],relief14MM:[-20,60]};
    const extra=v?.format==='BV-FIT-2';
    keys(v,['format','samples',...Object.keys(ranges),...(extra?['landmarks']:[])]);
    check((extra||v.format==='BV-FIT-1')&&v.samples===12,'BVDepth 한 번에 측정 결과를 사용하세요.');
    const d={format:v.format,samples:12};
    for(const [k,[lo,hi]] of Object.entries(ranges)){
      check(typeof v[k]==='number'); d[k]=number(v[k],lo,hi,k)
    }
    if(extra){
      const a=v.landmarks;
      check(a&&typeof a==='object'&&!Array.isArray(a)&&Object.keys(a).length&&Object.keys(a).every(k=>Object.hasOwn(points,k)));
      d.landmarks={};
      for(const [k,[name,lo,hi]] of Object.entries(points))if(Object.hasOwn(a,k)){
        check(typeof a[k]==='number');d.landmarks[k]=number(a[k],lo,hi,name)
      }
    }
    return d
  }
  function normalize(v){
    const guided=Object.hasOwn(v||{},'protocol'), basic=Object.hasOwn(v||{},'basic');
    check(!(guided&&basic),'기본 검안과 상세 검안 원본을 혼합할 수 없습니다.');
    keys(v,['depth','objective','source','subjective','final','ADD',...(guided?['protocol']:[]),...(basic?['basic']:[])]);
    const d=v.depth===null?null:depth(v.depth);
    const o=v.objective===null?null:pair(v.objective),s=v.subjective===null?null:pair(v.subjective);
    const f=v.final===null?null:pair(v.final);
    const engine=guided?(typeof module!=='undefined'?require('./exam-core'):BVExam):null;
    const protocol=guided?engine.normalize(v.protocol):null;
    const B=basic?(typeof module!=='undefined'?require('./basic-exam-core'):BVBasicExam):null;
    const b=basic?B.normalize(v.basic):null;
    check(d||o||s||f||protocol||b&&B.hasObservation(b),'기록할 수치를 먼저 입력하세요.');
    if(b){
      check(JSON.stringify(o)===JSON.stringify(B.completePair(b.objective.pair))&&JSON.stringify(s)===JSON.stringify(B.completePair(b.subjective.pair)),'기본 검안 원본과 요약 수치가 다릅니다.');
      check(!o||v.source===B.source(b),'장비 출처를 확인하세요.');
      check(!f||B.status(b).ready&&JSON.stringify(f)===JSON.stringify(s)&&Number(v.ADD)===(b.intake.near?b.near.ADD:0),'검사 확인 또는 보류가 남아 있거나 최종 도수가 확인한 자각값과 다릅니다.');
    }
    if(protocol){
      check(JSON.stringify(o)===JSON.stringify(engine.pair(protocol,'objective'))&&JSON.stringify(s)===JSON.stringify(engine.pair(protocol,'subjective')),'검안 원본과 요약 수치가 다릅니다.');
      check(!o||v.source===engine.source(protocol),'타각검사 출처를 확인하세요.');
      check(!f||engine.report(protocol).ready,'검사 확인 또는 보류 항목이 남아 있어 최종 도수를 저장할 수 없습니다.');
    }
    check(o?(['BV-EXAM-5','BV-EXAM-6'].includes(protocol?.format)?['manual','csv','instrument','mixed']:['manual','csv']).includes(v.source):v.source===null);
    check(f||v.ADD===null,'가입도와 최종 도수를 함께 입력하세요.');
    return {depth:d,objective:o,source:v.source,subjective:s,final:f,ADD:f?number(v.ADD,0,4,'ADD'):null,...(protocol?{protocol}:{}),...(b?{basic:b}:{})}
  }
  function request(v){
    keys(v,['requestId','consentId','reviewed','record']);
    check(typeof v.requestId==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v.requestId));
    check(v.reviewed===true&&Number.isSafeInteger(v.consentId)&&v.consentId>0,'저장 동의와 확인이 필요합니다.');
    return {requestId:v.requestId,consentId:v.consentId,reviewed:true,record:normalize(v.record)}
  }
  return {csv,depth,describe,normalize,request,pair}
})();
if(typeof module!=='undefined')module.exports=BVVisit;
