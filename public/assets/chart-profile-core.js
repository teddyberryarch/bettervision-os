'use strict';
// Browser-local station identity is a routing key, not a hardware attestation.
// A saved setting cannot establish physical scale or clinical accuracy.
const BVChartProfile=(()=>{
 const C=typeof module!=='undefined'?require('./chart-core'):BVChart;
 const check=(v,msg='보정 설정을 확인하세요.')=>{if(!v)throw Error(msg)};
 const keys=(v,ks)=>check(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k)));
 const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
 const device=v=>{check(typeof v==='string'&&uuid.test(v),'검안 PC 식별값을 확인하세요.');return v.toLowerCase()};
 const name=v=>{check(typeof v==='string'&&v===v.trim()&&v.length>=1&&v.length<=60&&!/[\x00-\x1f\x7f]/.test(v),'설정 이름은 1~60자로 입력하세요.');return v};
 function num(v,min,max,integer=false){check(typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max&&(!integer||Number.isInteger(v)));return v}
 function display(v){
  keys(v,['mode','width','height','dpr','screenWidth','screenHeight','x','y','viewportWidth','viewportHeight','scale','fullscreen']);
  check(['local','separate-window'].includes(v.mode)&&typeof v.fullscreen==='boolean');
  return {mode:v.mode,width:num(v.width,100,32768,true),height:num(v.height,100,32768,true),dpr:num(v.dpr,.5,8),screenWidth:num(v.screenWidth,100,32768,true),screenHeight:num(v.screenHeight,100,32768,true),x:num(v.x,-100000,100000,true),y:num(v.y,-100000,100000,true),viewportWidth:num(v.viewportWidth,1,32768),viewportHeight:num(v.viewportHeight,1,32768),scale:num(v.scale,.1,10),fullscreen:v.fullscreen};
 }
 function setting(v){keys(v,['name','display','calibration']);const d=display(v.display),c=C.calibration(v.calibration);check(d.dpr===c.dpr,'저장할 화면의 배율과 실측 보정을 확인하세요.');return {name:name(v.name),display:d,calibration:c}}
 function matches(a,b){try{return JSON.stringify(display(a))===JSON.stringify(display(b))}catch{return false}}
 return {device,name,display,setting,matches,maxProfiles:20};
})();
if(typeof module!=='undefined')module.exports=BVChartProfile;
