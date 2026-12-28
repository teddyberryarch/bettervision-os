'use strict';
const B=require('../../public/assets/basic-exam-core');
const rx={R:{S:-1,C:-.5,A:90},L:{S:-2,C:0,A:null}},empty={R:null,L:null};
const fixture=()=>({format:B.format,intake:{mode:'new',use:'far',glasses:false,near:false,risk:[],age:28},
 lensmeter:{pair:empty,PD:null,ADD:null},unaided:{R:.3,L:.4,distanceCm:400},habitual:{R:null,L:null,distanceCm:null},objective:{pair:structuredClone(rx),method:'autoref'},subjective:{pair:structuredClone(rx),vd:null},corrected:{R:1,L:1,B:1,distanceCm:400},
 checks:{sphere:'performed',jcc:'performed',color:'not-indicated',balance:'performed'},binocular:{status:'not-indicated',far:null,near:null},near:{ADD:null,acuity:{B:null,distanceCm:null},review:''},imports:[],hold:false,chartRuns:[],intakeRef:null,intakeRiskReviewed:false,detail:require('../../public/assets/basic-detail-core').empty(),selfRefs:[]});
const record=(basic,final=rx)=>({depth:null,objective:B.completePair(basic.objective.pair),source:B.completePair(basic.objective.pair)?B.source(basic):null,subjective:B.completePair(basic.subjective.pair),final,ADD:final?0:null,basic});
module.exports={fixture,record,rx};
