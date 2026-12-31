'use strict';
(()=>{
 const C=BVChart,$=id=>document.getElementById(id),token=new URLSearchParams(location.search).get('token'),peer=opener;
 const q=new URLSearchParams(location.search);
 if(q.get('station')==='1'&&q.get('demo')==='1')$('displayDemoNotice').hidden=false;
 const linked=peer&&/^[a-f0-9-]{36}$/i.test(token||'');
 let active=false,cal=null,signature=null,referenceSignature=null,session=null,lastSeen=Date.now(),seq=0;
 const sig=()=>JSON.stringify([innerWidth,innerHeight,devicePixelRatio,visualViewport?.width,visualViewport?.height,visualViewport?.scale,screen.width,screen.height,screen.availLeft,screen.availTop,screenX,screenY,!!document.fullscreenElement]);
 const metadata=()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,screenWidth:screen.width,screenHeight:screen.height,x:screenX,y:screenY,viewportWidth:visualViewport?.width??innerWidth,viewportHeight:visualViewport?.height??innerHeight,scale:visualViewport?.scale??1,fullscreen:!!document.fullscreenElement});
 function send(type,extra={}){if(linked&&!peer.closed)peer.postMessage({type,token,...extra},location.origin)}
 function blank(){ $('displayTarget').hidden=true }
 function fullscreenLabel(){$('displayFullscreen').textContent=document.fullscreenElement?'전체화면 종료':'환자 화면 전체화면'}
 function reference(){blank();fullscreenLabel();referenceSignature=sig();$('displayReference').hidden=false;$('displayState').hidden=false;$('displayState').textContent='실제 환자 화면을 보정하세요.'}
 function invalidate(){if(!active)return;active=false;blank();$('displayState').hidden=false;$('displayState').textContent='화면 보정이 변경되었습니다. 검사자에게 알려주세요.';send('DISPLAY_INVALID',{session});reference()}
 function verify(){if(active&&sig()!==signature){invalidate();return false}return active}
 if(!linked){$('displayReference').hidden=true;return}
 reference();send('DISPLAY_READY',{meta:metadata()});
 $('displayFullscreen').onclick=async()=>{if(active)return;try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.fullscreenEnabled&&document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else $('displayState').textContent='브라우저의 전체화면 기능을 사용한 뒤 다시 실측하세요.'}catch{$('displayState').textContent='전체화면 전환 실패 · 브라우저 전체화면 기능으로 전환한 뒤 다시 실측하세요.'}};
 document.addEventListener('fullscreenchange',()=>{fullscreenLabel();if(active)invalidate();else {referenceSignature=sig();send('DISPLAY_READY',{meta:metadata()})}});
 window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==peer||e.data?.token!==token)return;
  const m=e.data;lastSeen=Date.now();
  if(m.type==='DISPLAY_PING'){if(active)verify();send('DISPLAY_PONG',{session,active,seq,meta:metadata()});return}
  if(m.type==='DISPLAY_REFERENCE'){active=false;session=null;reference();send('DISPLAY_READY',{meta:metadata()});return}
  if(m.type==='DISPLAY_ARM'){try{
   const c=C.calibration(m.calibration);if(c.dpr!==devicePixelRatio||JSON.stringify(metadata())!==JSON.stringify(m.meta)||typeof m.session!=='string')throw Error();
   cal=c;session=m.session;seq=0;signature=sig();active=true;$('displayReference').hidden=true;$('displayState').hidden=true;blank();send('DISPLAY_ARMED',{session});
  }catch{active=false;reference();send('DISPLAY_INVALID',{session:m.session})}return}
  if(m.session!==session||!verify())return;
  if(m.type==='DISPLAY_BLANK'){blank();send('DISPLAY_BLANKED',{session,seq});return}
  if(m.type==='DISPLAY_PRESENT'){try{
   if(!Number.isSafeInteger(m.seq)||m.seq!==seq+1||!C.dirs(m.chartType).includes(m.direction))throw Error();const t=C.target(cal,m.level);
   if(!t.renderable||t.widthCss>innerWidth-4||t.heightCss>innerHeight-4)throw Error();
   BVChartRender.draw($('displayTarget'),t,m.direction,m.chartType);seq=m.seq;send('DISPLAY_SHOWN',{session,seq});
  }catch{invalidate()}}
 });
 function viewportChanged(){if(active)verify();else if(sig()!==referenceSignature){referenceSignature=sig();send('DISPLAY_READY',{meta:metadata()})}}
 window.addEventListener('resize',viewportChanged);visualViewport?.addEventListener('resize',viewportChanged);
 window.addEventListener('pagehide',()=>{blank();send('DISPLAY_INVALID',{session})});
 setInterval(()=>{if(active&&(peer.closed||Date.now()-lastSeen>3000))invalidate();else if(active)verify();else if(sig()!==referenceSignature){referenceSignature=sig();send('DISPLAY_READY',{meta:metadata()})}},400);
})();
