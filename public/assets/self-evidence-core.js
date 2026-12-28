'use strict';
// Customer-submitted observations only. Never verified acuity, PD, or prescription.
const BVSelfEvidence=(()=>{
 const C=typeof module!=='undefined'?require('./chart-core'):BVChart;
 const format='BV-SELF-1',steps=['unaided-R','unaided-L','habitual-R','habitual-L'],methods={ruler:'직접 잰 값',device:'기기 추정값',known:'기존에 알고 있는 값'};
 const check=(ok)=>{if(!ok)throw Error('자가 기록의 종류·출처·수치를 확인하세요.')};
 const keys=(v,ks)=>check(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k)));
 const num=(n,min,max)=>{check(n===null||typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max);return n};
 function normalize(v){
  if(v?.kind==='face'){
   keys(v,['format','kind','method','pdMm','faceWidthMm']);check(v.format===format&&Object.hasOwn(methods,v.method));
   const pdMm=num(v.pdMm,30,100),faceWidthMm=num(v.faceWidthMm,70,250);check(pdMm!==null||faceWidthMm!==null);
   return {format,kind:'face',method:v.method,pdMm,faceWidthMm}
  }
  keys(v,['format','kind','run']);check(v.format===format&&v.kind==='chart');
  const run=C.normalize(v.run);check(run.format===C.format&&steps.includes(run.step));
  return {format,kind:'chart',run}
 }
 const slot=v=>v.kind==='face'?'face':v.run.step;
 function refs(v){check(Array.isArray(v)&&v.length<=5&&new Set(v).size===v.length&&v.every(n=>Number.isInteger(n)&&n>0&&n<=2147483647));return [...v].sort((a,b)=>a-b)}
 function describe(v){v=normalize(v);if(v.kind==='face')return methods[v.method]+' · '+[v.pdMm===null?'':('PD '+v.pdMm+' mm'),v.faceWidthMm===null?'':('얼굴 폭 '+v.faceWidthMm+' mm')].filter(Boolean).join(' · ');
  const [correction,eye]=v.run.step.split('-'),s=C.summary(v.run.trials);return (correction==='unaided'?'나안':'기존 안경')+' '+(eye==='R'?'우안':'좌안')+' · '+v.run.calibration.distanceCm+' cm · '+s.n+'회 응답 (일치 '+s.correct+' / 불확실 '+s.unsure+')'
 }
 return {format,steps,methods,normalize,slot,refs,describe};
})();
if(typeof module!=='undefined')module.exports=BVSelfEvidence;
