'use strict';
(()=>{
 const $=x=>document.getElementById(x), el=(tag,txt)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;return n};
 const api='/api/frame-master', sizes=['S','M','L','기타'],mat=['아세테이트','티타늄','금속','TR','기타'];
 const common=[['code','코드','text'],['label','표시 이름','text']];
 const parts=[['family','호환 그룹','text'],['size','사이즈',sizes],['source','치수 출처',[['manual','매장·본사 직접 실측'],['manufacturer','공급사 명시 규격']]],['reference','출처·실측 일자·로트','text'],['material','소재',mat]];
 const fields={front:[...common,...parts,['A','렌즈 가로 A (mm)','number'],['B','렌즈 세로 B (mm)','number'],['DBL','브리지 DBL (mm)','number'],['ED','유효경 ED (mm)','number'],['frontWidth','프런트 전체 폭 (mm)','number'],['hingeGap','경첩 간격 (mm)','number'],['faceForm','프런트 안면각 (°), 미확인 공란','optional'],['pad','코받침',['조절형','고정형']]],temple:[...common,...parts,['length','템플 길이 (mm)','number'],['shape','템플 형태',['곧음','굽힘','기타']]],combination:[...common,['brand','브랜드','text'],['model','모델명','text'],['line','제품군',['대중','디자인','아틀리에']],['front','프런트 규격','front'],['temple','템플 규격','temple']]};
 let data={fronts:[],temples:[],combinations:[]},selected=null,busy=false;
 const rows=k=>data[k==='front'?'fronts':k==='temple'?'temples':'combinations'];
 const refstr=r=>r.code+'@'+r.rev;
 const setOptions=(n,opts)=>{n.replaceChildren();for(const [v,l] of opts)n.add(new Option(l,v))};
 const source=d=>d.source==='manual'?'직접 실측':'공급사 명시';
 async function request(path,body){
  const r=await fetch(api+path,body?{method:'POST',headers:{'Content-Type':'application/json','X-BV-Master':'1'},body:JSON.stringify(body)}:{}),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'요청 실패');return j
 }
 function entry(kind,row){
  const wrap=el('div');wrap.className='master-item';const copy=el('div'),p=row.data;
  copy.append(el('strong',p.label+' · '+row.code+' / v'+row.rev));
  const detail=kind==='combination'?p.brand+' / '+p.line+' · '+p.front.code+' v'+p.front.rev+' + '+p.temple.code+' v'+p.temple.rev+(row.olderParts?' · 부품 최신 버전과 다름':'') : p.family+' · '+p.size+' · '+source(p)+' · '+(kind==='front'?p.A+' / '+p.B+' / '+p.DBL+' / ED '+p.ED+' mm':p.length+' mm');
  copy.append(el('p',detail),el('p',(p.enabled?'활성':'중지')+(kind==='combination'&&!row.available?' · 신규 사용 불가':'')));
  const edit=el('button','개정');edit.type='button';edit.className='btn small ghost';edit.onclick=()=>{$('kind').value=kind;changeKind(row.code);$('editor').scrollIntoView({behavior:'smooth'})};
  wrap.append(copy);if(!data.demo)wrap.append(edit);return wrap
 }
 function show(){
  for(const [k,id] of [['front','fronts'],['temple','temples'],['combination','combinations']]){
   $(id).replaceChildren(...rows(k).map(r=>entry(k,r)));if(!rows(k).length)$(id).append(el('p','등록된 규격이 없습니다.'));
  }
  $('comboCount').textContent=data.combinations.length+'개';
  $('posCounts').replaceChildren(...(data.posCounts||[]).map(r=>el('p',r.store+' · 연결 '+r.active+'건 / 해제 '+r.detached+'건')));if(!data.posCounts?.length)$('posCounts').append(el('p','판매 참조가 없습니다.'))
 }
 function changeKind(existing=''){
  const k=$('kind').value;
  setOptions($('existing'),[['','신규 코드'],...rows(k).map(r=>[r.code,r.code+' v'+r.rev+' · '+r.data.label])]);$('existing').value=existing;form()
 }
 function form(){
  const k=$('kind').value;selected=rows(k).find(r=>r.code===$('existing').value)||null;const saved=selected?.data||{};
  $('fields').replaceChildren();$('enabled').checked=saved.enabled??true;
  for(const [id,label,type] of fields[k]){
   const l=el('label',label);let n;
   if(Array.isArray(type)){n=el('select');setOptions(n,type.map(x=>Array.isArray(x)?x:[x,x]));n.value=saved[id]??n.value}
   else if(type==='front'||type==='temple'){n=el('select');const opts=rows(type).filter(r=>r.data.enabled).map(r=>[refstr(r),r.code+' v'+r.rev+' · '+r.data.label+' · '+r.data.family]);if(saved[id]&&!opts.some(x=>x[0]===refstr(saved[id])))opts.unshift([refstr(saved[id]),refstr(saved[id])+' · 기존 버전']);setOptions(n,[['','선택'],...opts]);n.value=saved[id]?refstr(saved[id]):''}
   else{n=el('input');n.type=type==='text'?'text':'number';n.step=type==='text'?'':'0.01';n.maxLength=100;n.value=saved[id]??'';if(id==='code'&&selected)n.readOnly=true}
   n.id='f-'+id;n.required=type!=='optional';l.append(n);$('fields').append(l)
  }
  $('feedback').textContent=selected?'기존 v'+selected.rev+' → v'+(selected.rev+1)+' 새 버전 저장':'신규 등록'
 }
 $('kind').onchange=()=>changeKind();$('existing').onchange=form;
 $('form').onsubmit=async e=>{
  e.preventDefault();if(busy)return;busy=true;$('save').disabled=true;
  const k=$('kind').value,v={expected:selected?.rev||0,enabled:$('enabled').checked};
  for(const [id,,type] of fields[k]){const s=$('f-'+id).value;v[id]=type==='front'||type==='temple'?{code:s.split('@')[0],rev:+s.split('@')[1]}:type==='number'?+s:type==='optional'?(s===''?null:+s):s.trim()}
  try{const r=await request('/'+k,v);await load();$('kind').value=k;changeKind(r.record.code);$('feedback').textContent='저장 완료 · v'+r.record.rev+' (이전 버전 보존)';}
  catch(e){$('feedback').textContent=e.message}finally{busy=false;$('save').disabled=false}
 };
 async function load(){data=await request('');show();if(data.demo){$('state').textContent='데모 모드입니다. 인증·PostgreSQL이 적용된 파일럿에서 실제 상품을 등록할 수 있습니다.';return}const me=await fetch('/api/me').then(r=>r.json());const hq=me.user?.role==='hq';$('editor').hidden=!hq;$('state').textContent=hq?'등록된 실제 규격만 사용합니다. 새 상품은 실제 시착과 장비 검증이 필요합니다.':'본사 계정만 규격을 변경할 수 있습니다.';changeKind()}
 load().catch(e=>{$('state').textContent=e.message});
})();
