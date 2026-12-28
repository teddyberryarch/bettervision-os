'use strict';
const BVObservationUI=(()=>{
 const $=id=>document.getElementById(id), val=id=>$(id).value;
 const fieldNames={pdR:'오른쪽 단안 PD',pdL:'왼쪽 단안 PD',hR:'오른쪽 피팅 높이',hL:'왼쪽 피팅 높이',vdR:'오른쪽 정점거리',vdL:'왼쪽 정점거리',panto:'전경각 (°)',wrap:'안면각 (°)',A:'렌즈 가로 A',B:'렌즈 세로 B',DBL:'브리지 DBL',ED:'유효 지름 ED',frontWidth:'프런트 전체 폭',hingeGap:'경첩 간격',templeLength:'템플 길이',faceWidth:'얼굴 폭',templeWidth:'관자놀이 폭'};
 const label=k=>fieldNames[k]+(['panto','wrap'].includes(k)?'':' (mm)');
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n};
 function input(parent,id,text,opts=null){
   const l=el('label',text),n=el(opts?'select':'input');n.id=id;
   if(opts){n.add(new Option('선택',''));for(const x of opts)n.add(Array.isArray(x)?new Option(x[1],x[0]):new Option(x,x))}
   else {n.autocomplete='off';n.inputMode='decimal'}
   l.append(n);parent.append(l);return n
 }
 function fields(parent,title,keys,prefix){
   const h=el('div');h.className='part';h.append(el('h3',title));const g=el('div');g.className='gridP two';
   for(const k of keys)input(g,prefix+k,label(k));h.append(g);parent.append(h)
 }
 function form(kind,data,selected){
   const target=$('obsForm');target.replaceChildren();
   const titles={external:'기존 외부 안경 등록',frame:'프레임 실측 등록',adjustment:'재조정 전후 실측'};
   $('obsTitle').textContent=titles[kind];
   $('obsHelp').textContent=kind==='external'?'매장에 가져온 안경을 구분해 등록합니다. 구매나 검안 기록을 만들지 않습니다. 객관적으로 측정한 값만 입력하세요.':kind==='frame'?'실제 안경테와 착용자의 치수를 직접 측정해 입력하세요. 기하 차이는 참고값이며 적합도 판정·가공 지시가 아닙니다.':'동일 안경을 같은 방법으로 조정 전과 후에 재어 비교하세요. 조정 직후의 결과를 기록하며 장기 착용감은 별도 확인합니다.';
   if(kind==='external'){
     const n=input(target,'obsLabel','안경 구분 이름');n.inputMode='text';n.maxLength=60;n.placeholder='예: 기존 검정 뿔테';
     fields(target,'착용 실측',BVPair.measureFields,'obsV');
     fields(target,'프레임 실측 (선택)',BVPair.frameFields,'obsF')
   }else{
     const n=input(target,'obsPair','인도한 안경',data.pairs.map(p=>[p.id,'#'+p.id+' · '+p.day+' · '+(BVPair.by(data.orders,p.record.order)?.frame||'안경')]));
     if(data.pairs.some(p=>p.id===selected))n.value=selected;
     if(kind==='frame')fields(target,'프레임·얼굴 실측',BVPair.frameFields,'obsF');
     else{
       const grid=el('div');grid.className='gridP';
       input(grid,'obsIssue','불편 항목',BVPair.issue.filter(x=>x!=='편함'));input(grid,'obsAction','물리적 조치',BVPair.physicalActions);
       input(grid,'obsResult','조정 직후 결과',BVPair.result.filter(x=>x!=='해당 없음'));target.append(grid);
       fields(target,'조정 전',BVPair.measureFields,'obsB');fields(target,'조정 후',BVPair.measureFields,'obsA')
     }
   }
 }
 function num(s){s=s.trim().replace(/−/g,'-');return s===''?null:/^[+-]?\d+(?:\.\d{1,2})?$/.test(s)?+s:NaN}
 const take=(keys,prefix)=>Object.fromEntries(keys.map(k=>[k,num(val(prefix+k))]));
 function read(kind){
   const method='manual';
   if(kind==='external')return {kind,method,label:val('obsLabel').trim(),values:take(BVPair.measureFields,'obsV'),frame:take(BVPair.frameFields,'obsF')};
   const pair=+val('obsPair')||null;
   if(kind==='frame')return {kind,method,pair,frame:take(BVPair.frameFields,'obsF')};
   return {kind,method,pair,issue:val('obsIssue'),action:val('obsAction'),result:val('obsResult'),before:take(BVPair.measureFields,'obsB'),after:take(BVPair.measureFields,'obsA')}
 }
 function values(v){return Object.entries(v).filter(([,n])=>n!==null).map(([k,n])=>label(k)+' '+n).join(' · ')}
 const fnum=n=>n===null?'—':n.toFixed(2);
 function geometry(f){
   const g=BVPair.geometryReview(f),notes=[];
   if(g.framePD!==null)notes.push('기하 중심거리 A+DBL: '+g.framePD+' mm');
   if(g.frontFace!==null)notes.push('프런트 폭 − 얼굴 폭: '+g.frontFace+' mm');
   if(g.hingeTemple!==null)notes.push('경첩 간격 − 관자놀이 폭: '+g.hingeTemple+' mm');
   return [values(f),...notes].filter(Boolean).join('\n')
 }
 function info(r){
   if(r.kind==='external')return ['외부 안경 · '+r.label,values(r.values),geometry(r.frame)].filter(Boolean).join('\n');
   if(r.kind==='frame')return ['안경 #'+r.pair+' · 프레임 실측',geometry(r.frame)].filter(Boolean).join('\n');
   const diff=BVPair.compareValues(r.before,r.after).filter(x=>x.delta!==null).map(x=>x.label+' '+fnum(x.before)+' → '+fnum(x.after)+' '+x.unit+' (차이 '+(x.delta>0?'+':'')+fnum(x.delta)+')');
   return ['안경 #'+r.pair+' · '+r.issue+' · '+r.action+' · '+r.result,'조정 전: '+values(r.before),'조정 후: '+values(r.after),...diff].join('\n')
 }
 function history(data){
   $('addFrame').disabled=$('addAdjustment').disabled=!data.pairs.length;
   const rows=data.observations||[];const list=$('obsHistoryList');list.replaceChildren();$('obsHistory').hidden=!rows.length;
   for(const x of rows){
     const n=el('div');n.className='part';n.append(el('h3',x.day+' · #'+x.id));const v=el('div',info(x.record));v.className='values';n.append(v);list.append(n)
   }
 }
 function frameFor(data,pairId){
   return (data.observations||[]).filter(x=>x.record.kind==='frame'&&x.record.pair===pairId).sort((a,b)=>b.id-a.id)[0]?.record.frame||null
 }
 function drawRows(body,rows,labelFn){
   body.replaceChildren();
   for(const r of rows){
     const tr=el('tr');
     for(const v of [labelFn(r),fnum(r.before),fnum(r.after),(r.delta>0?'+':'')+fnum(r.delta)])tr.append(el('td',v));
     body.append(tr)
   }
 }
 return {form,read,info,history,frameFor,drawRows,fieldNames}
})();
