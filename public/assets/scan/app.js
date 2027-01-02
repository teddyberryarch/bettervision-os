'use strict';
const $=key=>document.getElementById(key);
const video=$('video'),canvas=$('photo'),ctx=canvas.getContext('2d');
let stream=null,frame=null,turn=0,modelPromise=null,taps=[],manual=false,view='home',timerId;
const scanQuery=new URLSearchParams(location.search),scanScopedRole=location.pathname.match(/^\/apps\/(customer|store|exam)\/scan\.html$/)?.[1],scanFromMobile=!!scanScopedRole||scanQuery.get('from')==='mobile',scanRole=scanScopedRole||(['customer','store','exam'].includes(scanQuery.get('role'))?scanQuery.get('role'):'customer'),scanDemo=scanQuery.get('demo')==='1';
function scanReturn(handoff=false){
 const url=new URL(scanScopedRole?'/apps/'+scanRole+'/':'/mobile.html?role='+scanRole,location.origin);
 if(scanDemo){url.searchParams.set('demo','1');if(!scanScopedRole)url.searchParams.set('lab','1');url.searchParams.set('sample','completed')}
 else if(scanRole!=='customer')url.searchParams.set('resume','1');
 if(handoff)url.searchParams.set('scan','1');
 return url.pathname+url.search;
}
const scanBack=document.getElementById('backToApp');if(scanBack){if(scanFromMobile){scanBack.href=scanReturn();scanBack.textContent=scanRole==='exam'?'검안실로':scanRole==='store'?'매장 앱으로':'고객 앱으로';}scanBack.hidden=location.hash==='#store';}
const scanTransfer=scanFromMobile&&scanRole==='customer'&&(!!scanScopedRole||scanQuery.get('role')==='customer');
const scanTransferButton=document.createElement('button');scanTransferButton.type='button';scanTransferButton.className='file';scanTransferButton.textContent='이 얼굴 폭으로 테 후보 확인';scanTransferButton.hidden=true;
if(scanTransfer)document.getElementById('result').append(scanTransferButton);
const staffScan=scanFromMobile&&scanRole!=='customer';
const staffContextKey='bv.mobile.staffFaceContext.v1',staffRefKey='bv.mobile.staffFaceRef.v1';
let staffContext=null;try{const c=JSON.parse(sessionStorage.getItem(staffContextKey)||'null');if(!scanDemo&&staffScan&&c?.role===scanRole&&Number.isInteger(c.id)&&c.id>0&&typeof c.scope==='string'&&Date.now()-c.at>=0&&Date.now()-c.at<=1800000)staffContext=c;}catch{}
const slots=['front','left','right'],labels=['정면','왼쪽','오른쪽'],photos=[null,null,null];
let side=0,action='',tripCapture=false;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const nameOf=()=>labels[side];
const photo=()=>photos[side];
function sidePhotoMm(i){
 const p=photos[i];if(!p?.scale||!p.sidePts)return null;
 const n=dist(...p.sidePts)*p.scale;return Number.isFinite(n)&&n>=20&&n<=200?Math.round(n*10)/10:null;
}
function frontPhotoDetail(f,edges,width){
 const blank={imageLeftMm:null,imageRightMm:null,noseWidthMm:null};
 if(!f?.scale||!edges||!Number.isFinite(width))return blank;
 const [a,b]=edges,dx=b.x-a.x,dy=b.y-a.y,span=Math.hypot(dx,dy),scale=f.scale,round=n=>Math.round(n*10)/10;
 if(!(span>0)||!Number.isFinite(scale)||scale<=0||a.x>=b.x)return blank;
 if(f.centerPt){
  const p=f.centerPt,x=p.x-a.x,y=p.y-a.y,t=(x*dx+y*dy)/(span*span),offset=Math.abs(x*dy-y*dx)/span;
  if(t>=.2&&t<=.8&&offset<=.12*span){blank.imageLeftMm=round(t*width);blank.imageRightMm=round((1-t)*width)}
 }
 if(f.nosePts?.length===2){
  const [p,q]=f.nosePts,d=dist(p,q),n=d*scale;
  if(p.x>=a.x&&q.x<=b.x&&p.x<q.x&&Math.abs(p.y-q.y)<=.15*d&&d>=4&&n>=8&&n<=65&&n<=width*.5)blank.noseWidthMm=round(n);
 }
 return blank;
}
function frontGroupLabel(width){
 if(!Number.isFinite(width))return '얼굴 폭 확인 필요';
 try{const g=BVConsumer.frontGroup(width);return g.front+' · '+g.size+' 참고 후보'}catch{return '등록 규격 범위 밖 · 실착 확인'}
}
function staffRecord(){
 const f=photos[0],edges=f?.manualWidth||f?.auto?.edges;if(!edges||!f)return null;
 const span=dist(...edges),frac=span/Math.min(f.raw.width,f.raw.height),round=n=>Math.round(n*10)/10;
 if(frac<.36||frac>.6)return null;
 let width=f.scale?span*f.scale:null;
 if(!f.scale&&f.auto){try{width=Optics.estimate(f.auto.pts,edges).fw}catch{}}
 if(!Number.isFinite(width)||width<75||width>240)return null;
 const pd=f.auto?(f.scale?dist(f.auto.l,f.auto.r)*f.scale:f.auto.pd):null;
 const extra=frontPhotoDetail(f,edges,width),hasExtra=Object.values(extra).some(x=>x!==null);
 return {format:hasExtra?'BV-FACE-REF-2':'BV-FACE-REF-1',widthMm:round(width),method:f.scale?'ruler':'iris',basis:f.manualWidth||f.hand?'marked':'landmark',pdMm:Number.isFinite(pd)&&pd>=35&&pd<=95?round(pd):null,leftMm:sidePhotoMm(1),rightMm:sidePhotoMm(2),...(hasExtra?extra:{})};
}
function staffSummary(){
 if(!staffScan)return;
 const r=staffRecord(),example=photos.some(p=>p?.example),l=sidePhotoMm(1),rr=sidePhotoMm(2),mm=n=>n==null?'미측정':n.toFixed(1)+' mm';
 $('staffWidthValue').textContent=mm(r?.widthMm);$('staffPD').textContent=mm(r?.pdMm);$('staffLeft').textContent=mm(l);$('staffRight').textContent=mm(rr);$('staffSideDelta').textContent=mm(l==null||rr==null?null:Math.abs(l-rr));
 $('staffFrontLeft').textContent=mm(r?.imageLeftMm);$('staffFrontRight').textContent=mm(r?.imageRightMm);$('staffNoseWidth').textContent=mm(r?.noseWidthMm);$('staffFrameGroup').textContent=frontGroupLabel(r?.widthMm);
 show('staffExtra',view==='still'&&side===0&&!manual&&r?.method==='ruler');
 $('staffBasis').textContent=(example?'가상 기하 샘플 · 고객 저장 불가. ':'')+(r?(r.method==='ruler'?'기준자로 환산한 2D 사진 참고값':'홍채 지름 가정에 따른 2D 추정값')+' · '+(r.basis==='marked'?'직접 표시':'자동 윤곽'):'정면 사진을 찍고 얼굴 양끝과 기준자를 표시하세요.'); 
 $('staffTransfer').hidden=!r||example||!staffContext||scanDemo||tripCapture;updateTripUI();
}
function updateTripUI(){
 if(!staffScan)return;
 const n=photos.filter(Boolean).length,busy=tripCapture||view==='opening'||view==='live';
 $('staffTripProgress').textContent='촬영 '+n+'/3';
 $('staffTripProgress').setAttribute('aria-valuenow',String(n));
 for(let i=0;i<3;i++){
  const f=photos[i],p=$('staffAngle'+i);p.textContent=labels[i]+' · '+(f?'촬영됨':tripCapture&&i===side?'촬영 중':'미촬영');
  p.classList.toggle('captured',!!f);p.classList.toggle('active',tripCapture&&i===side);
 }
 show('staffTripStart',!busy);$('staffTripStart').textContent=n?'세 방향 새로 촬영':'세 방향 연속 촬영 시작';
 show('staffTripSample',scanDemo&&!busy);
 show('staffTripReview',!!n&&!busy);
 $('staffTripReview').textContent=n===3?'세 방향 사진 확인':'촬영한 사진 확인';
 show('staffReviewNext',!!photo()&&!busy&&view==='still');
 $('staffReviewNext').textContent=side===2?'측정 결과 확인':labels[side+1]+' 사진 확인';
 if(tripCapture&&view==='live')$('shoot').textContent=labels[side]+' 촬영 ('+(side+1)+'/3)';
 else $('shoot').textContent='사진 찍기';
}
function manualFrontResult(){
 const f=photo();finish();show('result',false);show('widthMark',false);
 if(f.manualWidth)draw({l:f.manualWidth[0],r:f.manualWidth[1]});else draw();
 const r=staffRecord();f.summary=r?'폭 '+r.widthMm.toFixed(1)+' mm':'얼굴 폭 보정 필요';
 message(r?'얼굴 폭 참고값을 계산했습니다.':'정면 양끝과 같은 평면의 기준자를 표시하세요.');summary();
}
function summary(){
 const strip=$('strip');strip.replaceChildren();show('recap',photos.some(Boolean));
 photos.forEach((f,i)=>{
  $(slots[i]).classList.toggle('done',!!f);
  const b=document.createElement('button'), img=document.createElement(f?'canvas':'span');
  if(f){
   img.width=img.height=192;
   const k=192/Math.max(f.raw.width,f.raw.height);
   img.getContext('2d').drawImage(f.raw,(192-f.raw.width*k)/2,(192-f.raw.height*k)/2,f.raw.width*k,f.raw.height*k);
  }else{img.className='placeholder';img.textContent='+'}
  b.append(img,labels[i]+(f?.summary?'\n'+f.summary:''));b.onclick=()=>choose(i);strip.append(b);
 });
 staffSummary();
 $('statusNote').textContent='각도별 별도 사진입니다. 같은 기준자로 보정한 경우에만 좌우 길이를 비교하세요. 새로고침하면 모두 사라집니다.';
}
function choose(i){
 if(i===side&&view==='live'&&!tripCapture)return;
 tripCapture=false;turn++;clearTimeout(timerId);release();taps=[];manual=false;action='';frame=null;canvas.width=canvas.height=1;
 $('picker').value='';$('metric').textContent=$('pd').textContent=$('fw').textContent='';side=i;
 [...slots,'depth'].forEach((k,n)=>$(k).setAttribute('aria-pressed',String(i===n)));
 show('shootPanel',i!==3);show('modelPanel',i===3);
 if(i===3){view='depth';updateTripUI();return}
 $('timer').checked=!!side;
 const f=photo();
 if(!f){layout('home');message(side?'측면은 3초 타이머가 켜져 있습니다.':'전면 카메라 · 일반 영상')}
 else{
  frame=f.raw;canvas.width=frame.width;canvas.height=frame.height;layout('still');draw();
  if(side){if(f.sidePts)sideResult();else begin('side')}
  else if(staffScan&&f.manualWidth&&!f.auto)manualFrontResult();else if(f.auto)present(f.auto);else analyse(turn);
 }
 summary();
}
function wipe(){view='off';photos.forEach((p,i)=>{if(p)p.raw.width=p.raw.height=1;photos[i]=null});clearCloud();choose(0)}
const MP='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
function model(){
 if(!modelPromise)modelPromise=(async()=>{
  const {FaceLandmarker,FilesetResolver}=await import(MP+'/vision_bundle.mjs');
  const wasm=await FilesetResolver.forVisionTasks(MP+'/wasm');
  return FaceLandmarker.createFromOptions(wasm,{runningMode:'IMAGE',numFaces:2,
    baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',delegate:'CPU'}});
 })().catch(err=>{modelPromise=null;throw err});
 return modelPromise;
}
function message(text,error=false){$('state').textContent=text;$('state').classList.toggle('error',error)}
function show(key,yes){$(key).hidden=!yes}
function layout(next){
 view=next;
 const live=next==='live',still=next==='still';
 show('stage',still||live);$('stage').parentElement?.classList.toggle('ready',!still&&!live);show('video',live);show('guide',live);show('photo',still);
 show('live',live);show('still',still);show('start',next==='home');show('gallery',next==='home'||next==='opening');show('cancelCamera',next==='opening');
 for(const name of ['manual','counter','result'])show(name,false);
 $('shoot').disabled=false;show('mark',true);
 show('staffExtra',false);show('widthMark',false);show('metric',false);show('cal',false);show('ruler',staffScan&&still&&!side);show('staffWidth',staffScan&&still&&!side);show('next',false);
 $('guide').classList.toggle('side',!!side);
 $('mark').textContent=side?'두 점 다시 표시':'홍채 직접 표시';
 $('next').textContent=side===2?'세 방향 비교':labels[side+1]+' 촬영으로';
 $('title').textContent=still?'촬영 결과':live?'정면을 봐 주세요':'정면을 촬영해 보세요';
 $('desc').textContent=still?'두 눈이 선명하게 찍혔는지 확인하세요.':live?'얼굴을 타원 안에 맞추고 사진을 찍으세요.':'안경을 벗고 휴대폰을 눈높이에 맞춰 주세요. 자로 보정할 때는 눈 옆에 자를 대세요.';
 if(side){
  $('title').textContent=nameOf()+' 옆모습'+(still?' 확인':' 촬영');
  $('desc').textContent=still?'눈꼬리부터 귀 위쪽까지 한 화면에 보여야 합니다.':nameOf()+' 귀가 보이게 완전히 옆으로 돌아보세요. 자를 쓰면 관자놀이 옆에 나란히 대세요.';
 }
 if(tripCapture&&live){$('title').textContent=nameOf()+' 촬영 ('+(side+1)+'/3)';$('desc').textContent=side?nameOf()+' 귀가 카메라에 보이도록 고개를 돌리고, 준비되면 촬영하세요. 기준자를 사용한다면 같은 깊이에 보이게 하세요.':'안경을 벗고 정면을 바라보세요. 기준자가 있다면 얼굴 측정 부위와 같은 깊이에 놓으세요.';}
 updateTripUI();
}
function release(){
 if(stream)stream.getTracks().forEach(t=>t.stop());
 stream=null;video.pause();video.srcObject=null;
}
function reset(){
 tripCapture=false;turn++;clearTimeout(timerId);release();
 if(photo())photo().raw.width=photo().raw.height=1;
 photos[side]=null;action='';summary();
 frame=null;taps=[];manual=false;canvas.width=canvas.height=1;
 $('picker').value='';$('pd').textContent=$('fw').textContent='';
 layout('home');message('전면 카메라 · 일반 영상');
}
async function start(guided=false){
 reset();tripCapture=guided===true&&staffScan;
 if(!navigator.mediaDevices?.getUserMedia||!window.isSecureContext){
  tripCapture=false;updateTripUI();message('이 환경에서 카메라를 직접 열 수 없습니다. 보안 연결 또는 기기의 앱·브라우저 설정을 확인하거나 아래에서 사진을 선택하세요.',true);return;
 }
 const id=turn;
 layout('opening');message('기기에서 카메라 접근을 선택해 주세요. 기다리지 않으려면 요청을 중단하거나 사진을 선택할 수 있습니다.');
 try{
  const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'user'},width:{ideal:1280},height:{ideal:1280}},audio:false});
  if(id!==turn){s.getTracks().forEach(t=>t.stop());return}
  stream=s;video.muted=true;video.srcObject=s;
  layout('live');$('shoot').disabled=true;message('카메라를 준비하고 있습니다.');
  await video.play();
  if(id!==turn)return;
  $('shoot').disabled=false;message(tripCapture?'한 대의 카메라로 세 방향을 촬영합니다. 마지막 촬영 후 카메라가 꺼집니다.':'촬영하면 카메라가 꺼집니다.');
  stream.getVideoTracks()[0]?.addEventListener('ended',()=>{if(turn===id&&view==='live'){reset();message('카메라가 종료됐습니다. 다시 켜 주세요.',true)}});
  if(!side)model().catch(()=>{});
 }catch(e){
  if(id!==turn)return;
  reset();message(e.name==='NotAllowedError'?'카메라 접근이 차단됐습니다. 기기의 앱·브라우저 카메라 설정을 확인하거나 아래에서 사진을 선택하세요.':'카메라를 열지 못했습니다. 다른 앱에서 카메라를 사용 중인지 확인하거나 아래에서 사진을 선택하세요.',true);
 }
}
function still(source,w,h,mirror){
 if(!w||!h)throw Error('사진을 확인할 수 없습니다.');
 const size=Math.min(w,h),scale=Math.min(1,1440/(mirror?size:Math.max(w,h)));
 frame=document.createElement('canvas');
 frame.width=Math.max(1,Math.round((mirror?size:w)*scale));frame.height=Math.max(1,Math.round((mirror?size:h)*scale));
 const c=frame.getContext('2d');
 if(mirror){c.translate(frame.width,0);c.scale(-1,1);c.drawImage(source,(w-size)/2,(h-size)/2,size,size,0,0,frame.width,frame.height)}
 else c.drawImage(source,0,0,frame.width,frame.height);
 if(tripCapture&&mirror){
  photos[side]={raw:frame};
  if(side<2){
   side++;frame=null;canvas.width=canvas.height=1;
   [...slots,'depth'].forEach((k,n)=>$(k).setAttribute('aria-pressed',String(side===n)));
   layout('live');summary();message('다음 방향을 준비한 뒤 촬영하세요. 카메라는 계속 켜져 있습니다.');return;
  }
  tripCapture=false;release();choose(0);message('세 방향 촬영 완료 · 각 사진의 측정값과 기준점을 확인하세요.');return;
 }
 release();turn++;layout('still');canvas.width=frame.width;canvas.height=frame.height;
 photos[side]={raw:frame};summary();draw();if(side)begin('side');else analyse(turn);
}
function shoot(){
 if(!video.videoWidth){message('영상이 보이면 다시 눌러 주세요.',true);return}
 const id=turn;
 let n=$('timer').checked?3:0;
 $('shoot').disabled=true;
 function snap(){
  if(turn!==id)return;
  if(n){$('counter').textContent=n--;show('counter',true);timerId=setTimeout(snap,1000);return}
  try{still(video,video.videoWidth,video.videoHeight,true)}
  catch{reset();message('촬영하지 못했습니다. 다시 시도해 주세요.',true)}
 }
 snap();
}
async function analyse(id){
 message('이 기기에서 눈 위치를 찾습니다. 처음에는 조금 걸릴 수 있습니다.');
 let timer;
 try{
  const engine=await Promise.race([model(),new Promise((_,reject)=>timer=setTimeout(reject,18000))]);
  if(id!==turn)return;
  const result=engine.detect(frame);
  if(id===turn)present(Optics.read(result.faceLandmarks,frame.width,frame.height));
 }catch(e){
  if(id!==turn)return;
  message(e?.message&&/^[가-힣]/.test(e.message)?e.message:'자동 인식을 시작하지 못했습니다. 아래에서 홍채 위치를 직접 표시할 수 있습니다.',true);
 }finally{clearTimeout(timer)}
}
function draw(data=null){
 if(!frame)return;
 ctx.drawImage(frame,0,0);
 const unit=Math.max(canvas.width,canvas.height)/355;
 function line(a,b){ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle='#2229';ctx.lineWidth=3*unit;ctx.stroke();ctx.strokeStyle='#fff';ctx.lineWidth=1.4*unit;ctx.stroke()}
 function dot(p){ctx.beginPath();ctx.arc(p.x,p.y,3*unit,0,2*Math.PI);ctx.fillStyle='#8f652a';ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=1.4*unit;ctx.stroke()}
 if(photo()?.scalePoints?.length===2 && action!=='ruler'){const [a,b]=photo().scalePoints;line(a,b);dot(a);dot(b)}
 if(data){line(data.l,data.r);dot(data.l);dot(data.r);if(data.edges)data.edges.forEach(dot)}
 else taps.forEach(dot);
 if(staffScan&&!side&&!manual){const f=photo();if(f?.centerPt)dot(f.centerPt);if(f?.nosePts){line(...f.nosePts);f.nosePts.forEach(dot)}}
}

function finish(){
 action='';manual=false;taps=[];show('manual',false);show('cal',false);show('mark',true);show('ruler',true);show('widthMark',!side&&!staffScan);show('staffWidth',staffScan&&!side);show('next',!staffScan);
 $('ruler').textContent=photo().scale?'자 기준 다시 지정':'사진 속 자로 보정';
}
function present(result){
 const f=photo();f.auto=result;f.mobileRef=null;scanTransferButton.hidden=true;
 if(action==='iris')f.hand=true;
 finish();draw(result);
 const w=result.edges?dist(...result.edges):null;
 const frac=w/Math.min(frame.width,frame.height);
 if(w&&(frac<.36||frac>.6)){
  show('result',false);show('next',false);show('ruler',staffScan);
  f.summary='거리 조정 필요';summary();
  message(frac<.36?'얼굴이 너무 작습니다. 조금 더 가까이에서 찍으세요.':'얼굴이 너무 큽니다. 조금 더 멀리서 찍으세요.',true);return
 }
 const pd=f.scale?dist(result.l,result.r)*f.scale:result.pd;
 const fw=f.scale?(w?w*f.scale:null):result.fw;
 if(pd<35||pd>95||(fw!=null&&(fw<75||fw>240))){
  show('result',false);show('next',false);f.summary='눈금 확인';summary();message('자 길이와 두 눈금 위치를 확인하세요.',true);return
 }
 show('result',true);show('fwBox',!!fw);
 $('pd').textContent=pd.toFixed(1)+' mm';$('fw').textContent=fw?fw.toFixed(0)+' mm':'';
 $('desc').textContent='두 점이 홍채 중심에 놓였는지 확인하세요.';
 $('caution').textContent=(f.scale?'사진 속 자로 환산한 2D 추정치입니다.':'홍채 지름 11.7 mm를 가정했습니다.')+' 원거리 PD나 제작용으로 사용하지 마세요.';
 message((f.hand?'직접 표시':'홍채 자동 인식')+(f.scale?' · 자 기준':' · 홍채 기준'));
 f.summary='PD '+pd.toFixed(1)+(fw?' / 폭 '+fw.toFixed(0):'')+' mm'+(f.scale?' (자)':' (추정)');summary();
 if(scanTransfer&&side===0&&Number.isFinite(fw)&&fw>=120&&fw<=155&&Number.isFinite(pd)&&pd>=35&&pd<=95){f.mobileRef={face:Math.round(fw*10)/10,pd:Math.round(pd*10)/10,method:f.scale?'ruler':'iris'};scanTransferButton.hidden=false;}
}
function sideResult(){
 finish();const f=photo(),[a,b]=f.sidePts;
 const d=dist(a,b), v=f.scale?(d*f.scale).toFixed(1)+' mm':Math.round(d)+' px';
 draw({l:a,r:b});show('metric',true);
 $('metric').textContent='눈꼬리 → 귀 위쪽  '+v;
 message(f.scale?'자로 환산한 2D 직선거리 · 실제 템플 길이와 다릅니다.':'사진상 거리입니다. mm 환산에는 사진 속 자가 필요합니다.');
 f.summary=v+(f.scale?' (자)':'');summary();
}
const prompts={
 center:['얼굴 폭을 잰 높이에서 정면 중앙점'],
 nose:['화면 왼쪽 코 윤곽점','같은 높이의 오른쪽 코 윤곽점'],
 widthOnly:['화면 왼쪽 얼굴 윤곽점','같은 높이의 오른쪽 얼굴 윤곽점'],
 width:['화면 왼쪽 얼굴 윤곽점','같은 높이의 오른쪽 윤곽점'],
 iris:['화면 왼쪽 홍채의 왼쪽 끝','화면 왼쪽 홍채의 오른쪽 끝','화면 오른쪽 홍채의 왼쪽 끝','화면 오른쪽 홍채의 오른쪽 끝'],
 side:['눈 바깥쪽 눈꼬리','귀 위쪽이 머리와 만나는 점'],
 ruler:['자의 시작 눈금','입력한 길이만큼 떨어진 끝 눈금']
};
function updatePrompt(){
 $('undo').disabled=!taps.length;
 const a=prompts[action];$('step').textContent=(taps.length+1)+'/'+a.length+'   '+a[taps.length]+'을 누르세요.';draw();
}
function begin(kind){
 if(!frame)return;
 turn++;action=kind;manual=true;taps=[];
 for(const k of ['result','metric','mark','ruler','next','widthMark','staffWidth','staffExtra'])show(k,false);
 show('manual',true);show('cancelMark',kind!=='side'||!!photo().sidePts);show('cal',kind==='ruler');
 $('desc').textContent='사진을 두 손가락으로 확대할 수 있습니다.';
 message(kind==='center'?'얼굴 폭을 잰 높이에서 기준이 되는 중앙점을 표시하세요.':kind==='nose'?'같은 높이의 코 양끝을 표시하세요. 실제 브리지 접촉 치수는 아닙니다.':['width','widthOnly'].includes(kind)?'눈높이 근처에서 양쪽 얼굴 윤곽을 짚으세요.':kind==='iris'?'각 홍채와 흰자의 경계를 표시하세요.':kind==='side'?'옆모습에서 두 점을 표시하세요.':'입력한 기준 길이와 실제 눈금 간격을 맞추세요.');
 updatePrompt();
}
$('mark').onclick=()=>begin(side?'side':'iris');
$('widthMark').onclick=()=>begin('width');$('staffWidth').onclick=()=>begin('widthOnly');
$('ruler').onclick=()=>begin('ruler');
$('staffCenter').onclick=()=>{if(staffScan&&!side&&staffRecord()?.method==='ruler')begin('center')};$('staffNose').onclick=()=>{if(staffScan&&!side&&staffRecord()?.method==='ruler')begin('nose')};$('staffClearExtra').onclick=()=>{if(staffScan&&!side&&photo()){delete photo().centerPt;delete photo().nosePts;if(photo().auto)present(photo().auto);else manualFrontResult()}};
$('undo').onclick=()=>{taps.pop();updatePrompt()};
$('next').onclick=()=>side===2?$('recap').scrollIntoView({block:'center'}):choose(side+1);
$('wipe').onclick=wipe;
[...slots,'depth'].forEach((k,i)=>$(k).onclick=()=>choose(i));
canvas.addEventListener('click',e=>{
 if(!manual||!frame)return;
 const rect=canvas.getBoundingClientRect(),k=Math.min(rect.width/canvas.width,rect.height/canvas.height);
 const x=(e.clientX-rect.left-rect.width/2)/k+canvas.width/2,y=(e.clientY-rect.top-rect.height/2)/k+canvas.height/2;
 if(x<0||y<0||x>canvas.width||y>canvas.height)return;
 taps.push({x,y});
 if(taps.length<prompts[action].length){updatePrompt();return}
 try{
  if(action==='iris') {present(Optics.estimate(taps));return}
  if(['center','nose'].includes(action)){
   const f=photo(),current=staffRecord(),edges=f?.manualWidth||f?.auto?.edges;
   if(!staffScan||side||current?.method!=='ruler')throw Error('정면 얼굴 폭과 기준자 보정을 먼저 확인하세요.');
   const key=action==='center'?'centerPt':'nosePts',previous=f[key];
   f[key]=action==='center'?taps[0]:taps.slice();
   const extra=frontPhotoDetail(f,edges,dist(...edges)*f.scale);
   if((action==='center'?extra.imageLeftMm:extra.noseWidthMm)==null){if(previous)f[key]=previous;else delete f[key];throw Error(action==='center'?'얼굴 폭 양끝 사이 같은 높이의 중앙점을 표시하세요.':'얼굴 안쪽 같은 높이의 코 양끝을 확인하세요.');}
   if(f.auto)present(f.auto);else manualFrontResult();return;
  }
  const d=dist(...taps);
  if(d<Math.min(frame.width,frame.height)*.06)throw Error('두 점이 너무 가깝습니다. 다시 표시하세요.');
  const f=photo();
  if(action==='widthOnly'){
   if(taps[0].x>=taps[1].x||Math.abs(taps[0].y-taps[1].y)>.12*d)throw Error('왼쪽부터 두 점을 수평으로 짚어 주세요.');
   if(d/Math.min(frame.width,frame.height)<.36||d/Math.min(frame.width,frame.height)>.6)throw Error('얼굴 폭이 사진 짧은 변의 36~60%가 되도록 다시 촬영하세요.');
   f.manualWidth=taps.slice();delete f.centerPt;delete f.nosePts;if(f.auto)present(f.auto);else manualFrontResult();return;
  }
  if(action==='width'){
   if(taps[0].x>=taps[1].x||Math.abs(taps[0].y-taps[1].y)>.12*d)throw Error('왼쪽부터 두 점을 수평으로 짚어 주세요.');
   present(Optics.estimate(f.auto.pts,taps));return
  }
  if(action==='ruler'){
   const n=Number($('mm').value);if(!(n>=10&&n<=200))throw Error('기준 길이를 10~200 mm 사이로 입력하세요.');
   f.scale=n/d;f.scalePoints=taps;
  }else f.sidePts=taps;
  if(side)sideResult();else if(f.auto)present(f.auto);else if(staffScan)manualFrontResult();else throw Error('먼저 홍채를 표시하세요.')
 }catch(err){taps=[];message(err.message,true);updatePrompt()}
});
$('picker').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;
 reset();const id=turn;
 const url=URL.createObjectURL(file),img=new Image();
 message('사진을 열고 있습니다.');
 try{
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url});
  if(turn===id)still(img,img.naturalWidth,img.naturalHeight,false);
 }catch{if(turn===id){reset();message('사진을 열지 못했습니다. 다른 사진을 선택하세요.',true)}}
 finally{URL.revokeObjectURL(url)}
};
$('start').onclick=$('retry').onclick=()=>start(false);$('shoot').onclick=shoot;$('stop').onclick=$('erase').onclick=reset;
$('cancelCamera').onclick=()=>{if(view==='opening'){reset();message('카메라 요청을 중단했습니다. 다시 켜거나 사진을 선택하세요.')}};
window.addEventListener('pagehide',wipe);
$('cancelMark').onclick=()=>{
 if(side&&!photo().sidePts){message('두 점을 표시하거나 다시 찍기를 누르세요.');taps=[];updatePrompt();return}
 choose(side);
};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(view==='live'||view==='opening'))reset()});
choose(0);
if(staffScan){show('staffTripPanel',true);$('staffTripStart').onclick=()=>{if(photos.some(Boolean)&&!window.confirm('기존 얼굴 사진을 지우고 세 방향을 새로 촬영할까요?'))return;photos.forEach((p,i)=>{if(p)p.raw.width=p.raw.height=1;photos[i]=null});choose(0);start(true);};$('staffTripReview').onclick=()=>{const i=photos.findIndex(Boolean);if(i>=0){choose(i);$('title').scrollIntoView({block:'start'})}};$('staffReviewNext').onclick=()=>{if(side<2){choose(side+1);$('title').scrollIntoView({block:'start'})}else $('staffFace').scrollIntoView({block:'start'})};show('staffFace',true);show('staffSample',scanDemo);$('staffSample').onclick=()=>{wipe();side=0;frame=document.createElement('canvas');frame.width=frame.height=400;const c=frame.getContext('2d');c.fillStyle='#edeae4';c.fillRect(0,0,400,400);c.strokeStyle='#5b625d';c.lineWidth=2;c.beginPath();c.ellipse(200,199,96,132,0,0,Math.PI*2);c.stroke();c.beginPath();c.moveTo(104,199);c.lineTo(296,199);c.stroke();c.strokeRect(320,160,26,68);for(let y=160;y<=228;y+=17){c.beginPath();c.moveTo(320,y);c.lineTo(335,y);c.stroke()}c.font='13px sans-serif';c.fillStyle='#333';c.fillText('50 mm',310,246);photos[0]={raw:frame,manualWidth:[{x:104,y:199},{x:296,y:199}],scale:50/68,scalePoints:[{x:333,y:160},{x:333,y:228}],example:true};layout('still');canvas.width=canvas.height=400;manualFrontResult();};$('staffTripSample').onclick=()=>{
 if(photos.some(Boolean)&&!window.confirm('기존 얼굴 사진을 지우고 세 방향 가상 샘플을 열까요?'))return;
 // Do not mix synthetic geometry with a real customer, or clear separate 3D records.
 photos.forEach((p,i)=>{if(p)p.raw.width=p.raw.height=1;photos[i]=null});
 for(let i=0;i<3;i++){
  const raw=document.createElement('canvas');raw.width=raw.height=400;const c=raw.getContext('2d');
  c.fillStyle='#edeae4';c.fillRect(0,0,400,400);c.strokeStyle='#5b625d';c.lineWidth=2;
  if(i===0){c.beginPath();c.ellipse(200,199,96,132,0,0,Math.PI*2);c.stroke()}
  else{c.beginPath();c.ellipse(200,199,85,132,0,0,Math.PI*2);c.stroke();c.beginPath();c.moveTo(i===1?115:285,185);c.lineTo(i===1?85:315,209);c.lineTo(i===1?115:285,220);c.stroke()}
  const a=i===0?{x:104,y:199}:i===1?{x:134,y:180}:{x:146,y:180},b=i===0?{x:296,y:199}:i===1?{x:246,y:180}:{x:266,y:180};
  c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();
  c.strokeRect(320,160,26,68);for(let y=160;y<=228;y+=17){c.beginPath();c.moveTo(320,y);c.lineTo(335,y);c.stroke()}
  c.fillStyle='#333';c.font='13px sans-serif';c.fillText('50 mm',310,246);c.fillText(labels[i]+' · SAMPLE',16,24);
  photos[i]={raw,scale:50/68,scalePoints:[{x:333,y:160},{x:333,y:228}],example:true,...(i===0?{manualWidth:[a,b],centerPt:{x:198,y:199},nosePts:[{x:184,y:214},{x:216,y:214}]}:{sidePts:[a,b],summary:(dist(a,b)*50/68).toFixed(1)+' mm (가상)'})};
 }
 choose(0);$('staffFace').scrollIntoView({block:'start'});
};$('staffTransfer').onclick=()=>{const record=staffRecord();if(!record||photos.some(p=>p?.example)||!staffContext||scanDemo||tripCapture)return;try{sessionStorage.setItem(staffRefKey,JSON.stringify({context:staffContext,record,at:Date.now()}));location.assign(scanReturn()+'&faceRef=1')}catch{message('고객 참고값 전달 실패. 사진은 전송하지 않았습니다.',true)}};staffSummary();}

scanTransferButton.onclick=()=>{const ref=side===0?photo()?.mobileRef:null;if(!ref||scanTransferButton.hidden)return;try{sessionStorage.setItem('bv.mobile.photoCandidate.v1',JSON.stringify({...ref,at:Date.now(),...(scanScopedRole?{entry:'scoped',mode:scanDemo?'demo':'live'}:{})}));location.assign(scanReturn(true));}catch{message('이 브라우저에서 임시 참고값을 전달하지 못했습니다. 숫자를 직접 입력하세요.',true);}};
