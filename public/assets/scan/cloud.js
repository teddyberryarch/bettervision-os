'use strict';
// Reads positions only. Ignore texture paths, file references, normals and faces.
const BVCloud=(()=>{
 function check(ok){if(!ok)throw Error('지원하지 않는 파일 형식이나 좌표입니다.')}
 function load(buf,ext){
  check(buf.byteLength<=45*1024*1024);
  const bytes=new Uint8Array(buf),decode=a=>new TextDecoder().decode(a);
  let data=new Float32Array(3*2048),n=0;
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  function add(x,y,z){
   check(n<2000000&&Number.isFinite(x+y+z)&&Math.max(Math.abs(x),Math.abs(y),Math.abs(z))<1e7);
   if(n*3===data.length){const next=new Float32Array(data.length*2);next.set(data);data=next}
   data[3*n]=x;data[3*n+1]=y;data[3*n+2]=z;
   for(let j=0;j<3;j++){const v=data[3*n+j];if(v<lo[j])lo[j]=v;if(v>hi[j])hi[j]=v}
   n++;
  }
  if(ext==='obj'){
   for(const m of decode(bytes).matchAll(/^[ \t]*v[ \t]+([^\s]+)[ \t]+([^\s]+)[ \t]+([^\s]+)/gm))add(+m[1],+m[2],+m[3]);
  }else{
   check(ext==='ply');
   const head=decode(bytes.subarray(0,65536)),match=/^end_header[ \t]*\r?\n/m.exec(head);
   check(match&&/^ply\r?\n/.test(head));
   const header=head.slice(0,match.index+match[0].length);
   const offset=new TextEncoder().encode(header).length;
   const fmt=/^format (\w+) 1\.0\s*$/m.exec(header)?.[1],first=/^element\s+(\w+)\s+(\d+)/m.exec(header);
   check(first?.[1]==='vertex'&&+first[2]<=2e6&&['ascii','binary_little_endian','binary_big_endian'].includes(fmt));
   const fields={},types={char:[1,'Int8'],uchar:[1,'Uint8'],short:[2,'Int16'],ushort:[2,'Uint16'],int:[4,'Int32'],uint:[4,'Uint32'],float:[4,'Float32'],double:[8,'Float64']};
   let stride=0,idx=0;
   for(const line of header.slice(first.index+first[0].length).split(/\r?\n/)){
    const [tag,type,key]=line.trim().split(/\s+/);
    if(tag==='element')break;
    if(tag!=='property')continue;
    check(Object.hasOwn(types,type));const [size,t]=types[type];fields[key]={idx:idx++,offset:stride,t};stride+=size;
   }
   const {x,y,z}=fields;check(x&&y&&z);
   if(fmt==='ascii'){
    const lines=decode(bytes.subarray(offset)).matchAll(/[^\n\r]+/g);
    for(let i=0;i<+first[2];i++){
     const row=lines.next().value?.[0].trim().split(/\s+/);check(row&&row.length>=idx);add(+row[x.idx],+row[y.idx],+row[z.idx]);
    }
   }else{
    const dv=new DataView(buf),little=fmt==='binary_little_endian';check(offset+stride*(+first[2])<=buf.byteLength);
    for(let pos=offset;pos<offset+stride*(+first[2]);pos+=stride){
     const get=f=>dv['get'+f.t](pos+f.offset,little);
     add(get(x),get(y),get(z));
    }
   }
  }
  const center=lo.map((a,i)=>(a+hi[i])/2),span=hi.map((a,i)=>a-lo[i]);
  check(n>=3&&Math.hypot(...span)>1e-8);
  return {data:data.subarray(0,3*n),n,center,span};
 }
 function length(data,a,b){return Math.hypot(data[3*a]-data[3*b],data[3*a+1]-data[3*b+1],data[3*a+2]-data[3*b+2])}
 function packet(text){
  check(text.length<4096);
  const r=JSON.parse(text);
  check(r?.format==='BV-FIT-1'&&r.samples===12);
  for(const [k,min,max] of [['gapMM',40,85],['distanceMM',350,450],['rangeMM',0,2],['width8MM',60,220],['width14MM',60,220],['relief8MM',-20,60],['relief14MM',-20,60]]){
   check(Number.isFinite(r[k])&&r[k]>=min&&r[k]<=max)
  }
  return r;
 }
 return {load,length,packet}
})();
if(typeof module!=='undefined')module.exports=BVCloud;
let clearCloud;
if(typeof document!=='undefined')(()=>{
 const el=id=>document.getElementById(id),cv=el('modelCanvas'),c=cv.getContext('2d'),size=cv.width;
 let model=null,points=[],request=0,raf=null,ids=null;
 const notes=new Map();
 el('keep3').onclick=()=>{
  const factor=Number(el('units').value);
  if(!model||!factor||points.length!==2){el('dist3').textContent='원본 단위와 측정할 두 점을 확인하세요.';return}
  const v=BVCloud.length(model.data,...points)*factor;
  if(!(v>0&&v<=350)){el('dist3').textContent='단위와 두 점을 확인하세요.';return}
  notes.set(el('cloudLabel').value,v);
  el('cloudNotes').textContent=Array.from(notes,([k,x])=>k+'  '+x.toFixed(1)+' mm').join('\n');
 };
 function result(){
  let out=points.length?'다른 한 점을 누르세요.':'첫 번째 점을 누르세요.';
  if(points.length===2){
   const d=BVCloud.length(model.data,...points),factor=Number(el('units').value);
   out=factor?'두 점 사이 '+(d*factor).toFixed(1)+' mm · 3D 직선거리':'원본 좌표 거리 '+d.toPrecision(5)+' · 단위를 선택하세요.';
  }
  el('dist3').textContent=out;
 }
 function render(){
  if(!model)return;
  const {center,data,n,span}=model,rx=+el('pitch').value*Math.PI/180,ry=+el('yaw').value*Math.PI/180;
  const cp=Math.cos(rx),sp=Math.sin(rx),cy=Math.cos(ry),sy=Math.sin(ry),scale=.91*size/Math.hypot(...span);
  const zbuf=new Float32Array(size*size).fill(-Infinity);
  ids=new Int32Array(size*size).fill(-1);
  const img=c.createImageData(size,size),pixels=img.data;
  new Uint32Array(pixels.buffer).fill(0xff232422);
  const step=Math.max(1,Math.ceil(n/240000));
  function project(i){
   const x=data[3*i]-center[0],y=data[3*i+1]-center[1],z=data[3*i+2]-center[2],a=-sy*x+cy*z;
   return [Math.round(size/2+scale*(cy*x+sy*z)),Math.round(size/2-scale*(cp*y-sp*a)),scale*(sp*y+cp*a)]
  }
  const r=n<50000?2:1;
  for(let i=0;i<n;i+=step){
   const [x,y,z]=project(i);
   for(let yy=y-r;yy<=y+r;yy++)for(let xx=x-r;xx<=x+r;xx++){
    const k=yy*size+xx;if(z<=zbuf[k])continue;ids[k]=i;zbuf[k]=z;
    const t=160+z*.29;
    pixels[k*4]=t+18;pixels[k*4+1]=t+4;pixels[k*4+2]=t-17
   }
  }
  c.putImageData(img,0,0);c.strokeStyle='white';c.lineWidth=3;
  if(points.length===2){c.beginPath();points.forEach((i,j)=>{const [x,y]=project(i);if(j)c.lineTo(x,y);else c.moveTo(x,y)});c.stroke()}
  for(const i of points){const [x,y]=project(i);c.beginPath();c.arc(x,y,8,0,2*Math.PI);c.fillStyle='#a15824';c.fill();c.stroke()}
  result();
 }
 function schedule(){cancelAnimationFrame(raf);raf=requestAnimationFrame(render)}
 function clear(){
  notes.clear();el("cloudNotes").textContent="";request++;cancelAnimationFrame(raf);model=null;ids=null;points=[];
  el('viewer').hidden=true;cv.width=size;
  el('cloudFile').value=el('dist3').textContent=el('units').value='';
  el('pitch').value=el('yaw').value=0;el('cloudState').textContent='압축을 푼 파일 한 개 · 최대 45 MB';
 }
 el('cloudFile').onchange=async event=>{
  const f=event.target.files[0];if(!f)return;
  clear();const id=request;el('cloudState').textContent='좌표를 읽는 중입니다.';
  try{
   if(f.size>45*1024*1024)throw Error();
   const buf=await f.arrayBuffer();if(id!==request)return;
   model=BVCloud.load(buf,f.name.split('.').pop().toLowerCase());
   el('cloudState').textContent=model.n.toLocaleString()+'개 점 · 원본 축 범위 '+model.span.map(x=>+x.toPrecision(4)).join(' × ');
   el('viewer').hidden=false;render()
  }catch{if(id===request){clear();el('cloudState').textContent='파일을 읽지 못했습니다. 압축을 푼 OBJ 또는 PLY 파일로 다시 시도하세요. 최대 45 MB, 200만 점입니다.'}}
 };
 cv.addEventListener('click',event=>{
  if(!model||!ids)return;
  const rect=cv.getBoundingClientRect(),x=Math.round((event.clientX-rect.left)*size/rect.width),y=Math.round((event.clientY-rect.top)*size/rect.height);
  let best=150,idx=-1;
  for(let j=Math.max(0,y-12);j<Math.min(size,y+13);j++)for(let i=Math.max(0,x-12);i<Math.min(size,x+13);i++){
   const d=(i-x)**2+(j-y)**2,id=ids[j*size+i];
   if(id>=0&&d<best){best=d;idx=id}
  }
  if(idx<0){el('dist3').textContent='점이 보이는 영역을 눌러 주세요.';return}
  if(points.length===2)points=[];
  if(points[0]!==idx)points.push(idx);render()
 });
 el('units').onchange=()=>{notes.clear();el('cloudNotes').textContent='';result()};el('yaw').oninput=el('pitch').oninput=schedule;
 el('clearPins').onclick=()=>{points=[];render()};el('delete3').onclick=clear;
 el('parse').onclick=()=>{
  try{
   const t=BVCloud.packet(el('packet').value),v=k=>t[k+'MM'].toFixed(1);
   el('nativeOut').textContent='앱에서 가져온 시험값 · 12프레임\n동공 간격 '+v('gap')+' mm · 변동폭 '+v('range')+' mm\n센서 거리 '+v('distance')+' mm\n눈 중심 아래 8 / 14 mm의 모델 단면\n폭 '+v('width8')+' / '+v('width14')+' mm\n중앙 돌출 '+v('relief8')+' / '+v('relief14')+' mm\n조제·제조용 사용 금지';
   el('packet').value=''
  }catch{el('nativeOut').textContent='BVDepth의 한 번에 측정 결과를 확인하세요.'}
 };
 el('clearFit').onclick=()=>{el('packet').value=el('nativeOut').textContent=''};
 clearCloud=()=>{clear();el('clearFit').onclick()};
})();
