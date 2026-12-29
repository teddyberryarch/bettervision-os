'use strict';
// Navigate inside the existing WebView. Demo visits must not be reset by Home.
function nativeHomeScript({demo,entry,resume=false}){
 const url=resume?entry+(entry.includes('?')?'&':'?')+'resume=1':entry;
 const fallback=demo?'':'location.replace('+JSON.stringify(url)+');';
 return "(()=>{if(typeof window.BVNativeHome==='function'){window.BVNativeHome();return;}"+fallback+"})();true;";
}
module.exports={nativeHomeScript};
