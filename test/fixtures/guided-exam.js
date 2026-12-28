// Synthetic data only. These values are not clinical recommendations.
const E=require('../../public/assets/exam-core');
const base={S:-1,C:0,A:null};
const config={use:'far',glasses:false,near:false,hold:false,complaints:[],objectiveMethod:'autoref',workingDistanceCm:null};
function event(s,i=0,extra={}){
 const n=['acuity','phoria','add'].includes(s.type);
 return {step:s.id,elapsedMs:i,state:s.optional?'deferred':'confirmed',response:s.optional?null:s.type==='compare'?'same':'observed',a:!s.optional&&['rx','compare','color'].includes(s.type)?base:null,b:!s.optional&&s.type==='compare'?base:null,value:!s.optional&&n?(s.type==='acuity'?0.8:0):null,reason:s.optional?'not-indicated':null,method:'manual',distanceCm:!s.optional&&n?400:null,...extra}
}
function protocol(override={}){
 const c={...config,...override};return {format:E.format,config:c,events:E.steps(c).map((s,i)=>event(s,i)),resumeFrom:null}
}
function record(p,final=null){
 const objective=E.pair(p,'objective'),subjective=E.pair(p,'subjective');
 return {depth:null,objective,source:objective?E.source(p):null,subjective,final,ADD:final?0:null,protocol:p}
}
module.exports={config,event,protocol,record,base}
