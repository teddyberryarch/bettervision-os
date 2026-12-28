'use strict';
// One delivered pair per work order. The preview and the authenticated API use the same checks.
const BVPair=(()=>{
 const issue=['편함','흘러내림','코 눌림','귀 눌림','관자놀이 압박','먼 곳 불편','가까운 곳 불편','기타 불편'];
 const action=['조정 없음','코받침 조정','템플 벌림 조정','귀 굽힘 조정','경사각 조정','재검안 의뢰','가공 재확인','교환'];
 const result=['해당 없음','해소','일부 개선','변화 없음','다시 확인'];
 function check(ok,msg='입력 항목을 확인하세요.'){if(!ok)throw Error(msg)}
 function keys(v,expected){check(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===expected.length&&expected.every(k=>Object.hasOwn(v,k)))}
 function id(v){check(Number.isInteger(v)&&v>0&&v<=2147483647,'연결할 기록을 선택하세요.');return v}
 const optional=v=>v===null?null:id(v);
 // Direct manual measurements only. R/L quantities must be recorded together.
 const measureFields=['pdR','pdL','hR','hL','vdR','vdL','panto','wrap'];
 const frameFields=['A','B','DBL','ED','frontWidth','hingeGap','templeLength','faceWidth','templeWidth'];
 const physicalActions=action.slice(1,5);
 function measured(v,lo,hi){return v===null||Number.isFinite(v)&&v>=lo&&v<=hi&&Math.abs(v*100-Math.round(v*100))<1e-8}
 function snapshot(v){
   keys(v,measureFields);
   for(const [a,b] of [['pdR','pdL'],['hR','hL'],['vdR','vdL']])check((v[a]===null)===(v[b]===null),'좌우 실측값은 같이 입력하세요.');
   for(const k of measureFields)check(measured(v[k],k==='panto'||k==='wrap'?-90:.01,k==='panto'||k==='wrap'?90:k.startsWith('vd')?50:80),'실측값 범위를 점검하세요.');
   return v
 }
 const hasValue=v=>Object.values(v).some(x=>x!==null);
 function geometry(v){
   keys(v,frameFields);
   for(const k of frameFields)check(measured(v[k],.01,240),'프레임 실측 치수를 점검하세요.');
   if(v.ED!==null&&v.A!==null)check(v.ED>=v.A,'ED는 렌즈 가로보다 작을 수 없습니다.');
   if(v.ED!==null&&v.B!==null)check(v.ED>=v.B,'ED는 렌즈 세로보다 작을 수 없습니다.');
   if(v.frontWidth!==null&&v.hingeGap!==null)check(v.frontWidth>=v.hingeGap,'프런트 전체 폭과 경첩 간격을 확인하세요.');
   return v
 }
 function observation(r){
   check(r.method==='manual','매장에서 직접 확인한 수치만 저장하세요.');
   if(r.kind==='external'){
     keys(r,['kind','method','label','values','frame']);
     check(typeof r.label==='string'&&r.label.trim()===r.label&&r.label.length>=1&&r.label.length<=60&&!/[\r\n\t]/.test(r.label),'안경 구분 이름을 입력하세요.');
     snapshot(r.values);geometry(r.frame);check(hasValue(r.values)||hasValue(r.frame),'실측 항목을 하나 이상 입력하세요.');
   }else if(r.kind==='adjustment'){
     keys(r,['kind','method','pair','before','after','issue','action','result']);id(r.pair);snapshot(r.before);snapshot(r.after);
     check(measureFields.some(k=>r.before[k]!==null&&r.after[k]!==null),'같은 실측 항목을 조정 전과 후에 각각 기록하세요.');
     check(issue.includes(r.issue)&&r.issue!=='편함'&&physicalActions.includes(r.action)&&result.includes(r.result)&&r.result!=='해당 없음','실제 불편, 물리적 조치와 결과를 확인하세요.');
   }else if(r.kind==='frame'){
     keys(r,['kind','method','pair','frame']);id(r.pair);geometry(r.frame);
     check(frameFields.slice(0,7).some(k=>r.frame[k]!==null),'프레임 실측 항목을 하나 이상 입력하세요.');
   }else check(false,'기록 종류를 확인하세요.');
 }
 function request(v){
   keys(v,['requestId','consentId','reviewed','record']);
   check(typeof v.requestId==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v.requestId));
   check(v.reviewed===true,'손님과 기록을 확인하세요.');
   const r=v.record;
   if(r?.kind==='pair'){
     keys(r,['kind','visit','order','fitting','sale','care','front','temple','pdR','pdL','hR','hL',...(Object.hasOwn(r,'optics')?['optics']:[])]);
     if(Object.hasOwn(r,'optics')){
       keys(r.optics,['vdR','vdL','panto','wrap']);
       check((r.optics.vdR===null)===(r.optics.vdL===null),'정점거리는 좌우 한 쌍으로 입력하세요.');
       for(const [k,v] of Object.entries(r.optics)){
         if(v===null)continue;
         check(Number.isFinite(v)&&Math.abs(v*100-Math.round(v*100))<1e-8&&(k.startsWith('vd')?v>0&&v<=50:Math.abs(v)<=90),'정점거리와 각도를 확인하세요.')
       }
     }
     id(r.visit);id(r.order);optional(r.fitting);optional(r.sale);optional(r.care);
     check(['S','M','L','기타'].includes(r.front)&&['S','M','L','기타'].includes(r.temple),'실제로 건넨 프런트와 템플을 각각 선택하세요.');
     for(const [a,b] of [['pdR','pdL'],['hR','hL']]){
       if(r[a]===null&&r[b]===null)continue;
       for(const k of [a,b])check(typeof r[k]==='number'&&r[k]>0&&r[k]<=80&&Math.abs(r[k]*100-Math.round(r[k]*100))<1e-8,'실측치는 좌우 한 쌍으로 소수 둘째 자리까지 입력하세요.');
     }
   }else if(['external','adjustment','frame'].includes(r?.kind)){
     observation(r);
   }else{
     keys(r,['kind','pair','stage','issue','action','result']);
     check(r.kind==='check'&&['7','30','extra'].includes(r.stage));id(r.pair);
     check(issue.includes(r.issue)&&action.includes(r.action)&&result.includes(r.result),'착용 상태, 조치와 결과를 모두 선택하세요.');
     check(r.issue!=='편함'||r.action==='조정 없음','편함을 선택한 경우 조정 여부를 다시 확인하세요.');
     check((r.action==='조정 없음')===(r.result==='해당 없음'),'실제 조치가 있을 때만 조정 결과를 선택하세요.');
   }
   return {requestId:v.requestId,consentId:id(v.consentId),record:r,reviewed:true}
 }
 function sameRx(a,b){
   return !!a&&!!b&&['R','L'].every(side=>{
     const x=a[side],y=b[side];
     return x&&y&&Number.isFinite(x.S)&&x.S===y.S&&Number.isFinite(x.C)&&x.C===y.C&&(x.C===0||x.A===y.A)
   })&&a.ADD===b.ADD
 }
 const by=(xs,n)=>xs.find(x=>x.id===n);
 function validate(data,r){
   if(['external','adjustment','frame'].includes(r.kind)){
     observation(r);
     if(r.kind!=='external')check(by(data.pairs,r.pair),'현재 손님의 인도 안경만 연결할 수 있습니다.');
     return;
   }
   if(r.kind==='check'){
     const p=by(data.pairs,r.pair);check(p,'안경 기록을 다시 선택하세요.');
     check(r.stage==='extra'||!(r.stage==='7'&&p.record.care)&&!p.checks.some(x=>x.record.stage===r.stage),'이미 연결한 일정입니다. 추가 확인을 선택하세요.');
     return;
   }
   const visit=by(data.visits,r.visit),order=by(data.orders,r.order);
   check(visit?.exam_id&&order&&sameRx(order.rx,{...visit.record.final,ADD:visit.record.ADD}),'확정한 도수와 가공 지시서의 좌우 도수·가입도가 일치해야 합니다.');
   check(!data.pairs.some(p=>p.record.order===r.order),'이미 인도를 기록한 지시서입니다.');
   if(order.calc?.master){const m=order.calc.master;check(r.visit===m.visit&&r.front===m.front.data.size&&r.temple===m.temple.data.size,'가공 검토 당시 검안 및 실제 제품 조합을 확인하세요. 다른 부품을 사용했다면 새 규격의 검토 기록을 저장하세요.');}
   if(r.fitting){
     const fit=by(data.fittings,r.fitting);
     check(fit&&(fit.workorder_id===r.order||fit.workorder_id===null&&fit.frame===order.frame)&&!data.pairs.some(p=>p.record.fitting===r.fitting),'해당 안경의 피팅 결과를 선택하세요.');
   }
   const sale=by(data.sales,r.sale),care=by(data.cares,r.care);
   if(r.sale)check(sale&&sale.sku===order.sku&&sale.qty>0&&data.pairs.filter(p=>p.record.sale===r.sale).length<sale.qty,'판매 내역과 지시서의 테·수량을 확인하세요.');
   if(r.care)check(care&&(!sale||care.sale_date===sale.date)&&!data.pairs.some(p=>p.record.care===r.care),'해당 판매의 착용 확인 일정을 선택하세요.');
   if(sale&&!r.care)check(!data.cares.some(c=>c.sale_date===sale.date&&!data.pairs.some(p=>p.record.care===c.id)),'같은 판매일의 기존 7일 확인 일정을 먼저 연결하세요.');
 }
 function plus(day,n){const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
 // Most recent feedback for an actual combination overrides earlier feedback.
 // Do not substitute a similar model or turn a missing response into success.
 function shortlist(data,order,code){
   if(!order||!code)return '';
   const used=new Map();
   for(const p of data.pairs){
     const o=by(data.orders,p.record.order);
     if(o?.sku!==order.sku)continue;
     const key=p.record.front+' / '+p.record.temple;
     if(key.includes('기타'))continue;
     const c=by(data.cares,p.record.care);
     const events=p.checks.map(x=>({day:x.day,stage:x.record.stage,issue:x.record.issue}));
     if(c?.status==='완료'&&['편함','불편'].includes(c.comfort))events.push({day:c.done_at?new Date(c.done_at).toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'}):c.due_date,issue:c.comfort,stage:'7'});
     for(const o of data.observations||[]){
       if(o.record.kind==='adjustment'&&o.record.pair===p.id)
         events.push({day:o.day,stage:'extra',issue:o.record.result==='해소'?'조정 후 해소(장기 확인 전)':o.record.issue,adjusted:true});
     }
     for(const e of events){
       if(!used.has(key)||e.day>used.get(key).day||e.day===used.get(key).day&&e.adjusted&&!used.get(key).adjusted)used.set(key,e);
     }
   }
   const proposed=code.front+' / '+code.temple,prior=used.get(proposed);
   const good=Array.from(used).filter(([k,v])=>v.stage==='30'&&v.issue==='편함').sort((a,b)=>b[1].day.localeCompare(a[1].day));
   if(prior?.issue==='편함'&&prior.stage==='30')return '같은 제품의 '+proposed+' 조합을 먼저 시착하세요. 이전 30일 확인 때 편했습니다.';
   const advice=[];
   if(prior?.adjusted&&prior.issue.startsWith('조정 후 해소'))advice.push(proposed+' 조합은 재조정 후 해소로 기록됐습니다. 장기 착용감은 다시 확인하세요.');
   else if(prior&&prior.issue!=='편함')advice.push(proposed+' 조합에서 이전에 '+prior.issue+' 기록이 있습니다. 같은 부위를 먼저 확인하세요.');
   if(good.length)advice.push('비교 시착 · '+good[0][0]+' 조합은 같은 제품의 30일 확인 때 편했습니다.');
   return advice.join(' ');
 }
 // Compare only confirmed values recorded on two distinct delivered pairs.
 // Do not fall back to camera estimates or a single fitting-sheet measurement.
 const comparisonFields=[
   ['pdR','오른쪽 단안 PD','mm'],['pdL','왼쪽 단안 PD','mm'],
   ['hR','오른쪽 피팅 높이','mm'],['hL','왼쪽 피팅 높이','mm'],
   ['vdR','오른쪽 정점거리','mm'],['vdL','왼쪽 정점거리','mm'],
   ['panto','전경각','°'],['wrap','안면각','°']
 ];
 function legacySnapshot(r){
   return Object.fromEntries(measureFields.map(k=>{const v=['vdR','vdL','panto','wrap'].includes(k)?r.optics?.[k]:r[k];return [k,Number.isFinite(v)?v:null]}))
 }
 function compareValues(older,newer){
   const read=(v,k)=>Number.isFinite(v?.[k])?v[k]:null;
   return comparisonFields.map(([key,label,unit])=>{
     const before=read(older,key),after=read(newer,key);
     return {key,label,unit,before,after,delta:before===null||after===null?null:Math.round((after-before)*100)/100||0}
   })
 }
 function comparePairs(data,olderId,newerId){
   const older=by(data?.pairs||[],olderId),newer=by(data?.pairs||[],newerId);
   check(older&&newer&&older.id!==newer.id,'서로 다른 안경 두 벌을 선택하세요.');
   return compareValues(legacySnapshot(older.record),legacySnapshot(newer.record))
 }
 function geometryReview(f){
   const diff=(a,b)=>a===null||b===null?null:Math.round((a-b)*100)/100||0;
   return {framePD:f.A===null||f.DBL===null?null:Math.round((f.A+f.DBL)*100)/100,
     frontFace:diff(f.frontWidth,f.faceWidth),hingeTemple:diff(f.hingeGap,f.templeWidth)}
 }
 // Read only the issued workorder snapshot, never the latest mutable product catalog.
 function orderCheck(order,actual,manual){
   const c=order?.calc,s=c?.spec;
   const fields=[
     ['A','렌즈 가로 A',s?.a,actual?.A],['B','렌즈 세로 B',s?.B,actual?.B],
     ['DBL','브리지 DBL',s?.dbl,actual?.DBL],['templeLength','템플 길이',s?.temple,actual?.templeLength],
     ['ED','유효 지름 ED ('+(c?.master?(c.master.front.data.source==='manual'?'마스터 실측':'공급사 명시'):'지시서 추정')+')',c?.R?.ed,actual?.ED],
     ['pdR','우 단안 PD ('+(c?.master?'직접 확인':'지시서 계산')+')',c?.R?.pd,manual?.pdR],['pdL','좌 단안 PD ('+(c?.master?'직접 확인':'지시서 계산')+')',c?.L?.pd,manual?.pdL]
   ];
   return fields.map(([key,label,before,after])=>{
     before=Number.isFinite(before)?before:null;after=Number.isFinite(after)?after:null;
     return {key,label,before,after,delta:before===null||after===null?null:Math.round((after-before)*100)/100||0}
   })
 }
 function frameComparison(a,b){
   return frameFields.slice(0,7).map(key=>{const before=a?.[key]??null,after=b?.[key]??null;return {key,before,after,delta:before===null||after===null?null:Math.round((after-before)*100)/100||0}})
 }
 return {issue,action,result,by,request,validate,plus,sameRx,shortlist,comparePairs,compareValues,legacySnapshot,geometryReview,frameComparison,orderCheck,measureFields,frameFields,physicalActions}
})();
if(typeof module!=='undefined')module.exports=BVPair;
