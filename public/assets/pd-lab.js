'use strict';
const Lab = (()=>{
  const methods={app:'EyeMeasure',rgb:'BV 웹 카메라'};
  const gazes=['화면','카메라','원거리 표적','미확인'];
  const states=['성공','인식 실패','자세 이탈','기기 오류','기타 실패'];
  const head='번호,방식,거리_cm,주시,PD_mm,근거리_mm,얼굴폭_mm,상태,동공계_mm';
  const numeric=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
  const optional=(v,a,b)=>v===null||numeric(v,a,b);
  function valid(r){
    return numeric(r.id,1,30)&&Number.isInteger(r.id)&&Object.hasOwn(methods,r.method)&&
      optional(r.cm,10,200)&&(r.cm===null||Number.isInteger(r.cm))&&gazes.includes(r.gaze)&&
      states.includes(r.state)&&optional(r.ref,40,99)&&
      (r.state==='성공'?numeric(r.far,40,99)&&optional(r.near,35,99)&&optional(r.width,75,250)&&
      (r.method==='app'||r.near===null):r.far===null&&r.near===null&&r.width===null);
  }
  const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
  function stats(rows){
    const ok=rows.filter(r=>r.state==='성공'), xs=ok.map(r=>r.far),m=mean(xs);
    const errors=ok.filter(r=>r.ref!==null).map(r=>r.far-r.ref), abs=errors.map(Math.abs);
    const same=ok.every(r=>r.method===ok[0].method&&r.id===ok[0].id&&r.cm!==null&&r.cm===ok[0].cm&&r.gaze!=='미확인'&&r.gaze===ok[0].gaze);
    return {n:xs.length,fail:rows.length-xs.length,m,spread:xs.length<2?null:Math.max(...xs)-Math.min(...xs),
      sd:same&&xs.length>=3?Math.sqrt(xs.reduce((s,x)=>s+(x-m)**2,0)/(xs.length-1)):null,
      pairs:errors.length,mae:mean(abs),bias:mean(errors),max:abs.length?Math.max(...abs):null};
  }
  function encode(rows){
    return [head,...rows.map(r=>[r.id,r.method,r.cm,r.gaze,r.far,r.near,r.width,r.state,r.ref].join(','))].join('\r\n');
  }
  function decode(text){
    const lines=text.replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/), first=lines.shift(), rows=[];
    const num=s=>s===''?null:/^\d{1,3}(?:\.\d{1,3})?$/.test(s)?Number(s):NaN;
    const bad=()=>{throw Error('CSV 형식 또는 값이 맞지 않습니다. 원본을 확인하세요.');};
    const refs=new Map();
    function add(r){
      if(!valid(r)||(refs.has(r.id)&&refs.get(r.id)!==r.ref))bad();
      refs.set(r.id,r.ref);rows.push(r);
    }
    if(first===head){
      for(const line of lines){
        const a=line.split(',');if(a.length!==9)bad();
        add({id:num(a[0]),method:a[1],cm:num(a[2]),gaze:a[3],far:num(a[4]),near:num(a[5]),width:num(a[6]),state:a[7],ref:num(a[8])});
      }
    }else if(first==='단계인원,번호,동공계_원거리_mm,EyeMeasure_1,EyeMeasure_2,EyeMeasure_3,BV_RGB_1,BV_RGB_2,BV_RGB_3'){
      if(![1,3,30].includes(lines.length))bad();
      lines.forEach((line,i)=>{
        const a=line.split(',');
        if(a.length!==9||num(a[0])!==lines.length||num(a[1])!==i+1||!optional(num(a[2]),40,99))bad();
        a.slice(3).forEach((s,k)=>{
          if(!s)return;
          if(s==='장비 오류')s='기기 오류';
          const fail=states.slice(1).includes(s);
          add({id:i+1,method:k<3?'app':'rgb',cm:null,gaze:'미확인',far:fail?null:num(s),near:null,width:null,state:fail?s:'성공',ref:num(a[2])});
        });
      });
    }else bad();
    if(!rows.length||rows.length>3000)bad();
    return rows;
  }
  return {methods,stats,valid,encode,decode};
})();
if(typeof module!=='undefined')module.exports=Lab;
if(typeof document!=='undefined')(()=>{
  const $=k=>document.getElementById(k), id=()=>Number($('person').value), method=()=>$('method').value;
  const num=k=>$(k).value===''?null:Number($(k).value);
  const fmt=x=>x==null?'—':(Math.abs(x)<.005?0:x).toFixed(2);
  const distance=r=>r.cm===null?'미기록':r.cm+' cm';
  const say=s=>$('msg').textContent=s;
  const ref=()=>rows.find(r=>r.id===id())?.ref??null;
  let rows=[],dirty=false,busy=false;
  for(let i=1;i<=30;i++)$('person').add(new Option('참여자 '+i,i));
  function table(key,data){
    const body=$(key);body.replaceChildren();
    for(const values of data){
      const tr=body.insertRow();
      for(const x of values){
        const td=tr.insertCell();
        if(typeof x==='function'){
          const button=document.createElement('button');button.textContent='삭제';button.onclick=x;td.className='noprint';td.append(button);
        }else td.textContent=x??'—';
      }
    }
  }
  function draw(){
    const list=rows.filter(r=>r.id===id()&&r.method===method()),t=Lab.stats(list);
    $('heading').textContent='참여자 '+id()+' · '+Lab.methods[method()];
    $('ref').value=ref()??'';
    $('kpi').replaceChildren();
    for(const [label,value] of [['성공 / 시도',t.n+' / '+list.length],['PD 평균',fmt(t.m)],['최대−최소',fmt(t.spread)],['동공계 기준',fmt(ref())]]){
      const el=document.createElement('div'),span=document.createElement('span'),b=document.createElement('b');
      span.textContent=label;b.textContent=value;el.append(span,b);$('kpi').append(el);
    }
    const groups=new Map();
    list.forEach(r=>{
      const k=distance(r)+' · '+r.gaze;
      if(!groups.has(k))groups.set(k,[]);
      groups.get(k).push(r);
    });
    $('readout').textContent=!list.length?'위에서 첫 측정값을 추가하세요.':!t.n?'성공 기록이 없습니다. 조건을 확인하고 다시 시도하세요.':
      (t.sd!==null?'같은 조건의 반복 측정입니다. ':'거리와 시선을 맞춘 3회 이상의 성공 기록을 조건별로 확인하세요. ')+
      (t.pairs?'가장 큰 절대오차 '+fmt(t.max)+' mm.':'동공계 값이 없어 정확도는 미확인입니다.');
    table('conditions',[...groups].map(([k,rs])=>{const s=Lab.stats(rs);return [k,s.n+' / '+rs.length,fmt(s.m),fmt(s.spread),fmt(s.sd),fmt(s.mae)];}));
    table('log',list.map((r,i)=>[i+1,distance(r),r.gaze,r.far,r.near,r.width,r.ref===null||r.far===null?'—':fmt(r.far-r.ref),r.state,()=>{
      if(busy||!confirm('이 측정 한 건을 삭제할까요?'))return;
      rows=rows.filter(v=>v!==r);dirty=true;draw();
    }]));
    table('totals',Object.entries(Lab.methods).map(([k,name])=>{
      const rs=rows.filter(r=>r.method===k),s=Lab.stats(rs);
      return [name,new Set(rs.map(r=>r.id)).size,s.fail+' / '+rs.length,s.pairs,fmt(s.mae),fmt(s.bias),fmt(s.max)];
    }));
    $('save').disabled=!rows.length;
    for(const o of $('person').options)o.textContent='참여자 '+o.value+(rows.some(r=>r.id===+o.value)?' · 기록 있음':'');
  }
  function state(){
    const failed=$('state').value!=='성공';
    for(const k of ['far','near','width']){
      $(k).disabled=failed||(method()==='rgb'&&k==='near');
      if($(k).disabled)$(k).value='';
    }
  }
  function reset(){
    $('record').reset();state();say('');$('live').textContent='';
    $('camera').hidden=method()!=='rgb';$('farLabel').textContent=method()==='app'?'Far PD (mm)':'추정 PD (mm)';
    $('hint').textContent=method()==='app'?'앱 하단의 Far PD 항목을 입력하세요.':'촬영 결과를 확인한 뒤 추가하세요. 실패한 시도도 기록하세요.';
    draw();
  }
  $('person').onchange=$('method').onchange=reset;
  for(const k of ['cm','gaze'])$(k).onchange=()=>{if(method()==='rgb'&&$('far').value){reset();say('촬영 조건이 바뀌었습니다. 다시 촬영해 주세요.');}};
  $('state').onchange=state;
  $('next').onclick=()=>{
    const unused=Array.from($('person').options).find(o=>+o.value!==id()&&!rows.some(r=>r.id===+o.value));
    if(!unused)return say('빈 번호가 없습니다. 파일을 저장하고 새로 시작하세요.');
    $('person').value=unused.value;reset();
  };
  $('record').onsubmit=e=>{
    e.preventDefault();if(busy||!$('cm').reportValidity())return;
    if(rows.length>=3000)return say('저장한 후 새 기록을 시작하세요.');
    if(!$('ref').reportValidity())return;
    if(ref()!==null&&num('ref')!==ref())return say('변경한 동공계 값을 먼저 반영하세요.');

    const r={id:id(),method:method(),cm:num('cm'),gaze:$('gaze').value,far:num('far'),near:num('near'),width:num('width'),state:$('state').value,ref:num('ref')};
    if(!Lab.valid(r))return say('거리와 입력값을 확인하세요.');
    if(ref()===null&&r.ref!==null)for(const item of rows)if(item.id===id())item.ref=r.ref;
    rows.push(r);dirty=true;reset();say('추가했습니다. 다음 촬영 전에 자세를 풀고 다시 맞춰 주세요.');
  };
  $('setRef').onclick=()=>{
    if(!$('ref').reportValidity())return;
    if(!rows.some(r=>r.id===id()))return say('먼저 측정값을 추가하세요.');
    if(ref()!==null&&ref()!==num('ref')&&!confirm('이 번호의 두 방식에 적용한 기준을 변경할까요?'))return;
    for(const r of rows)if(r.id===id())r.ref=num('ref');
    dirty=true;draw();say(ref()===null?'기준을 지웠습니다.':'두 방식에 같은 동공계 기준을 적용했습니다.');
  };
  function lock(b){
    busy=b;
    for(const k of ['person','method','next','open','run','state','append','clear','cm','gaze','far','width','setRef'])$(k).disabled=b;
    $('stop').hidden=!b;if(!b)state();
  }
  $('run').onclick=()=>{
    if(busy||!$('cm').reportValidity())return;
    if(!window.BVMeasure)return say('카메라 모듈을 불러오지 못했습니다. 수동으로 기록할 수 있습니다.');
    if($('far').value&&!confirm('아직 추가하지 않은 값을 지우고 다시 촬영할까요?'))return;
    $('record').reset();lock(true);say('');$('live').textContent='모델과 카메라 준비 중…';
    BVMeasure.measure({device:'web'},r=>{
      lock(false);$('far').value=r.pd;$('width').value=r.face_width;
      $('live').textContent='유효 프레임 '+r.qc.frames+'개 · 영상 내 표준편차 '+r.pd_std+' mm · 임시 추정';
    },e=>{lock(false);$('live').textContent=e;if(!e.includes('취소')){$('state').value=/권한|모델|카메라를 시작|연결/.test(e)?'기기 오류':'인식 실패';state();}},s=>$('live').textContent=s);
  };
  $('stop').onclick=()=>BVMeasure.cancel();
  $('clear').onclick=()=>{if(confirm('모든 참여자의 기록을 지울까요?')){rows=[];dirty=false;$('person').value='1';$('cm').value='';reset();}};
  $('print').onclick=()=>window.print();
  $('save').onclick=()=>{
    const url=URL.createObjectURL(new Blob(['\uFEFF'+Lab.encode(rows)],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='BV_PD_'+Date.now()+'.csv';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),3000);dirty=false;say('다운로드 폴더에서 파일을 확인하세요.');
  };
  $('open').onclick=()=>$('file').click();
  $('file').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    try{
      if(file.size>500000)throw Error();
      const read=Lab.decode(await file.text());
      if(busy||rows.length&&!confirm('현재 기록 전체를 파일 내용으로 바꿀까요?'))return;
      rows=read;dirty=false;$('person').value=rows[0].id;$('method').value=rows[0].method;$('cm').value='';reset();
    }catch{say('파일을 읽지 못했습니다. 측정 비교 CSV 원본을 선택하세요.');}
  };
  window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
  reset();
})();
