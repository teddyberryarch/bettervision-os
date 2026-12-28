// Small upgrades mounted inside the existing exam.html step flow.
// No patient data sent, no generated clinical findings or automatic prescriptions.
'use strict';
const BVExamAssist=(()=>{
 const I=typeof module!=='undefined'?require('./instrument-core'):BVInstrument;
 const E=typeof module!=='undefined'?require('./exam-core'):BVExam;
 function importPlan(text,kind,source){return I.parse(text,kind,source,E.rx)}
 function chosen(plan,selected){
  if(!plan||!selected||!Array.isArray(plan.readings))throw Error('원본을 먼저 확인하세요.');
  const out={};for(const eye of ['R','L']){const row=selected[eye];if(row==null||row==='')continue;const r=plan.readings.find(x=>x.eye===eye&&x.row===Number(row));if(!r)throw Error('좌우 및 검사 회차를 확인하세요.');out[eye]={row:r.row,reading:r.reading,rx:{...r.rx}}}
  if(!Object.keys(out).length)throw Error('확인하여 입력할 좌우 원본을 선택하세요.');return out
 }
 const fields=['S','C','A'];
 function displayRx(rx){return rx?fields.map(f=>rx[f]===''||rx[f]==null?'—':rx[f]).join(' / '):'미기록'}
 function mount({root,step,state,onSkip,chartPath,detailPath,inlineChart}){
  root.replaceChildren();root.hidden=true;let active=step;
  const n=(tag,t)=>{const v=document.createElement(tag);if(t!==undefined)v.textContent=t;return v};
  const button=(t,fn,primary=false)=>{const b=n('button',t);b.type='button';b.className='btn small'+(primary?'':' ghost');b.onclick=fn;return b};
  const row=()=>{const v=n('div');v.className='exam-assist-row';return v};
  const msg=n('output');msg.setAttribute('role','status');msg.className='exam-assist-msg';
  const show=(title,desc)=>{root.hidden=false;root.append(n('strong',title),n('p',desc))};
  if(['lensmeter','objective'].includes(step)){
   const kind=step==='lensmeter'?'lensmeter':'autoref',prefix=step==='lensmeter'?'lm':'obj';
   show('장비값 가져오기','출력 파일 또는 텍스트를 불러오면 숫자를 다시 타이핑할 필요가 없습니다. 실제 장비의 좌우·부호·축을 대조한 후 적용하세요.');
   const panel=n('details'),summary=n('summary','파일 / 장비 출력 붙여넣기');panel.append(summary);root.append(panel);
   const input=n('input');input.type='file';input.accept='.csv,.txt,.tsv,text/csv,text/plain';input.setAttribute('aria-label','장비 출력 파일');input.id='assistFile';panel.append(input);
   const text=n('textarea');text.rows=3;text.maxLength=16384;text.id='assistText';text.placeholder='EYE,SPH,CYL,AXIS\nOD,-1.25,-0.50,90\nOS,-1.00,0,';text.setAttribute('aria-label','장비 출력 텍스트');panel.append(text);
   const source=n('select');source.id='assistSource';source.setAttribute('aria-label','텍스트 출처');source.append(new Option('장비 출력 붙여넣기','clipboard'),new Option('OCR 추출 후보·원본 대조','ocr'));panel.append(source);
   const preview=n('div');preview.id='assistPreview';const verify=n('input');verify.type='checkbox';verify.id='assistVerify';const label=n('label');label.className='chk';label.append(verify,n('span','선택한 원본의 고객·좌우·부호·축과 표시값을 대조했습니다.'));
   let plan=null,selection={};const apply=button('확인한 값만 입력란 채우기',()=>{
    if(!verify.checked||!plan)return;try{
     const selected=chosen(plan,Object.fromEntries(Object.entries(selection).map(([k,v])=>[k,v.value])));
     if((state().importHistory||[]).length>=6)throw Error('한 방문의 장비 출력 가져오기는 6회까지입니다. 기존 원본을 확인하세요.');
     for(const [eye,v] of Object.entries(selected))for(const f of fields){const dest=document.getElementById(prefix+'_'+eye+'_'+f);if(!dest)throw Error('검사 화면이 변경되었습니다.');}
     const overwritten=Object.entries(selected).some(([eye,v])=>fields.some(f=>{const dest=document.getElementById(prefix+'_'+eye+'_'+f);return dest.value!==''&&dest.value!==String(v.rx[f]??'')}));
     if(overwritten&&!confirm('선택한 장비값으로 현재 입력란의 기존 값을 변경할까요?'))return;
     for(const [eye,v] of Object.entries(selected))for(const f of fields)document.getElementById(prefix+'_'+eye+'_'+f).value=v.rx[f]??'';
     state().importHistory=state().importHistory||[];state().importHistory.push({kind:plan.kind,source:plan.source,readings:plan.readings,selected:Object.fromEntries(Object.entries(selected).map(([k,v])=>[k,v.row]))});
     if(step==='objective'){const method=document.getElementById('objectiveMethod');if(method&&!method.value)method.value='autoref'}
     state().assistOrigins=state().assistOrigins||{};state().assistOrigins[step]={source:plan.source,selected};
     msg.textContent='확인한 '+Object.keys(selected).length+'개 눈의 값이 입력되었습니다. 기존 도수 기록 화면에서 한 번 더 확인한 후 다음으로 진행하세요.';panel.open=false;verify.checked=false;apply.disabled=true;plan=null;preview.replaceChildren();preview.hidden=true;label.hidden=true;
    }catch(e){msg.textContent=e.message}
   },true);apply.id='assistApply';apply.disabled=true;
   label.hidden=true;preview.hidden=true;verify.onchange=()=>apply.disabled=!verify.checked||!plan;
   function reset(){plan=null;selection={};preview.replaceChildren();preview.hidden=true;label.hidden=true;verify.checked=false;apply.disabled=true}
   function parse(raw,src){reset();try{plan=importPlan(raw,kind,src);preview.hidden=false;preview.append(n('p','원본 '+plan.readings.length+'행 · 각 눈의 정확한 회차를 선택하세요. 여러 측정값을 자동 평균하지 않습니다.'));for(const eye of ['R','L']){const values=plan.readings.filter(x=>x.eye===eye),l=n('label',eye==='R'?'우안 OD':'좌안 OS'),sel=n('select');sel.id='assist'+eye;sel.append(new Option('이 눈은 변경하지 않음',''));for(const v of values)sel.append(new Option('회차 '+v.reading+'  ·  '+displayRx(v.rx),v.row));if(values.length===1)sel.value=String(values[0].row);sel.onchange=()=>{verify.checked=false;apply.disabled=true};selection[eye]=sel;l.append(sel);preview.append(l)}label.hidden=false;msg.textContent='아직 입력하지 않았습니다. 원본을 대조하고 적용하세요.'}catch(e){msg.textContent=e.message}}
   panel.append(button('출력값 미리보기',()=>parse(text.value,source.value)),preview,label,apply);
   text.oninput=reset;source.onchange=reset;input.onchange=async()=>{const f=input.files[0];reset();if(!f)return;if(f.size>I.maxBytes){msg.textContent='장비 출력 파일 크기를 확인하세요.';return}try{const raw=await f.text();if(!root.contains(input)||active!==step)return;text.value=raw;parse(raw,'file')}catch(e){msg.textContent=e.message}};
   if(state().sample){panel.append(button('가상 장비 출력 예시',()=>{text.value='EYE,SPH,CYL,AXIS\nOD,-1.25,-0.50,90\nOS,-1.00,0,';parse(text.value,'clipboard');msg.textContent='가상 예시입니다. 실제 고객 검사로 저장할 수 없습니다.'}))}
   const prev=state().assistOrigins?.[step];if(prev)root.append(n('p','앞서 '+I.sources[prev.source]+'에서 대조한 값이 있습니다. 현재 입력란이 실제 원본과 일치하는지 확인하세요.'));
   root.append(msg,n('p','확인한 구조화 장비 원본은 검안 기록에 함께 저장할 수 있습니다. 직접 포트 수신과 실제 제조사별 연동은 추가 검증이 필요합니다.'));
  }else if(step==='va'&&!inlineChart){
   show('시표로 검사','시표 화면을 별도 창에서 열 수 있습니다. 검사 거리와 실제 화면 크기를 확인하세요. 실제 시력은 아래 기존 입력란에 검사자가 기록합니다.');
   root.append(button('디지털 시표 열기',()=>window.open(chartPath,'_blank','noopener')));
  }else if(step==='subjective'){
   show('타각값을 참고해 자각검사','타각 결과는 시작점 참고입니다. 실제 제시 조건 및 환자 응답을 확인한 후 최종 자각 결과를 아래 입력란에 기록하세요.');
   const obj=state().obj;root.append(n('p','우안 '+displayRx(obj.R)+'  ·  좌안 '+displayRx(obj.L)));
   const controls=row();controls.append(n('span','입력값 미세 조정 (실제 렌즈값 확인)'));
   for(const eye of ['R','L']){
    const r=row();r.append(n('strong',eye==='R'?'우안':'좌안'));
    for(const [field,delta,title] of [['S',.25,'SPH'],['C',.25,'CYL'],['A',1,'AXIS']]){
     for(const dir of [-1,1])r.append(button(title+' '+(dir<0?'−':'+')+delta,()=>{
      const i=document.getElementById('subj_'+eye+'_'+field),raw=i?.value.trim();if(!raw||!Number.isFinite(+raw)){msg.textContent='먼저 실제 계기값을 입력하세요.';return}
      const v=Math.round((+raw+delta*dir)*1000)/1000;if(field==='A'&&(v<0||v>180)||field==='S'&&Math.abs(v)>25||field==='C'&&Math.abs(v)>8){msg.textContent='입력 범위를 확인하세요.';return}
      i.value=String(v);msg.textContent='화면 기록값만 변경했습니다. 실제 렌즈가 자동으로 변경되지 않습니다.';
     }))
    }controls.append(r);
   }
   const d=n('details');d.append(n('summary','세부 도수 입력 도구'),controls,msg);root.append(d);
   const link=n('a',detailPath.includes('demo=1')?'상세 비교·반복 응답 시연':'상세 비교·반복 응답 기록');link.href=detailPath;link.target='_blank';link.rel='noopener';link.className='btn small ghost';if(state().sample)root.append(link,n('p','가상 상세 비교 연습입니다. 현재 검안 결과가 자동 이전되지는 않습니다.'));
  }else if(step==='binocular'){
   show('필요한 양안검사만 실시','추가 검사 필요 여부를 안경사가 판단하세요. 검사하지 않은 수치를 0으로 입력하지 않습니다.');
   root.append(button('이번 검사는 해당 없음 · 다음',()=>{if(['b_pD','b_pN'].some(id=>document.getElementById(id)?.value.trim())){msg.textContent='이미 입력된 측정값이 있습니다. 확인 후 다음으로 진행하세요.';return}if(confirm('이번 방문에서 양안 추가검사를 실시하지 않는다는 검사자 판단을 기록하고 다음으로 진행할까요?'))onSkip()},true),msg);
  }
  if(inlineChart&&['va','subjective','add'].includes(step))inlineChart(root);
 }
 return {importPlan,chosen,mount}
})();
if(typeof module!=='undefined')module.exports=BVExamAssist;
