'use strict';
const FitKit=(()=>{
 const num=(v,a,b)=>{if(!['number','string'].includes(typeof v)||!String(v).trim()||!Number.isFinite(+v)||+v<a||+v>b)throw Error(a+'~'+b+' 범위의 숫자를 입력하세요.');return +v};
 const dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
 const labels={side:['편안함','조임','헐거움'],nose:['편안함','눌림','흘러내림'],ear:['편안함','당김','남음'],feel:['편안함','보통','불편함']};
 function fit(points,ref,front,size){
  if(points.length!==6||points.some(p=>!Number.isFinite(p?.x)||!Number.isFinite(p?.y)))throw Error('여섯 점이 필요합니다.');
  const [a,b,c,d,e,f]=points,base=dist(a,b),scale=num(ref,10,150)/base;
  if(base<size*.09||b.y<=a.y||Math.abs((b.x-a.x)/base)>.27)throw Error('세로 자를 위에서 아래로 길게 표시하세요.');
  const vy=(b.y-a.y)/base,vx=(b.x-a.x)/base;
  const along=(p,q)=>((q.x-p.x)*vx+(q.y-p.y)*vy)*scale;
  const across=(p,q)=>((q.x-p.x)*vy-(q.y-p.y)*vx)*scale;
  if(front){
   if(across(c,e)<18||Math.max(Math.abs(across(c,d)),Math.abs(across(e,f)))>6)throw Error('화면 왼쪽부터 각 동공 바로 아래 테를 표시하세요.');
   const h1=along(c,d),h2=along(e,f);
   if(Math.min(h1,h2)<1||Math.max(h1,h2)>70)throw Error('동공 아래 렌즈 가장자리와 기준 길이를 확인하세요.');
   return {h1,h2};
  }
  const up=along(c,d),gap=Math.abs(across(e,f)),tilt=Math.atan2(Math.abs(across(c,d)),up)*180/Math.PI;
  if(up<10||up>90||tilt>55||gap<1||gap>50||Math.abs(along(e,f))>5)throw Error('위아래 테의 순서와 각막 앞쪽 두 점의 높이를 확인하세요.');
  return {tilt,gap};
 }
 function rank(axis,ref){
  const sizes=axis.map(v=>num(v,1,240));if(sizes[0]>=sizes[1]||sizes[1]>=sizes[2])throw Error('샘플 치수를 S, M, L 순으로 작게부터 넣으세요.');
  const x=num(ref,1,240);return sizes.map((v,i)=>({code:'SML'[i],delta:v-x})).sort((a,b)=>Math.abs(a.delta)-Math.abs(b.delta))[0];
 }
 function options(key,r){
  const next=(i,change)=>'SML'['SML'.indexOf(key[i])+change];
  const side=labels.side.indexOf(r.side),ear=labels.ear.indexOf(r.ear),out=[];
  if(side>0&&next(0,side===1?1:-1))out.push(next(0,side===1?1:-1)+key[1]);
  if(ear>0&&next(1,ear===1?1:-1))out.push(key[0]+next(1,ear===1?1:-1));
  return out;
 }
 function transfer(rows,fav,after){
  const pick=r=>Object.fromEntries(Object.keys(labels).map(k=>{
   if(!labels[k].includes(r?.[k]))throw Error('착용감 네 항목을 모두 선택하세요.');return [k,r[k]]
  }));
  if(!rows.length||rows.length>9||!rows.some(r=>r.key===fav)||new Set(rows.map(x=>x.key)).size!==rows.length)throw Error('선호 조합을 선택하세요.');
  return {source:'manual',favorite:fav,choices:rows.map(r=>{if(!/^[SML]{2}$/.test(r.key))throw Error('조합을 확인하세요.');return {key:r.key,...pick(r)}}),after:after?pick(after):null};
 }
 return {num,fit,rank,options,transfer,labels}
})();
if(typeof module!=='undefined')module.exports=FitKit;
