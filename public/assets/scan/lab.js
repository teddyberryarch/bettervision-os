'use strict';
(()=>{
const K=FitKit,by=id=>document.getElementById(id),all=q=>[...document.querySelectorAll(q)];
const make=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
const say=(id,text)=>by(id).textContent=text,hide=(id,b)=>by(id).hidden=b;
const on=(id,fn)=>by(id).onclick=fn;
const btn=(text,fn)=>{const b=make('button',text);b.onclick=fn;return b};
const guard=(id,fn)=>{try{fn()}catch(e){say(id,e.message)}};
const round=n=>n.toFixed(1),diff=n=>(n>0?'+':'')+round(n);
const panels=['workspace','wear','chooseFrame','report'];
let current=0,ownStream=null,seq=0,job,ended=false;
function idle(){
 ++seq;clearTimeout(job);
 if(ownStream)ownStream.getTracks().forEach(t=>t.stop());
 ownStream=null;
 by('wearVideo').pause();by('wearVideo').srcObject=null;
 for(const id of ['wearVideo','wearClose','wearTake','tick'])hide(id,true);
 hide('wearStart',false);hide('wearGallery',false);by('wearTake').disabled=false;

}
async function camera(id){
 if(!navigator.mediaDevices?.getUserMedia)throw Error('사파리에서 카메라 접근을 허용하세요.');
 const t=seq,s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'user'},width:{ideal:1280},height:{ideal:960}},audio:false});
 if(t!==seq){s.getTracks().forEach(track=>track.stop());return false}
 const v=by(id);ownStream=s;v.srcObject=s;v.muted=true;
 s.getVideoTracks()[0]?.addEventListener('ended',()=>{if(t===seq){idle();refreshWear();say('wearHint','카메라가 중단됐습니다. 다시 시작하세요.')}});
 await v.play();return t===seq
}
function go(i){
 if(i===current&&i!==3)return;
 if(current===0){turn++;clearTimeout(timerId);release();view='off'}

 idle();current=i;panels.forEach((key,j)=>hide(key,i!==j));
 all('.rail button').forEach(el=>el.setAttribute('aria-pressed',String(+el.dataset.go===i)));
 if(!i)choose(0);if(i===1)refreshWear();if(i===3)report();
 window.scrollTo(0,0)
}
all('[data-go]').forEach(el=>el.onclick=()=>go(+el.dataset.go));
const poses=['정면','왼쪽 귀','오른쪽 귀'],stages=['조정 전','조정 후'];
const items=new Map(),key=()=>by('phase').selectedIndex*3+by('direction').selectedIndex;
const img=by('wearImg'),now=()=>items.get(key()),face=()=>key()%3===0;
const tips=['세로 자의 위쪽 눈금','세로 자의 아래쪽 눈금'],frontTips=['화면 왼쪽 동공 중심','바로 아래 렌즈의 하단 안쪽','화면 오른쪽 동공 중심','바로 아래 렌즈의 하단 안쪽'],sideTips=['옆에서 보이는 테 윗점','같은 테 아랫점','각막의 가장 앞쪽 점','같은 높이의 렌즈 뒷면'];
function stringify(r){
 return r.h1!=null?'화면 좌 / 우 높이  '+round(r.h1)+' / '+round(r.h2)+' mm':'세로선 대비 테 기울기  '+round(r.tilt)+'°\n각막 앞 간격  '+round(r.gap)+' mm'
}
function delta(i){
 const a=items.get(i)?.result,b=items.get(i+3)?.result;
 return !(a&&b)?'':i===0?'높이 변화 (화면 좌 / 우)  '+diff(b.h1-a.h1)+' / '+diff(b.h2-a.h2)+' mm':'기울기 변화  '+diff(b.tilt-a.tilt)+'°  /  간격 변화  '+diff(b.gap-a.gap)+' mm'
}
function recap(){
 const i=key()%3,box=by('wearCompare');box.replaceChildren();
 [photos[i]?.raw,items.get(i)?.raw,items.get(i+3)?.raw].forEach((raw,j)=>{
  const b=btn('',()=>{if(!j){go(0);choose(i);return}by('phase').selectedIndex=j-1;changeView()});
  const thumb=make(raw?'canvas':'span',raw?undefined:'+');
  if(raw){thumb.width=thumb.height=240;const k=240/Math.max(raw.width,raw.height);thumb.getContext('2d').drawImage(raw,(240-raw.width*k)/2,(240-raw.height*k)/2,raw.width*k,raw.height*k)}
  b.append(thumb,['맨얼굴',...stages][j]);box.append(b)
 });say('wearDelta',delta(i)||'조정 전후의 6개 점을 모두 표시하면 변화량이 나옵니다.')
}
function refreshWear(){
 const x=now();hide('fitBlank',!!x);hide('wearImg',!x);
 by('undoWear').disabled=!x?.points.length;by('delWear').disabled=!x;
 say('wearRead','');by('refMM').disabled=!x;
 if(!x){
  img.width=img.height=1;
  say('wearGuide',stages[Math.floor(key()/3)]+'  /  '+poses[key()%3]+'\n'+(face()?'양쪽 눈과 테 하단이 보이게':'귀와 옆테가 보이게')+'\n세로 자를 테 옆에 대고 촬영하세요.');
  say('wearHint','테를 쓴 상태에서 자연스럽게 정면을 보세요.');recap();return
 }
 by('refMM').value=x.ref;
 img.width=x.raw.width;img.height=x.raw.height;
 const ctx=img.getContext('2d');ctx.drawImage(x.raw,0,0);const u=Math.max(img.width,img.height)/345;
 x.points.forEach(({x:a,y:b},i)=>{
  ctx.beginPath();ctx.strokeStyle=i<2?'#f7cd75':'white';ctx.lineWidth=1.6*u;
  if(i%2){const prev=x.points[i-1];ctx.moveTo(prev.x,prev.y);ctx.lineTo(a,b);ctx.stroke();ctx.beginPath()}
  ctx.arc(a,b,u*4,0,2*Math.PI);ctx.fillStyle='#523a1f';ctx.fill();ctx.stroke();
 });
 x.result=null;
 if(x.points.length===6){
  try{x.result=K.fit(x.points,x.ref,face(),Math.min(img.width,img.height));say('wearRead',stringify(x.result));say('wearHint','사진에서 환산한 2D 추정치입니다.')}
  catch(e){say('wearHint',e.message+' 한 점 취소로 수정하세요.')}
 }else say('wearHint',(x.points.length+1)+'/6  '+tips.concat(face()?frontTips:sideTips)[x.points.length]+'을 누르세요.');
 recap()
}
function changeView(){idle();refreshWear()}
by('phase').onchange=by('direction').onchange=changeView;
function take(source,w,h,mirror){
 if(!(w&&h))throw Error('영상이 준비되지 않았습니다.');
 const raw=make('canvas'),size=Math.min(w,h),k=Math.min(1,1440/(mirror?size:Math.max(w,h)));
 raw.width=Math.round(k*(mirror?size:w));raw.height=Math.round(k*(mirror?size:h));
 const ctx=raw.getContext('2d');
 if(mirror){ctx.translate(raw.width,0);ctx.scale(-1,1);ctx.drawImage(source,(w-size)/2,(h-size)/2,size,size,0,0,raw.width,raw.height)}
 else ctx.drawImage(source,0,0,raw.width,raw.height);
 if(now())now().raw.width=1;
 items.set(key(),{raw,points:[],ref:'50'});changeView()
}
on('wearStart',async()=>{
 idle();const t=seq;hide('wearStart',true);hide('wearGallery',true);hide('wearClose',false);hide('wearVideo',false);hide('wearImg',true);
 say('wearHint','전면 카메라 준비 중');
 try{if(await camera('wearVideo')){hide('wearTake',false);say('wearHint','촬영 후 사진 위에 자와 측정 위치를 표시하세요.')}}catch{if(t===seq){changeView();say('wearHint','카메라를 열 수 없습니다. 사진 선택을 이용하세요.')}}
});
on('wearClose',changeView);
on('wearTake',()=>{
 const t=seq,v=by('wearVideo');let n=3;
 by('wearTake').disabled=true;
 function count(){if(t!==seq)return;if(n){hide('tick',false);say('tick',n--);job=setTimeout(count,1000);return}
 try{take(v,v.videoWidth,v.videoHeight,true)}catch{changeView();say('wearHint','촬영하지 못했습니다. 다시 시도하세요.')}}
 count()
});
by('wearFile').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;e.target.value='';idle();const t=seq,url=URL.createObjectURL(f),photo=new Image();
 try{await new Promise((ok,no)=>{photo.onload=ok;photo.onerror=no;photo.src=url});if(t===seq)take(photo,photo.naturalWidth,photo.naturalHeight,false)}
 catch{if(t===seq)say('wearHint','이미지를 읽지 못했습니다.')}finally{URL.revokeObjectURL(url)}
};
img.onclick=e=>{
 const a=now();if(!a||a.points.length>=6)return;
 const r=img.getBoundingClientRect(),k=Math.min(r.width/img.width,r.height/img.height);
 const x=(e.clientX-r.left-r.width/2)/k+img.width/2,y=(e.clientY-r.top-r.height/2)/k+img.height/2;
 if(x>=0&&x<img.width&&y>=0&&y<img.height){a.points.push({x,y});refreshWear()}
};
by('refMM').oninput=()=>{if(now()){now().ref=by('refMM').value;refreshWear()}};
on('undoWear',()=>{now()?.points.pop();changeView()});
on('delWear',()=>{if(now())now().raw.width=1;items.delete(key());changeView()});
const parts=['외폭','템플','코 폭'],sizes=['S','M','L'],names=['관자놀이','코 주변','귀 뒤','전체'],fields=Object.keys(K.labels),records=new Map();
let favorite='',selected='MM',after=null;
const combo=k=>'프런트 '+k[0]+' / 템플 '+k[1],tone=r=>fields.map((k,i)=>names[i]+' '+r[k]).join(', ');
function partInputs(){
 ['기존','S','M','L'].forEach((name,i)=>{
  const line=make('div');line.className='stepRow';line.append(make('span',name));
  parts.forEach((p,j)=>{
   const label=make('label',i===0?p:name+' '+p),input=make('input');
   input.type='number';input.inputMode='decimal';input.step='any';input.id='part'+i+j;input.min=1;input.max=240;
   input.oninput=()=>say('suggest','치수를 변경했습니다. 후보를 다시 확인하세요.');
   label.append(input);line.append(label)
  });by('dimensions').append(line)
 })
}
partInputs();
const dimension=(i,j)=>by('part'+i+j).value;
function nearest(j){
 const v=[0,1,2,3].map(i=>dimension(i,j));
 if(j===2&&!v.some(Boolean))return null;
 const limits=[[75,210],[75,210],[3,45]][j];
 v.forEach(x=>K.num(x,...limits));
 return K.rank(v.slice(1),v[0])
}
on('matchParts',()=>guard('suggest',()=>{
 const [a,b,c]=[0,1,2].map(nearest);pick(a.code+b.code);
 say('suggest',combo(selected)+' · 기존 대비 외폭 '+diff(a.delta)+' mm, 템플 '+diff(b.delta)+' mm.'+(c?' 코 폭 비교용 '+c.code+' ('+diff(c.delta)+' mm).':'')+' 실제로 써 보고 결정하세요. 코 폭은 별도 비교 항목입니다.')
}));
const readRating=prefix=>Object.fromEntries(fields.map(k=>[k,by(prefix+k).value]));
function fillRating(prefix,r){fields.forEach(k=>by(prefix+k).value=r?.[k]||'')}
function ratingControls(prefix){
 fields.forEach((key,i)=>{
 const label=make('label',names[i]),sel=make('select');sel.id=prefix+key;
 [''].concat(K.labels[key]).forEach(value=>{const opt=make('option',value||'선택');opt.value=value;sel.append(opt)});
 sel.onchange=()=>{if(prefix==='afterRatings'){after=null;say('afterMsg','조정 후 기록을 눌러 반영하세요.')}else say('pairStatus','착용감 기록을 눌러 반영하세요.')};
 label.append(sel);by(prefix).append(label)
 })
}
ratingControls('ratings');ratingControls('afterRatings');
function pick(k){selected=k;fillRating('ratings',records.get(k));say('pairName',combo(k));say('pairStatus','');by('altPair').replaceChildren();redraw()}
function redraw(){
 const grid=by('pairs');grid.replaceChildren();
 ['',...sizes].forEach(x=>grid.append(make('span',x)));
 for(const f of sizes){grid.append(make('span',f));for(const t of sizes){
 const k=f+t,b=btn(f+' / '+t+(records.has(k)?' ✓':''),()=>pick(k));b.setAttribute('aria-pressed',String(k===selected));grid.append(b)
 }}
 const box=by('trials');box.replaceChildren();hide('post',!favorite);
 if(!records.size)box.append(make('p','기록된 조합이 없습니다.'));
 for(const [key,r] of records){
  const row=make('div');row.className='record';
  const choose=btn(favorite===key?'선호함 ✓':'선호 선택',()=>{
   if(favorite===key)return;
   favorite=key;after=null;fillRating('afterRatings');say('afterMsg','');redraw();by('post').open=true;
  });choose.setAttribute('aria-pressed',String(favorite===key));
  row.append(make('p',combo(key)+'\n'+tone(r)),choose);box.append(row)
 }
}
pick(selected);
on('savePair',()=>guard('pairStatus',()=>{
 const r=readRating('ratings');K.transfer([{key:selected,...r}],selected,null);
 records.set(selected,{key:selected,...r});if(selected===favorite){after=null;fillRating('afterRatings');say('afterMsg','')}
 const next=K.options(selected,r).filter(k=>!records.has(k));
 say('pairStatus',combo(selected)+' 기록 완료.'+(r.nose!=='편안함'?' 코받침 위치와 접촉면을 확인하세요.':'')+(next.length?' 한 부품만 바꿔 비교해 보세요.':' 아래에서 선호 조합을 고르세요.'));
 by('altPair').replaceChildren(...next.map(k=>btn(combo(k),()=>pick(k))));redraw()
}));
on('saveAfter',()=>guard('afterMsg',()=>{
 const r=readRating('afterRatings');K.transfer([...records.values()],favorite,r);after=r;say('afterMsg',combo(favorite)+' 조정 후 기록 완료')
}));
function report(){
 const out=by('summaryBody');out.replaceChildren();
 const add=(title,text)=>{if(!text)return;const row=make('section');row.append(make('h2',title),make('p',text));out.append(row)};
 add('맨얼굴 · 일반 카메라',photos.map((x,i)=>x?.summary?poses[i]+'   '+x.summary:'').filter(Boolean).join('\n'));
 if(staffScan){
  const r=staffRecord(),example=photos.some(p=>p?.example),mm=x=>Number.isFinite(x)?x.toFixed(1)+' mm':'미측정';
  if(r)add('안면 사진 참고 · '+(example?'가상 기하 샘플':'직원 확인용'),[
   '얼굴 폭 '+mm(r.widthMm)+' · '+(r.method==='ruler'?'자 기준':'홍채 가정')+' · '+(r.basis==='marked'?'직접 표시':'자동 윤곽'),
   'PD 참고 '+mm(r.pdMm),'왼쪽 눈꼬리–귀 '+mm(r.leftMm)+' / 오른쪽 '+mm(r.rightMm),
   ...(r.format==='BV-FACE-REF-2'?['중앙점 기준 화면 좌·우 '+mm(r.imageLeftMm)+' / '+mm(r.imageRightMm),'코 폭 사진 참고 '+mm(r.noseWidthMm)]:[]),
   '프런트 '+frontGroupLabel(r.widthMm)+' · 템플 총길이 및 브리지 적합성은 별도 실측',
   '2D 참고값 · 안경 제작·최종 피팅 지시가 아닙니다.'
  ].join('\n'));
 }
 const raw=by('nativeOut').textContent;
 if(raw.includes('12프레임'))add('TrueDepth 앱에서 가져온 값',raw);
 add('3D 파일 · 수동 지정',by('cloudNotes').textContent);
 for(let i=0;i<3;i++){
  const entry=stages.map((n,j)=>{const v=items.get(i+3*j)?.result;return v?n+'   '+stringify(v):''}).filter(Boolean);
  if(entry.length)add(poses[i]+' · 사진 투영값',[...entry,delta(i)].filter(Boolean).join('\n'))
 }
 add('착용감',Array.from(records.values(),r=>combo(r.key)+(r.key===favorite?'  (선호)':'')+'\n'+tone(r)).concat(after?['선호 조합 조정 후   '+tone(after)]:[]).join('\n'));
 if(!out.children.length)add('아직 완료한 기록이 없습니다','상단에서 필요한 항목만 선택해 시작하세요.');
 else add('매장에서 확인할 항목','한쪽 눈씩 잰 원거리 동공 거리와 실제로 안경이 놓이는 위치를 확인해 주세요.');
}
on('printVisit',()=>{report();window.print()});
window.addEventListener('beforeprint',report);
function purge(){
 if(ended)return;ended=true;idle();items.forEach(x=>x.raw.width=1);items.clear();records.clear();
 favorite='';after=null;
 all('input,textarea').forEach(el=>el.value='');all('select').forEach(el=>el.selectedIndex=0);all('output').forEach(el=>el.textContent='');
 for(const name of ['wearCompare','summaryBody','trials','altPair'])by(name).replaceChildren();
 img.width=img.height=1;
}
const back=by('backToApp');
const shared=location.hash==='#store';
if(shared)back.hidden=true;
else back.onclick=()=>!(photos.some(Boolean)||items.size||records.size||by('nativeOut').textContent||by('cloudNotes').textContent)||window.confirm('측정 기록을 지우고 앱으로 돌아갈까요?');
on('endVisit',()=>{if(window.confirm('이번 측정의 사진과 기록을 모두 지울까요? 내려받은 파일은 남습니다.')){purge();wipe();location.reload()}});
window.addEventListener('pagehide',purge);
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&!ended){idle();if(current===1)refreshWear()}});
})();

