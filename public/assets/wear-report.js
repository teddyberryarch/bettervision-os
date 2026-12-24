'use strict';
(()=>{
 const el=id=>document.getElementById(id);
 const node=(tag,v)=>{const n=document.createElement(tag);n.textContent=v;return n};
 const pct=(n,m)=>n==null||!m?'—':Math.round(n*100/m)+'% ('+n+'/'+m+')';
 function draw(rows){
   const table=el('wearRows');table.replaceChildren();
   for(const r of rows){
     const row=node('tr','');
     for(const value of [r.sku,r.front+' / '+r.temple,r.delivered,pct(r.responses,r.delivered),pct(r.issues,r.responses),pct(r.adjustments,r.responses),pct(r.comfortable30,r.replies30)]){
       const td=node('td',value);td.style.padding='10px 8px';row.append(td)
     }
     table.append(row)
   }
   el('wearTable').hidden=!rows.length
 }
 function demo(){
   el('wearState').textContent='가상 예시 · 비율 계산을 보여주는 숫자입니다. 실제 매장 실적과 무관합니다.';
   draw([{sku:'CL-M',front:'M',temple:'L',delivered:18,responses:15,issues:3,adjustments:2,replies30:10,comfortable30:9},
         {sku:'CL-M',front:'M',temple:'M',delivered:14,responses:10,issues:4,adjustments:3,replies30:4,comfortable30:null}])
 }
 async function load(){
   try{
     const r=await fetch('/api/optical-visits/outcomes',{cache:'no-store'}),j=await r.json();
     if(j.demo){demo();return}
     if(!r.ok||!j.ok){
       throw Error()
     }
     el('wearState').textContent=j.items.length?'전체 기간 · 동의가 유효한 안경만 집계합니다.':'아직 손님 5명 이상인 조합이 없습니다.';
     draw(j.items)
   }catch{el('wearState').textContent='본사 계정과 DB 연결 상태를 확인하세요.'}
 }
 load()
})();
