// BV-CHART-1: experimental optical geometry and response recording.
// Not a certified visual acuity chart, clinical threshold, or diagnosis.
'use strict';
const BVChart=(()=>{
 const format='BV-CHART-1',format2='BV-CHART-2',strategy='BV-CHART-DEMO-1',maxTrials=40,maxRuns=12,refPx=200;
 const directions=['right','down-right','down','down-left','left','up-left','up','up-right'];
 const chartTypes=['E','C'];
 const minLevel=-3,maxLevel=13; // nominal logMAR tenths, geometry only
 const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
 const check=(v,m='시표 기록의 입력을 확인하세요.')=>{if(!v)throw Error(m)};
 const keys=(v,ks)=>check(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k)));
 function num(v,min,max){check(typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max);return v}
 function int(v,min,max){check(Number.isInteger(v));return num(v,min,max)}
 const round=(x,n=1000000)=>Math.round(x*n)/n;
 function validStep(s){return typeof s==='string'&&/^(?:unaided-[RL]|habitual-[RL]|corrected-[RLB]|near-va-B)$/.test(s)}
 function dirs(type){check(chartTypes.includes(type));return type==='E'?['right','down','left','up']:directions.slice()}
 function calibration(v){
  keys(v,['widthMm','heightMm','distanceCm','dpr','luminance']);
  const widthMm=num(v.widthMm,15,200),heightMm=num(v.heightMm,15,200);
  const distanceCm=num(v.distanceCm,10,1000),dpr=num(v.dpr,0.5,8),luminance=v.luminance===null?null:num(v.luminance,1,10000);
  return {widthMm,heightMm,distanceCm,dpr,luminance}
 }
 function target(cal,level){
  const c=calibration(cal);int(level,minLevel,maxLevel);
  const logmar=level/10,angle=5*Math.pow(10,logmar)*Math.PI/(180*60);
  const heightMm=2*c.distanceCm*10*Math.tan(angle/2);
  const widthCss=heightMm*refPx/c.widthMm,heightCss=heightMm*refPx/c.heightMm;
  const bitmapW=Math.round(widthCss*c.dpr),bitmapH=Math.round(heightCss*c.dpr);
  // Engineering display safety margin (not ISO certification or clinical threshold).
  const renderable=bitmapW>=15&&bitmapH>=15&&bitmapW<=8192&&bitmapH<=8192&&widthCss<=4096&&heightCss<=4096;
  return {level,logmar,nominalDecimal:round(Math.pow(10,-logmar)),heightMm:round(heightMm),widthCss:round(widthCss),heightCss:round(heightCss),bitmapW,bitmapH,angleMin:round(5*Math.pow(10,logmar)),renderable}
 }
 // Engineering display limits only: no clinical acuity or refraction judgement.
 function renderableLevels(cal,width,height){
  calibration(cal);check(Number.isFinite(width)&&Number.isFinite(height)&&width>0&&height>0,'시표 표시 영역을 확인하세요.');
  return Array.from({length:maxLevel-minLevel+1},(_,i)=>minLevel+i).filter(level=>{const t=target(cal,level);return t.renderable&&t.widthCss<=width-4&&t.heightCss<=height-4});
 }
 function trial(v,c,type){
  keys(v,['n','level','direction','response','elapsedMs']);
  const n=int(v.n,1,maxTrials),level=int(v.level,minLevel,maxLevel),elapsedMs=int(v.elapsedMs,0,86400000);
  check(dirs(type).includes(v.direction)&&[...dirs(type),'unsure'].includes(v.response));
  check(target(c,level).renderable,'이 시표 크기는 화면 해상도 범위를 벗어났습니다.');
  return {n,level,direction:v.direction,response:v.response,elapsedMs}
 }
 function normalize(v){
  const remote=v.format===format2;keys(v,['format','strategy','id','step','type','calibration','trials','ended',...(remote?['display']:[])]);
  check((v.format===format||remote)&&v.strategy===strategy&&typeof v.id==='string'&&uuid.test(v.id)&&validStep(v.step)&&chartTypes.includes(v.type));
  const c=calibration(v.calibration);
  check(Array.isArray(v.trials)&&v.trials.length>0&&v.trials.length<=maxTrials&&['completed','operator-stop','display-changed'].includes(v.ended));
  let last=-1;
  const trials=v.trials.map((x,i)=>{const t=trial(x,c,v.type);check(t.n===i+1&&t.elapsedMs>=last,'시표 시도 기록 순서를 확인하세요.');last=t.elapsedMs;return t});
  let display=null;if(remote){keys(v.display,['mode','width','height','screenWidth','screenHeight']);check(v.display.mode==='separate-window');display={mode:v.display.mode,width:int(v.display.width,100,32768),height:int(v.display.height,100,32768),screenWidth:int(v.display.screenWidth,100,32768),screenHeight:int(v.display.screenHeight,100,32768)};check(trials.every(t=>{const g=target(c,t.level);return g.widthCss<=display.width-4&&g.heightCss<=display.height-4}),'환자 화면 내 표시 크기를 확인하세요.')}
  return {format:v.format,strategy,id:v.id.toLowerCase(),step:v.step,type:v.type,calibration:c,trials,ended:v.ended,...(display?{display}:{})}
 }
 function summary(trials){
  const map=new Map();let correct=0,unsure=0;
  for(const t of trials){
   if(!map.has(t.level))map.set(t.level,{level:t.level,n:0,correct:0,incorrect:0,unsure:0});
   const row=map.get(t.level);row.n++;
   if(t.response===t.direction){row.correct++;correct++}
   else if(t.response==='unsure'){row.unsure++;unsure++}
   else row.incorrect++;
  }
  return {n:trials.length,correct,unsure,levels:[...map.values()].sort((a,b)=>b.level-a.level)}
 }
 // Experimental presentation controller only: 5 responses at the same size,
 // then offer a different nominal target size. No acuity threshold or Rx output.
 function suggestion(trials,level){
  int(level,minLevel,maxLevel);
  if(trials.length>=maxTrials)return {kind:'stop',level:null,reason:'최대 시도 수에 도달했습니다.'};
  const block=[];
  for(let i=trials.length-1;i>=0&&trials[i].level===level&&block.length<5;i--)block.unshift(trials[i]);
  if(block.length<5)return {kind:'collect',level,reason:'현재 크기에서 추가 응답 수집 ('+block.length+'/5)'};
  const n=block.filter(t=>t.response===t.direction).length;
  if(n>=4&&level>minLevel)return {kind:'offer-smaller',level:level-1,reason:'가상 분기: 최근 5개 중 '+n+'개 일치. 한 단계 작은 명목 크기 제시 후보.'};
  if(n<=2&&level<maxLevel)return {kind:'offer-larger',level:level+1,reason:'가상 분기: 최근 5개 중 '+n+'개 일치. 한 단계 큰 명목 크기 제시 후보.'};
  return {kind:'repeat',level,reason:'가상 분기: 현재 크기 유지 또는 검사자가 종료 판단.'}
 }
 return {format,format2,strategy,maxTrials,maxRuns,refPx,minLevel,maxLevel,dirs,chartTypes,validStep,calibration,target,renderableLevels,normalize,trial,summary,suggestion}
})();
if(typeof module!=='undefined')module.exports=BVChart;

