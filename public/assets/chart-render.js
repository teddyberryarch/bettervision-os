'use strict';
const BVChartRender=(()=>{
 function draw(n,t,d,type){
  n.width=t.bitmapW;n.height=t.bitmapH;n.style.width=t.widthCss+'px';n.style.height=t.heightCss+'px';
  const ctx=n.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,n.width,n.height);ctx.save();ctx.translate(n.width/2,n.height/2);ctx.scale(n.width/5,n.height/5);ctx.rotate(['right','down-right','down','down-left','left','up-left','up','up-right'].indexOf(d)*Math.PI/4);ctx.fillStyle='#000';
  if(type==='E'){ctx.fillRect(-2.5,-2.5,1,5);for(const y of [-2.5,-.5,1.5])ctx.fillRect(-2.5,y,5,1)}else{ctx.beginPath();ctx.arc(0,0,2.5,0,Math.PI*2);ctx.arc(0,0,1.5,0,Math.PI*2,true);ctx.fill('evenodd');ctx.fillStyle='#fff';ctx.fillRect(0,-.5,2.6,1)}
  ctx.restore();n.hidden=false
 }
 return {draw}
})();
