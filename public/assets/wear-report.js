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
 async function quality(){
   try{
     const r=await fetch('/api/optical-visits/quality',{cache:'no-store'}),j=await r.json();
     if(!r.ok||!j.ok)throw Error();
     const rows=j.demo?[{store:'가상 매장',delivered:20,fit_linked:18,frame_measured:15,due7:17,answered7:14,due30:10,answered30:8,measured_adjustments:6,resolved:4}]:j.items;
     el('qualityState').textContent=j.demo?'가상 예시 · 실적 아님':rows.length?'전체 기간 · 유효한 동의의 기록만 집계':'아직 손님 5명 이상인 매장이 없습니다.';
     el('qualityRows').replaceChildren();
     for(const r of rows){
       const tr=node('tr','');
       for(const v of [r.store,r.delivered,pct(r.fit_linked,r.delivered),pct(r.frame_measured,r.delivered),pct(r.answered7,r.due7),pct(r.answered30,r.due30),r.measured_adjustments,pct(r.resolved,r.measured_adjustments)]){
         const td=node('td',v);td.style.padding='10px 8px';tr.append(td)
       }
       el('qualityRows').append(tr)
     }
     el('qualityTable').hidden=!rows.length
   }catch{el('qualityState').textContent='본사 계정과 DB 연결을 확인하세요.'}
 }
 async function examQuality(){
   try{
     const r=await fetch('/api/optical-visits/exam-quality',{cache:'no-store'}),j=await r.json();
     if(!r.ok||!j.ok)throw Error();
     const rows=j.demo?[{store:'가상 매장',visits:12,finalized:7,exam_only:5,attempts:160,uncertain_records:3,evidence_records:7,reviewed_records:4}]:j.items;
     el('examQualityState').textContent=j.demo?'가상 예시 · 실적 아님':rows.length?'전체 기간 · 동의 확인된 기록만 집계':'아직 손님 5명 이상인 매장이 없습니다.';
     el('examQualityRows').replaceChildren();
     for(const r of rows){const tr=node('tr','');for(const v of [r.store,r.visits,r.finalized,r.exam_only,r.attempts,r.uncertain_records,r.evidence_records,r.reviewed_records]){const td=node('td',v);td.style.padding='10px 8px';tr.append(td)}el('examQualityRows').append(tr)}
     el('examQualityTable').hidden=!rows.length;
   }catch{el('examQualityState').textContent='본사 계정과 DB 연결을 확인하세요.'}
 }
 load();quality();examQuality()
})();
