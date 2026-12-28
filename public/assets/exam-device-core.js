// Vendor-neutral structured exports, not direct hardware integration.
// Strictly no name, patient ID, dates or other columns. No averaging.
'use strict';
const BVExamDevice=(()=>{
 const adapter='BV-AR-CSV-1',max=60;
 const fail=()=>{throw Error('양안의 EYE, SPH, CYL, AXIS 및 선택 READING 열만 있는 파일을 확인하세요.')};
 const eye=x=>['R','OD','우','우안'].includes(x)?'R':['L','OS','좌','좌안'].includes(x)?'L':null;
 const aliases={eye:['EYE','SIDE','눈','좌우'],reading:['READING','SAMPLE','회차'],S:['SPH','SPHERE','S','구면'],C:['CYL','CYLINDER','C','원주'],A:['AXIS','AX','A','축']};
 const fields=Object.keys(aliases);
 function parse(text,rx){
  if(typeof text!=='string'||text.length>16384)fail();
  const lines=text.replace(/^\uFEFF/,'') .replace(/[\r\n]+$/,'').split(/\r\n?|\n/);if(lines.length<3||lines.length>max+1)fail();
  const separators=[',',';','\t'].filter(c=>[4,5].includes(lines[0].split(c).length));if(separators.length!==1)fail();
  const clean=v=>v.trim().replace(/^"([^"]*)"$/,'$1').trim().toUpperCase().replace(/−/g,'-');
  const rows=lines.map(l=>l.split(separators[0]).map(clean)),header=rows.shift(),map=header.map(v=>fields.find(k=>aliases[k].includes(v)));
  if(map.some(k=>!k)||new Set(map).size!==map.length||!['eye','S','C','A'].every(k=>map.includes(k))||map.length!==header.length)fail();
  const number=v=>{if(!/^[+-]?(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(v))fail();return +v};
  const seen=new Set(),eyes=new Set(),results=[];
  for(const [i,parts] of rows.entries()){
   if(parts.length!==header.length)fail();
   const o=Object.fromEntries(map.map((k,j)=>[k,parts[j]])),side=eye(o.eye);
   if(!side)fail();
   const reading=map.includes('reading')&&/^\d{1,2}$/.test(o.reading)?+o.reading:map.includes('reading')?0:1;
   if(reading<1||reading>30||seen.has(side+':'+reading))fail();
   const raw={S:number(o.S),C:number(o.C),A:o.A===''?null:number(o.A.replace(/°$/,''))};
   const r=rx(raw);if(!r||r.A===null&&r.C!==0)fail();
   seen.add(side+':'+reading);eyes.add(side);
   results.push({row:i+1,reading,eye:side,rx:r})
  }
  if(eyes.size!==2)fail();
  return {adapter,readings:results}
 }
 function capture(v){
  if(!v||Array.isArray(v)||Object.keys(v).length!==4||v.adapter!==adapter||typeof v.batch!=='string'||!(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v.batch))||!Number.isInteger(v.row)||v.row<1||v.row>max||!Number.isInteger(v.reading)||v.reading<1||v.reading>30)fail();
  return {adapter,batch:v.batch.toLowerCase(),row:v.row,reading:v.reading}
 }
 return {adapter,max,parse,capture}
})();
if(typeof module!=='undefined')module.exports=BVExamDevice;
