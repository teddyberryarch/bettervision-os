'use strict';
// Live containers open their own independent app scope; legacy OS tools remain explicit.
const customerRoutes=new Set(['/apps/customer/','/apps/customer/scan.html','/mobile.html','/customer-chart.html','/customer-access.html','/activate-account.html','/scan.html']);
const staffRoutes=new Set(['/apps/store/','/apps/store/scan.html','/apps/exam/','/apps/exam/exam.html','/apps/exam/chart.html','/apps/exam/chart-display.html','/apps/exam/scan.html','/mobile.html','/profile.html','/measure.html','/scan.html','/exam.html','/master-order.html','/workorder.html','/fit.html','/eyewear.html','/customer-enrollment.html','/store.html','/pos-connector.html','/flow.html','/counter.html','/quote.html','/login.html','/activate-account.html','/chart.html','/chart-display.html','/frames.html','/rx.html','/equipment.html','/catalog.html']);
function nativeHomePath(role){if(role!=='customer'&&role!=='store')throw Error('Unknown native app role');return '/apps/'+role+'/'}
function nativeAllowedPath(role,path){return role==='customer'?customerRoutes.has(path):role==='store'?staffRoutes.has(path):false}
// Home within our document preserves its state; Home from another scope returns
// to the container's own role. An active web task may refuse to leave.
function nativeHomeScript({demo,entry,role,resume=false}){
 const homePath=nativeHomePath(role);
 const url=resume?entry+(entry.includes('?')?'&':'?')+'resume=1':entry;
 const same=demo?'true':'location.pathname==='+JSON.stringify(homePath);
 const fallback=demo?'':'location.replace('+JSON.stringify(url)+');';
 return "(()=>{if(typeof window.BVNativeHome==='function'){const ok=window.BVNativeHome();if("+same+"||ok===false)return;}"+fallback+"})();true;";
}
module.exports={nativeHomePath,nativeAllowedPath,nativeHomeScript};
