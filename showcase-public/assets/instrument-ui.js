// Local reception and preview only. No raw image/text uploads or device writes.
'use strict';
const BVInstrumentUI=(()=>{
 const I=BVInstrument;
 function mount(api){
  const $=id=>document.getElementById(id),say=(id,t)=>$(id).textContent=t,show=(id,b)=>$(id).hidden=!b;
  const root=$('instrumentPanel');let version=0,stage=null,pending=null,received=null,photoUrl=null,port=null,reader=null,job=null,stopRequested=false;
  const enabled=()=>stage&&!api.locked()&&api.session();
  const kind=()=>stage?.startsWith('objective-')?'autoref':'lensmeter';
  function invalidate(){pending=null;$('instrumentPreview').replaceChildren();show('instrumentReview',false);$('instrumentChecked').checked=false;$('instrumentApply').disabled=true}
  function releasePhoto(){if(photoUrl)URL.revokeObjectURL(photoUrl);photoUrl=null;$('instrumentImage').removeAttribute('src');show('instrumentImage',false);$('instrumentPhoto').value=''}
  function cleanText(){received=null;$('instrumentText').readOnly=false;$('instrumentText').value='';$('instrumentFile').value='';$('instrumentSource').disabled=false;$('instrumentSource').value='clipboard';invalidate()}
  async function disconnect(){stopRequested=true;try{await reader?.cancel()}catch{}}
  function clear(){version++;stage=null;disconnect();if(port&&!job){try{port.close().catch(()=>{})}catch{}port=null}cleanText();releasePhoto();$('serialVerified').checked=false;for(const id of ['serialBaud','serialBits','serialStops','serialParity','serialFlow'])$(id).value='';say('instrumentMsg','');show('instrumentPanel',false)}
  function activate(s){clear();if(s&&(/^(objective|lensmeter)-[RL]$/.test(s))){stage=s;show('instrumentPanel',true);say('instrumentKind',I.instruments[kind()]);$('serialConnect').disabled=!navigator.serial||!!job;$('serialStop').disabled=true;show('serialUnsupported',!navigator.serial)}}
  function setReceived(text,source){received=source;$('instrumentText').value=text;$('instrumentText').readOnly=true;$('instrumentSource').disabled=true;invalidate();say('instrumentMsg',I.sources[source]+' 수신 · 아직 저장하지 않았습니다. 미리보기 후 원본을 대조하세요.')}
  $('instrumentClear').onclick=()=>{if(enabled()&&!job){cleanText();releasePhoto();say('instrumentMsg','')}};
  $('instrumentText').oninput=invalidate;$('instrumentSource').onchange=invalidate;
  $('instrumentFile').onchange=async e=>{const file=e.target.files?.[0],v=version; e.target.value='';if(!file||!enabled()||job)return;try{if(file.size>I.maxBytes)throw Error('최대 16 KiB 텍스트만 지원합니다.');const text=await file.text();if(v!==version||!enabled())return;setReceived(text,'file')}catch(err){if(v===version)say('instrumentMsg',err.message)}};
  $('instrumentPhoto').onchange=e=>{const file=e.target.files?.[0];if(!file||!enabled())return;releasePhoto();if(!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)||file.size>12*1024*1024){say('instrumentMsg','12MB 이하의 사진만 확인할 수 있습니다.');return}photoUrl=URL.createObjectURL(file);$('instrumentImage').src=photoUrl;show('instrumentImage',true);if(!received){$('instrumentSource').value='ocr';invalidate()}say('instrumentMsg','사진은 이 창에서만 확인합니다. PC의 로컬 OCR 또는 기기 자체 텍스트 추출 결과를 붙여넣고, 사진과 모든 숫자를 대조하세요. 사진은 서버에 전송하지 않습니다.')};
  $('instrumentPreviewBtn').onclick=()=>{if(!enabled()||job)return;try{
   const source=received||$('instrumentSource').value,parsed=I.parse($('instrumentText').value,kind(),source,api.rx);
   pending={version,stage,session:api.session(),parsed,batch:crypto.randomUUID()};const out=$('instrumentPreview');out.replaceChildren();
   for(const r of parsed.readings){const line=document.createElement('div');line.className='trial';line.textContent='행 '+r.row+' · '+(r.eye==='R'?'우안 (OD)':'좌안 (OS)')+' · 회차 '+r.reading+' · SPH '+r.rx.S+' / CYL '+r.rx.C+' / AXIS '+(r.rx.A===null?'미기록':r.rx.A);out.append(line)}
   show('instrumentReview',true);$('instrumentChecked').checked=false;$('instrumentApply').disabled=true;say('instrumentMsg',I.sources[source]+' 후보 '+parsed.readings.length+'개. 원본과 고객·눈·부호·축을 대조하세요. 평균/추정값은 생성하지 않습니다.');
  }catch(err){invalidate();say('instrumentMsg',err.message)}};
  $('instrumentChecked').onchange=()=>{$('instrumentApply').disabled=!pending||!$('instrumentChecked').checked||!enabled()};
  $('instrumentApply').onclick=()=>{const p=pending;if(!enabled()||!p||p.version!==version||p.stage!==stage||p.session!==api.session()||!$('instrumentChecked').checked)return;try{api.onImport(p);cleanText();releasePhoto();say('instrumentMsg','원본 시도를 추가했습니다. 확인할 실제 장비값을 아래 목록에서 선택해 대조 확인하세요.')}catch(err){say('instrumentMsg',err.message)}};
  $('serialConnect').onclick=async()=>{
   if(!enabled()||job||!navigator.serial||port)return;
   let settings;try{if(!$('serialVerified').checked)throw Error('해당 장비 설명서의 출력 규약과 포트 설정을 확인하세요.');settings=I.serialSettings({baudRate:+$('serialBaud').value,dataBits:+$('serialBits').value,stopBits:+$('serialStops').value,parity:$('serialParity').value,flowControl:$('serialFlow').value})}catch(err){say('instrumentMsg',err.message);return}
   const v=version,session=api.session();stopRequested=false;cleanText();$('serialConnect').disabled=true;$('serialStop').disabled=false;say('instrumentMsg','장비 포트를 선택하세요. 이 기능은 데이터를 읽기만 하며 명령을 보내지 않습니다.');
   job=(async()=>{let acc=I.buffer();try{
    const selected=await navigator.serial.requestPort();if(v!==version||session!==api.session()||stopRequested)return;
    port=selected;await port.open(settings);if(v!==version||stopRequested||!enabled())return;
    if(!port.readable)throw Error('장비 수신 스트림이 없습니다.');reader=port.readable.getReader();
    say('instrumentMsg','수신 대기 · 장비의 출력 조작 후 수신 종료를 누르세요. (직접 포트/제조사 규약 검증은 별도)');
    while(!stopRequested){const {value,done}=await reader.read();if(done)break;if(value){acc.push(value);if(v===version)say('instrumentMsg',acc.bytes+' bytes 수신 · 원본을 다 받으면 수신 종료를 누르세요.')}}
    if(v===version&&session===api.session()&&enabled()){const raw=acc.finish();if(raw.trim())setReceived(raw,'serial');else say('instrumentMsg','수신된 데이터가 없습니다. 장비 출력 설정을 확인하세요.')}
   }catch(err){if(v===version){cleanText();say('instrumentMsg','수신 실패: '+(err.message||'장비 포트 확인 필요'))}}
   finally{try{reader?.releaseLock()}catch{}reader=null;try{await port?.close()}catch{}port=null;job=null;if(stage){$('serialConnect').disabled=!navigator.serial||api.locked();$('serialStop').disabled=true;}}})();
   await job;
  };
  $('serialStop').onclick=disconnect;
  window.addEventListener('pagehide',clear);
  return {activate,clear,disconnect};
 }
 return {mount}
})();
