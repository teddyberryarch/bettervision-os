'use strict';
const BVBasicDetailUI=(()=>{
 const D=BVBasicDetail,J=BVDecision,Q=BVEvidence,E=BVExam;
 const by=id=>document.getElementById(id),n=(tag,text)=>{const a=document.createElement(tag);if(text!==undefined)a.textContent=text;return a};
 const btn=(text,fn)=>{const a=n('button',text);a.type='button';a.className='btn small ghost';a.onclick=fn;return a};
 const row=()=>{const x=n('div');x.className='exam-assist-row';return x};
 const label=(title,node)=>{const l=n('label',title);l.append(node);return l};
 function select(id,options,prompt='선택'){const a=n('select');a.id=id;a.append(new Option(prompt,''),...Object.entries(options).map(([k,v])=>new Option(v,k)));return a}
 function number(id,placeholder='실측값'){const a=n('input');a.type='number';a.step='any';a.id=id;a.placeholder=placeholder;a.style.cssText='width:100%;box-sizing:border-box;padding:8px;border:1px solid var(--line);border-radius:8px;font:inherit';return a}
 function numeric(a,nullable=false){const raw=a.value.trim();if(!raw){if(nullable)return null;throw Error('실제 제시 값과 검사 거리를 입력하세요.')}const v=Number(raw);if(!Number.isFinite(v))throw Error('수치를 확인하세요.');return v}
 const display=r=>r?[r.S,r.C,r.A??'—'].join(' / '):'—';
 function history(root,v,update,filter=null){
  root.replaceChildren();const rows=filter?v.trials.filter(t=>filter.includes(t.kind)):v.trials;
  for(const a of rows.slice(-8).reverse())root.append(n('p',D.kinds[a.kind]+' · '+E.sides[a.eye]+' · '+display(a.a)+(a.b?' ↔ '+display(a.b):'')+' · '+D.responses[a.response]+' · '+a.distanceCm+' cm'));
  const seen=new Set(v.review.map(x=>x.id));
  for(const g of D.analyze(v.trials).filter(x=>!filter||filter.includes(x.kind))){
   const line=n('div');line.style.cssText='border-top:1px solid var(--line);padding:8px 0';line.append(n('strong',D.kinds[g.kind]+' · '+E.sides[g.eye]+' · '+g.count+'회'),n('p',g.decision.note));
   if(g.issue){if(seen.has(g.id))line.append(n('p','검사자 근거 검토 기록됨'));else if(update){const why=select('review-'+g.id,Q.reasonLabels,'검토 근거');line.append(why,btn('근거 확인 완료',()=>{if(!why.value)return;update(D.normalize({...v,review:[...v.review,{id:g.id,reason:why.value}]}))}))}}
   root.append(line)
  }
 }
 function mountComparison(root,stage,s){
  const allowed=stage==='subjective'?['sphere','jcc-axis','jcc-power','duochrome']:['balance'];
  const panel=n('details');panel.id='basicComparison';panel.append(n('summary',stage==='subjective'?'필요시 상세 비교 · 환자 응답':'필요시 양안균형 비교'));
  const kind=select('cmpKind',Object.fromEntries(allowed.map(k=>[k,D.kinds[k]])));kind.value=allowed[0];
  const eye=select('cmpEye',stage==='subjective'?{R:'우안',L:'좌안'}:{B:'양안'});eye.value=stage==='subjective'?'R':'B';
  const instrument=select('cmpInstrument',J.instruments),target=select('cmpTarget',J.targets),method=select('cmpMethod',J.methods[kind.value]),distance=number('cmpDistance','cm'),aVA=number('cmpAcuityA','선택'),bVA=number('cmpAcuityB','선택');
  const fields=side=>['S','C','A'].map(k=>number('cmp'+side+k,k));
  const A=fields('A'),B=fields('B');
  const al=n('div'),bl=n('div'),bva=label('두 번째 시력 (선택)',bVA);
  const lens=(root,title,x)=>{root.append(n('strong',title));const grid=row();for(const [i,k] of ['S','C','A'].entries()){const item=label(k,x[i]);item.style.flex='1 1 85px';grid.append(item)}root.append(grid)};
  lens(al,stage==='binocular'?'우안 조건 A':'첫 번째 조건 A',A);lens(bl,stage==='binocular'?'좌안 조건 B':'두 번째 조건 B',B);
  const msg=n('output');msg.id='cmpMsg';const hist=n('div');hist.id='cmpHistory';const answers=row();
  function persist(v){s.detail=v;history(hist,v,persist,allowed)}
  function extract(list){const C=numeric(list[1]);return E.rx({S:numeric(list[0]),C,A:numeric(list[2],C===0)})}
  function setLens(list,d){if(!d){list.forEach(x=>x.value='');return}for(const [i,k] of ['S','C','A'].entries())list[i].value=d[k]??''}
  function current(eye){if(stage==='subjective')return Object.fromEntries(['S','C','A'].map(k=>[k,by('subj_'+eye+'_'+k)?.value??'']));return s.subj[eye]}
  function capture(response){try{
   if(s!==S||cur()!==stage)throw Error('검사 단계가 변경되었습니다.');
   const t=D.trial({id:crypto.randomUUID(),kind:kind.value,eye:eye.value,a:extract(A),b:kind.value==='duochrome'?null:extract(B),response,method:method.value,instrument:instrument.value,target:target.value,distanceCm:numeric(distance),acuityA:numeric(aVA,true),acuityB:kind.value==='duochrome'?null:numeric(bVA,true)});
   persist(D.append(s.detail,t));const check=by('check_'+D.requiredCheck[t.kind]);if(check&&check.value!=='deferred'){check.value='performed';s.checks[D.requiredCheck[t.kind]]='performed'}msg.textContent='실제 응답 '+D.responses[response]+' 기록됨. 아래 최종 자각 도수는 변경하지 않았습니다.';
  }catch(e){msg.textContent=e.message}}
  function rebuild(){
   method.replaceChildren(new Option('선택',''),...Object.entries(J.methods[kind.value]).map(([k,v])=>new Option(v,k)));bl.hidden=bva.hidden=kind.value==='duochrome';answers.replaceChildren();
   for(const key of kind.value==='duochrome'?['red','green','balanced','unsure']:['first','second','same','unsure']){const a=btn(D.responses[key],()=>capture(key));a.dataset.compareResponse=key;answers.append(a)}
  }
  kind.onchange=rebuild;rebuild();
  const controls=row();for(const [text,e] of [['검사',kind],['눈',eye],['방법',method],['장비',instrument],['시표',target],['실제 검사 거리(cm)',distance]]){const l=label(text,e);l.style.flex='1 1 120px';controls.append(l)}
  const reuse=btn('현재 자각 입력값 가져오기',()=>{setLens(A,current(eye.value==='B'?'R':eye.value));if(eye.value==='B')setLens(B,current('L'));msg.textContent='기록값을 조건 후보로 복사했습니다. 실제 제시한 계기값을 확인하세요.'});reuse.id='cmpUseRx';
  const fromLast=btn('직전 기록 조건 재사용',()=>{const t=s.detail.trials.filter(x=>x.kind===kind.value&&x.eye===eye.value).at(-1);if(!t){msg.textContent='같은 검사·눈의 기록이 없습니다.';return}setLens(A,t.a);setLens(B,t.b);method.value=t.method;instrument.value=t.instrument;target.value=t.target;distance.value=t.distanceCm;aVA.value=bVA.value='';msg.textContent='직전 제시 조건을 가져왔습니다. 새 응답과 실제 시력을 기록하세요.'});
  const reverse=btn('A/B 제시 순서 바꾸기',()=>{if(eye.value==='B'||kind.value==='duochrome'){msg.textContent='양안균형은 좌우 조건을 바꾸지 않습니다.';return}const old=A.map(x=>x.value);A.forEach((x,i)=>x.value=B[i].value);B.forEach((x,i)=>x.value=old[i]);aVA.value=bVA.value='';msg.textContent='기록 입력의 제시 순서만 변경했습니다. 실제 렌즈 제어는 하지 않습니다.'});reverse.id='cmpReverse';
  panel.append(n('p','실제 제시 조건과 응답을 기록합니다. 해당 검사에 필요한 경우만 열고, 판단은 안경사가 합니다.'),controls,reuse,fromLast,reverse,al,bl,label('첫 번째 시력 (선택)',aVA),bva,answers,msg,hist);root.append(panel);
  persist(s.detail);
 }
 function mountFunctional(root,s){
  const panel=n('details');panel.id='basicFunctional';panel.append(n('summary','필요시 추가 기능검사 원본'));
  const kind=select('basicFunctionKind',Object.fromEntries(Object.entries(J.functional).map(([k,v])=>[k,v.label])));kind.value='npc';
  const eye=select('basicFunctionEye',{}),method=select('basicFunctionMethod',{}),correction=select('basicFunctionCorrection',J.correction),dist=number('basicFunctionDistance','cm'),fields=n('div'),msg=n('output'),hist=n('div');hist.id='basicFunctionHistory';
  let numerics={},resp=null;
  function rebuild(){const k=J.functional[kind.value];if(!k)return;eye.replaceChildren(new Option('선택',''),...k.eyes.map(x=>new Option(E.sides[x],x)));if(k.eyes.length===1)eye.value=k.eyes[0];method.replaceChildren(new Option('선택',''),...Object.entries(k.methods).map(([k,v])=>new Option(v,k)));if(Object.keys(k.methods).length===1)method.value=Object.keys(k.methods)[0];fields.replaceChildren();numerics={};resp=null;for(const [key,[text]] of Object.entries(k.fields)){const x=number('basicFunction_'+key);numerics[key]=x;fields.append(label(text,x))}if(k.responses){resp=select('basicFunctionResponse',k.responses);fields.append(label('실제 응답',resp))}}
  function draw(){hist.replaceChildren();for(const f of s.detail.functional.slice(-8).reverse())hist.append(n('p',J.functional[f.kind].label+' · '+E.sides[f.eye]+' · '+(f.values?Object.entries(f.values).filter(([,v])=>v!==null).map(([k,v])=>J.functional[f.kind].fields[k][0]+': '+v).join(' / '):'')+(f.response?' · '+J.functional[f.kind].responses[f.response]:'')+' · '+(f.distanceCm??'—')+' cm'))}
  kind.onchange=rebuild;rebuild();const save=btn('실제 기능검사 기록',()=>{try{if(s!==S||cur()!=='binocular')return;const f=J.functionalRecord({id:crypto.randomUUID(),kind:kind.value,eye:eye.value,method:method.value,status:'observed',distanceCm:numeric(dist),correction:correction.value,values:Object.fromEntries(Object.entries(numerics).map(([k,v])=>[k,numeric(v,true)])),response:resp?resp.value:null,reason:null});s.detail=D.normalize({...s.detail,functional:[...s.detail.functional,f]});draw();msg.textContent='관찰 원본 기록 완료. 정상·이상 판정은 하지 않습니다.'}catch(e){msg.textContent=e.message}});save.id='basicFunctionAdd';
  panel.append(n('p','필요한 검사만 선택해 실제 측정값을 기록합니다. 검사하지 않은 값은 비워 둡니다.'),label('검사',kind),label('눈',eye),label('방법',method),label('교정 조건',correction),label('실제 검사 거리(cm)',dist),fields,save,msg,hist);root.append(panel);draw()
 }
 function mount(root,stage,s){if(!s.detail)return;if(['subjective','binocular'].includes(stage))mountComparison(root,stage,s);if(stage==='binocular')mountFunctional(root,s)}
 function result(root,v){if(!v||!v.trials.length&&!v.functional.length)return;const d=n('details');d.append(n('summary','상세 비교 '+v.trials.length+'회 · 기능검사 '+v.functional.length+'회'));const h=n('div');history(h,v,null);d.append(h);for(const f of v.functional)d.append(n('p',J.functional[f.kind].label+' · '+E.sides[f.eye]+' · '+JSON.stringify(f.values||{})+(f.response?' · '+f.response:'')));root.append(d)}
 return {mount,result};
})();
