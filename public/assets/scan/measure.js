"use strict";
const Optics=(()=>{
 const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 const center=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
 function estimate(pts,edges=null){
  if(!Array.isArray(pts)||pts.length!==4||![...pts,...(edges||[])].every(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error('두 눈이 선명하게 나온 사진을 사용하세요.');
  const [a,b,c,d]=pts;
  const left=distance(a,b),right=distance(c,d),dia=(left+right)/2;
  const l=center(a,b),r=center(c,d),gap=distance(l,r);
  if(Math.min(left,right)<5||Math.abs(left-right)>.2*dia)throw Error('두 홍채 크기가 다르게 잡혔습니다. 정면에서 다시 찍어 주세요.');
  if(!(a.x<b.x&&b.x<c.x&&c.x<d.x)||Math.abs(l.y-r.y)>.12*gap||Math.abs(a.y-b.y)>.32*left||Math.abs(c.y-d.y)>.32*right)throw Error('두 눈과 표시점을 수평으로 맞춰 주세요.');
  const pd=gap*11.7/dia,fw=edges?distance(...edges)*11.7/dia:null;
  if(pd<40||pd>85)throw Error('눈 위치가 불확실합니다. 다시 찍거나 표시점을 확인하세요.');
  return {pd,fw:fw>=90&&fw<=200?fw:null,l,r,pts,edges};
 }
 function read(faces,w,h){
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error('사진 크기를 확인할 수 없습니다.');
  if(!Array.isArray(faces)||!faces.length)throw Error('얼굴을 찾지 못했습니다. 밝은 곳에서 정면을 찍어 주세요.');
  if(faces.length!==1)throw Error('한 명만 나오도록 촬영해 주세요.');
  // Do not let missing nose/eyelid data bypass pose and open-eye guards via NaN.
  const required=[469,471,474,476,234,454,1,159,145,386,374],face=faces[0];
  if(!Array.isArray(face)||!required.every(i=>{const p=face[i];return p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1}))throw Error('얼굴 기준점이 충분하지 않습니다. 다시 촬영하거나 직접 표시하세요.');
  const px=i=>({x:face[i].x*w,y:face[i].y*h});
  const iris=[[px(469),px(471)],[px(474),px(476)]].map(t=>t.sort((a,b)=>a.x-b.x)).sort((a,b)=>a[0].x-b[0].x);
  const edges=[px(234),px(454)].sort((a,b)=>a.x-b.x);
  if(edges[0].x<.015*w||edges[1].x>.985*w||Math.abs(px(1).x-center(...edges).x)>distance(...edges)*.09)throw Error('양쪽 얼굴이 보이도록 정면을 향해 주세요.');
  if(Math.min(distance(px(159),px(145)),distance(px(386),px(374)))<.21*distance(...iris[0]))throw Error('눈을 뜬 상태로 다시 촬영해 주세요.');
  return estimate(iris.flat(),edges);
 }
 return {estimate,read};
})();
if(typeof module!=='undefined')module.exports=Optics;
