// BV-INSTRUMENT-1: strict, vendor-neutral, non-identifying observations.
// Manufacturer formats require verified model-specific adapters. No device commands.
'use strict';
const BVInstrument=(()=>{
 const adapter='BV-INSTRUMENT-1',max=60,maxBytes=16384;
 const instruments={autoref:'자동굴절검사기',lensmeter:'렌즈미터'};
 const sources={file:'파일',clipboard:'장비 출력 붙여넣기',serial:'직렬 수신',ocr:'OCR 후보 (검사자 대조)'};
 const fail=(m='눈·SPH·CYL·AXIS가 명시된 숫자 원본을 확인하세요.')=>{throw Error(m)};
 const validId=x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(x);
 const eye=x=>({R:'R',OD:'R','우':'R','우안':'R',L:'L',OS:'L','좌':'L','좌안':'L'})[x]||null;
 const fields={eye:['EYE','SIDE','눈','좌우'],reading:['READING','SAMPLE','회차'],S:['SPH','SPHERE','S','구면'],C:['CYL','CYLINDER','C','원주'],A:['AXIS','AX','A','축']};
 const keys=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
 const normalize=s=>s.trim().toUpperCase().replace(/−/g,'-');
 function parse(text,kind,source,rx){
  if(!Object.hasOwn(instruments,kind)||!Object.hasOwn(sources,source)||typeof text!=='string'||new TextEncoder().encode(text).length>maxBytes)fail('장비 원본의 종류·형식·크기를 확인하세요.');
  const lines=text.replace(/^\uFEFF/,'').trim().split(/\r\n?|\n/).map(normalize).filter(Boolean);
  if(!lines.length||lines.length>max+1)fail();
  // Only known schemas. No guessing from an arbitrary printout; no identifiers.
  let rows;
  if(/^(?:R|OD|L|OS|우안|좌안|우|좌)\s+S(?:PH)?\s*=/u.test(lines[0])){
   rows=lines.map(line=>{const m=line.match(/^(R|OD|L|OS|우안|좌안|우|좌)\s+S(?:PH)?\s*=\s*([+-]?\d+(?:\.\d{1,3})?)\s+C(?:YL)?\s*=\s*([+-]?\d+(?:\.\d{1,3})?)\s+A(?:XIS)?\s*=\s*(\d{1,3}|NA|—)(?:\s+READING\s*=\s*(\d{1,2}))?$/u);if(!m)fail('원본에 인식되지 않는 행이 있습니다. 임의 해석하지 않습니다.');return {eye:m[1],S:m[2],C:m[3],A:m[4]==='NA'||m[4]==='—'?'':m[4],reading:m[5]||'1'}});
  }else{
   const split=line=>line.includes(',')?line.split(','):line.includes(';')?line.split(';'):line.includes('\t')?line.split('\t'):line.split(/\s+/);
   const clean=x=>normalize(x).replace(/^"([^"]*)"$/,'$1').trim();
   const header=split(lines.shift()).map(clean),map=header.map(x=>Object.keys(fields).find(k=>fields[k].includes(x)));
   if(map.some(x=>!x)||new Set(map).size!==map.length||!['eye','S','C','A'].every(k=>map.includes(k))||!lines.length)fail('장비별 출력 형식이 아직 확인되지 않았습니다. 알려진 열 머리글 또는 명시적 OD/OS 형식이 필요합니다.');
   rows=lines.map(line=>{const parts=split(line).map(clean);if(parts.length!==map.length)fail();return Object.fromEntries(map.map((k,i)=>[k,parts[i]]))});
  }
  if(!rows.length||rows.length>max)fail();const seen=new Set();
  const num=(v,optical=false)=>{if(typeof v!=='string'||!/^[+-]?(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(v))fail();
   // OCR must not infer the sign of a nonzero spherical or cylindrical value.
   if(source==='ocr'&&optical&&+v!==0&&!/^[+-]/.test(v))fail('OCR 후보의 SPH/CYL 부호가 불명확합니다. 원본을 확인하세요.');return +v;};
  const readings=rows.map((o,i)=>{const side=eye(o.eye);if(!side)fail('좌우 표기가 없습니다.');
   const r=o.reading===undefined?'1':o.reading;if(!/^\d{1,2}$/.test(r)||+r<1||+r>30||seen.has(side+':'+Number(r)))fail('눈별 검사 회차가 중복되거나 잘못되었습니다.');
   seen.add(side+':'+Number(r));const value=rx({S:num(o.S,true),C:num(o.C,true),A:o.A===''||o.A==='NA'||o.A==='—'?null:num(o.A.replace(/°$/,''))});return {row:i+1,reading:+r,eye:side,rx:value}
  });
  return {adapter,kind,source,readings}
 }
 function capture(v){
  if(!keys(v,['adapter','batch','row','reading','kind','source'])||v.adapter!==adapter||!validId(v.batch)||!Number.isInteger(v.row)||v.row<1||v.row>max||!Number.isInteger(v.reading)||v.reading<1||v.reading>30||!Object.hasOwn(instruments,v.kind)||!Object.hasOwn(sources,v.source))fail('장비 입력 출처를 확인하세요.');
  return {adapter,batch:v.batch.toLowerCase(),row:v.row,reading:v.reading,kind:v.kind,source:v.source}
 }
 function validStep(step,cap){return step.startsWith(cap.kind==='autoref'?'objective-':'lensmeter-')}
 function serialSettings(v){
  if(!keys(v,['baudRate','dataBits','stopBits','parity','flowControl'])||![1200,2400,4800,9600,19200,38400,57600,115200].includes(v.baudRate)||![7,8].includes(v.dataBits)||![1,2].includes(v.stopBits)||!['none','even','odd'].includes(v.parity)||!['none','hardware'].includes(v.flowControl))fail('장비 설명서에 명시된 직렬 통신 설정을 선택하세요.');
  return {...v}
 }
 function buffer(){let bytes=0,data='',closed=false;const d=new TextDecoder('utf-8',{fatal:true});return {push(part){if(closed||!(part instanceof Uint8Array))fail('수신 데이터 형식을 확인하세요.');bytes+=part.byteLength;if(bytes>maxBytes){closed=true;fail('수신 크기 한도를 초과했습니다. 다시 시작하세요.');}data+=d.decode(part,{stream:true});return bytes},finish(){if(closed)fail('중단된 수신을 사용할 수 없습니다.');closed=true;return data+d.decode()},get bytes(){return bytes}}}
 return {adapter,max,maxBytes,instruments,sources,parse,capture,validStep,serialSettings,buffer}
})();
if(typeof module!=='undefined')module.exports=BVInstrument;
