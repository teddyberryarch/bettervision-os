'use strict';
// Navigate inside the existing WebView. Demo visits must not be reset by Home.
function nativeHomeScript({demo,entry}){
 const fallback=demo?'':'location.replace('+JSON.stringify(entry)+');';
 return "(()=>{if(typeof window.BVNativeHome==='function'){window.BVNativeHome();return;}"+fallback+"})();true;";
}
module.exports={nativeHomeScript};
