'use strict';
// Customer-reported history, not a measurement or a clinical decision.
const BVPrevisit=(()=>{
 const format='BV-INTAKE-1';
 const uses={far:'원거리',near:'독서·근거리',vdt:'컴퓨터·사무',drive:'운전'};
 const symptoms={'far-blur':'먼 곳이 흐림','near-blur':'가까운 곳이 흐림','screen-fatigue':'화면 작업 불편','eye-fatigue':'눈 피로','headache':'안경 착용 중 두통','night':'야간 시야 불편','fit':'기존 안경 착용 불편',none:'특별한 불편 없음',unsure:'잘 모르겠음'};
 const risks={r_va:'갑자기 시력이 떨어짐',r_dip:'겹쳐 보임',r_field:'시야 일부가 안 보임',r_pain:'눈 충혈·통증',r_dm:'당뇨 등 전신질환'};
 function check(ok){if(!ok)throw Error('문진 응답을 확인하세요.')}
 function list(v,allowed){check(Array.isArray(v)&&new Set(v).size===v.length&&v.every(x=>Object.hasOwn(allowed,x)));return Object.keys(allowed).filter(x=>v.includes(x))}
 function normalize(v){
  check(v&&typeof v==='object'&&Object.keys(v).length===7&&['format','age','use','glasses','symptoms','risk','riskStatus'].every(k=>Object.hasOwn(v,k)));
  check(v.format===format&&(v.age===null||Number.isInteger(v.age)&&v.age>=0&&v.age<=130)&&Object.hasOwn(uses,v.use)&&typeof v.glasses==='boolean'&&['answered','unsure'].includes(v.riskStatus));
  const sx=list(v.symptoms,symptoms),risk=list(v.risk,risks);
  check(sx.length&&(!sx.includes('none')||sx.length===1)&&(!sx.includes('unsure')||sx.length===1));
  return {format,age:v.age,use:v.use,glasses:v.glasses,symptoms:sx,risk,riskStatus:v.riskStatus};
 }
 // Prompts for operator review only. Absence of symptoms never determines a clinical test or diagnosis.
 function prompts(v){const p=normalize(v), near=['near','vdt'].includes(p.use)||p.symptoms.some(x=>['near-blur','screen-fatigue'].includes(x));
  return {near,comfort:p.symptoms.includes('fit'),binocular:p.symptoms.some(x=>['eye-fatigue','headache','screen-fatigue'].includes(x)),risk:p.risk.length>0||p.riskStatus==='unsure'};
 }
 return {format,uses,symptoms,risks,normalize,prompts};
})();
if(typeof module!=='undefined')module.exports=BVPrevisit;
