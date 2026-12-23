'use strict';
const {randomBytes, randomInt}=require('node:crypto');
const secret=()=>randomBytes(32).toString('base64url');
const digits=()=>String(randomInt(1000000000000)).padStart(12,'0');
function validCode(code,kind){
  if(typeof code!=='string'||code.length>32)return false;
  if(kind==='shape'){
    const match=/^BF1-(\d{4})-(\d{4})-(\d{3})-(\d{3})-(\d{2})$/.exec(code);
    if(!match)return false;
    const [a,b,c,d,k]=match.slice(1).map(Number);
    return [a,b].every(x=>x>=600&&x<=2200)&&c<=800&&d<=800&&(7*a+13*b+19*c+31*d)%97===k;
  }
  if(kind!=='pd')return false;
  const match=/^BV1-(\d{3})-(\d{3})-(\d{3})-(\d{2})$/.exec(code);
  if(!match)return false;
  const [g,d,w,c]=match.slice(1).map(Number);
  return g>=400&&g<=850&&d>=250&&d<=550&&w<=20&&(31*g+17*d+7*w)%97===c;
}
function validPacket(codes,kind){
  return Array.isArray(codes)&&codes.length===(kind==='shape'?1:3)&&codes.every(s=>validCode(s,kind));
}
// One OS tab owns a single transfer. Only the owner may read it, once.
// No database writes. Never log PINs, tickets or measurement values.
function relay({now=Date.now,access,limit=100}){
 const sessions=new Map();
 let claims=0,windowEnd=0;
 function sweep(){
  for(const [id,s] of sessions)if(s.until<=now())sessions.delete(id);
 }
 function live(s){return sessions.get(s.id)===s&&s.until>now()}
 const missing=()=>[410,{ok:false,error:'연결이 만료되었거나 올바르지 않습니다.'}];
 const bad=()=>[400,{ok:false,error:'측정 모드와 수치를 확인하세요.'}];
 const ok=data=>[200,{ok:true,...data}];
 async function handle(action,b,owner){
   sweep();
   if(!b||typeof b!=='object'||Array.isArray(b))return bad();
   const keys=(...allowed)=>Object.keys(b).every(k=>allowed.includes(k));
   if(action==='open'){
    if(!owner)return [401,{ok:false}];
    if(!keys('kind','customer')||!['shape','pd'].includes(b.kind)||
        (b.customer!=null&&(!Number.isSafeInteger(b.customer)||b.customer<=0||b.customer>2147483647)))return bad();
    if(!await access(owner,b.customer))return [403,{ok:false,error:'손님 소속과 동의를 확인하세요.'}];
    if(sessions.size>=limit)return [429,{ok:false}];
    const id=secret();
    let pin=digits();
    while([...sessions.values()].some(s=>s.pin===pin))pin=digits();
    const s={id,owner,customer:b.customer??null,kind:b.kind,pin,until:now()+300000,state:'waiting'};
    sessions.set(id,s);
    return ok({id,pin,ttl:300});
   }
   if(action==='pair'){
    if(now()>=windowEnd){windowEnd=now()+60000;claims=0}
    if(++claims>90)return [429,{ok:false}];
    if(!keys('kind','pin')||typeof b.pin!=='string'||!/^\d{12}$/.test(b.pin))return bad();
    const s=[...sessions.values()].find(v=>v.state==='waiting'&&v.pin===b.pin&&v.kind===b.kind);
    if(!s)return missing();
    s.pin=null;s.state='paired';s.ticket=secret();s.match=String(randomInt(1000,10000));
    return ok({ticket:s.ticket,match:s.match});
   }
   if(action==='push'){
    if(!keys('ticket','codes')||typeof b.ticket!=='string'||b.ticket.length!==43)return bad();
    const s=[...sessions.values()].find(v=>v.ticket===b.ticket);
    if(!s)return missing();
    if(s.state!=='approved')return [409,{ok:false,error:'매장 화면에서 번호 확인이 필요합니다.'}];
    if(!validPacket(b.codes,s.kind))return bad();
    if(!await access(s.owner,s.customer)||!live(s)||s.state!=='approved')return missing();
    s.ticket=null;s.codes=b.codes.slice();s.state='ready';s.until=Math.min(s.until,now()+30000);
    return ok({accepted:true});
   }
   if(!owner)return [401,{ok:false}];
   const s=sessions.get(b.id);
   if(!s||s.owner!==owner||s.customer!==(b.customer??null))return missing();
   if(action==='cancel'){sessions.delete(s.id);return ok({state:'closed'})}
   if(!['poll','approve'].includes(action)||!keys('id','customer','match'))return bad();
   if(!await access(owner,s.customer)){sessions.delete(s.id);return [403,{ok:false}]}
   if(!live(s))return missing();
   if(action==='approve'){
     if(s.state!=='paired'||s.match!==b.match)return bad();
     s.state='approved';
   }
   if(s.state==='ready'&&action==='poll'){
     sessions.delete(s.id);
     return ok({state:'ready',kind:s.kind,codes:s.codes});
   }
   return ok({state:s.state,match:s.match});
 }
 return {handle,sweep,drop:owner=>{for(const [k,s] of sessions)if(s.owner===owner)sessions.delete(k)}};
}
module.exports={relay,validPacket};
