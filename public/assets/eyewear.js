'use strict';
(()=>{
 const $=id=>document.getElementById(id),val=id=>$(id).value,show=(id,on)=>$(id).hidden=!on;
 const write=(id,v)=>$(id).textContent=v, choose=id=>+val(id)||null;
 const params=new URLSearchParams(location.search),base='/api/optical-visits';
 const date=t=>new Date(t).toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
 const current=(list,id)=>BVPair.by(data[list],choose(id));
 const set=(id,options,title)=>{
   $(id).replaceChildren();
   if(title)$(id).add(new Option(title,''));
   for(const o of options)$(id).add(Array.isArray(o)?new Option(o[1],o[0]):new Option(o,o));
 };
 const fitLabel=f=>'#'+f.id+' · '+f.frame+' · 간격 '+(f.actual?.gap??'—')+' mm · 눌림 '+(f.actual?.pressure||'미기록');
 const describe=o=>o?'#'+o.id+' · '+o.frame+' / '+(o.lens||'렌즈 미기록'):'지시서 없음';
 let data=null,preview=null,trial=false,busy=false,serial=100,mode='pair';
 for(const n of document.querySelectorAll('input'))n.autocomplete='off';
 function rx(v){
   if(!v?.record.final)return '';
   const r=v.record,d=r.depth;
   const text=['R','L'].map(k=>{const e=r.final[k];return k+'  '+e.S.toFixed(2)+' / '+e.C.toFixed(2)+' / '+(e.A??'—')}).join('     ');
   return '검안 #'+v.id+' · SPH / CYL / AXIS\n'+text+' · ADD '+r.ADD.toFixed(2)+(d?'\nTrueDepth 참고 · 동공 간격 '+d.gapMM+' mm · 변동폭 '+d.rangeMM+' mm · '+d.samples+'프레임'+BVVisit.describe(d):'')
 }
 function measurements(r){
   const o=r.optics;
   return [o?.vdR!=null?'정점거리 우 / 좌  '+o.vdR+' / '+o.vdL+' mm':'',o?.panto!=null?'전경각 '+o.panto+'°':'',o?.wrap!=null?'안면각 '+o.wrap+'°':'',r.pdR!==null?'실측 단안 PD 우 / 좌  '+r.pdR+' / '+r.pdL+' mm':'',r.hR!==null?'피팅 높이 우 / 좌  '+r.hR+' / '+r.hL+' mm':''].filter(Boolean).join('\n')
 }
 function size(){
   const faceWidth=+val('width'),earDepth=+val('ear'),vd=+val('vd');
   if(!(faceWidth>=130&&faceWidth<=172&&earDepth>0&&vd>0&&vd<50))return write('candidate','세 실측값을 확인하세요. 현재 얼굴 폭 기준은 130–172 mm입니다.');
   const z=BVSizeEngine.toCode({faceWidth,earDepth,vd});
   const advice=BVPair.shortlist(data,current('orders','order'),z);
   write('candidate',Math.abs(z.templeNeed-z.templeLen)>=5?'계산 길이 '+z.templeNeed+' mm · 표준 템플과 차이가 커서 직접 비교가 필요합니다.':'시착 후보 · 프런트 '+z.front+' / 템플 '+z.temple+' ('+z.templeLen+' mm) · '+z.nine+'\n실제 조합은 아래에서 직접 확인하세요.'+(advice?'\n'+advice:''))
 }
 $('sizeSource').onchange=()=>{
   const s=current('sizes','sizeSource');$('width').value=s?.face_width??'';$('ear').value=s?.ear_depth??'';size()
 };
 for(const id of ['width','ear','vd'])$(id).oninput=()=>{if(id!=='vd')$('sizeSource').value='';size()};
 function care(){
   const sale=current('sales','sale');
   set('care',data.cares.filter(c=>(!sale||sale.date===c.sale_date)&&!data.pairs.some(p=>p.record.care===c.id)).map(c=>[c.id,'#'+c.id+' · '+c.due_date+' · '+c.status]),'별도 일정 없음 · 7일 확인 추가')
 }
 function product(){
   const w=current('orders','order');
   set('fitting',data.fittings.filter(f=>w&&(f.workorder_id===w.id||f.workorder_id===null&&f.frame===w.frame)&&!data.pairs.some(p=>p.record.fitting===f.id)).map(f=>[f.id,fitLabel(f)]),'미연결');
   set('sale',data.sales.filter(s=>w&&w.sku===s.sku&&data.pairs.filter(p=>p.record.sale===s.id).length<s.qty).map(s=>[s.id,'#'+s.id+' · '+s.date+' · '+s.sku]),'외부 POS 또는 미연결');
   care();const m=w?.calc?.master;if(m){$('front').value=m.front.data.size;$('temple').value=m.temple.data.size;}write('product',w?describe(w)+(m?' · '+m.code+' v'+m.rev+' · '+m.front.code+' / '+m.temple.code:''):'');if(val('width'))size();
 }
 function visit(){
   const v=current('visits','visit');
   write('rx',rx(v));
   const orders=data.orders.filter(o=>v&&BVPair.sameRx(o.rx,{...v.record.final,ADD:v.record.ADD})&&(!o.calc?.master||o.calc.master.visit===v.id)&&!data.pairs.some(p=>p.record.order===o.id));
   set('order',orders.map(o=>[o.id,describe(o)]),orders.length?'지시서 선택':'연결 가능한 지시서 없음');product()
 }
 $('visit').onchange=visit;$('order').onchange=product;$('sale').onchange=care;
 function checkLine(r){return [r.stage==='extra'?'추가 확인':r.stage+'일 확인',r.issue,r.action,r.result==='해당 없음'?'':r.result].filter(Boolean).join(' · ')}
 function showPair(){
   const p=current('pairs','pair');if(!p)return;
   const r=p.record,o=BVPair.by(data.orders,r.order),c=BVPair.by(data.cares,r.care),f=BVPair.by(data.fittings,r.fitting);
   const external=(data.pos||[]).find(x=>x.order_id===r.order&&!x.void_at);
   const lines=[p.day+' 인도 · '+describe(o),'프런트 '+r.front+' / 템플 '+r.temple+(r.sale?' · 판매 #'+r.sale:external?' · 외부 POS 참조 '+external.provider+' / '+external.receipt+' / '+external.line:' · 판매 미연결')];
   const stages=[];
   if(c){
     lines.push(['기존 7일 확인 '+c.due_date,c.status,c.comfort,c.issues,c.judge].filter(Boolean).join(' · '));
     for(const a of data.cases.filter(x=>x.aftercare_id===c.id))lines.push(['A/S #'+a.id,a.status,a.cause,a.action].filter(Boolean).join(' · '));
   }
   for(const d of ['7','30']){
     if(d==='7'&&r.care||p.checks.some(x=>x.record.stage===d))continue;
     const due=BVPair.plus(p.day,+d);
     lines.push(d+'일 확인 · '+due+(due<=date(new Date())?' · 확인 필요':' 예정'));
     if(due<=date(new Date()))stages.push([d,d+'일 확인'])
   }
   for(const x of p.checks)lines.push(x.day+' · '+checkLine(x.record));
   write('history',lines.join('\n'));
   write('detail',[rx(BVPair.by(data.visits,r.visit)),measurements(r),f?fitLabel(f):'피팅 결과 미연결',f?.actual?'굽힘 위치 '+(f.actual.bendAt??'—')+' mm · 굽힘 각도 '+(f.actual.bendAngle??'—')+'° · 경사각 '+(f.actual.panto??'—')+'° · 정점거리 '+(f.actual.vd??'—')+' mm':''].filter(Boolean).join('\n'));
   const audit=BVPair.orderCheck(o,BVObservationUI.frameFor(data,p.id),BVPair.legacySnapshot(r));
   show('orderAudit',audit.some(x=>x.before!==null||x.after!==null));
   BVObservationUI.drawRows($('orderAuditRows'),audit,x=>x.label);
   set('stage',[...stages,['extra','추가 확인·재조정']]);
   for(const key of ['issue','action','result'])set(key,BVPair[key],'선택')
 }
 function showComparison(){
   const before=val('compareBefore'),after=choose('compareAfter'),body=$('compareRows');
   body.replaceChildren();write('compareProducts','');show('compareFrame',false);
   try{
     const newer=BVPair.by(data.pairs,after);
     if(!newer)throw Error('새 안경을 선택하세요.');
     const product=p=>p.day+' · '+describe(BVPair.by(data.orders,p.record.order))+' · '+p.record.front+' / '+p.record.temple;
     let rows,beforeLabel,frameBefore;
     if(before.startsWith('external:')){
       const prior=BVPair.by(data.observations||[],+before.split(':')[1]);
       if(prior?.record.kind!=='external')throw Error('기존 안경을 선택하세요.');
       rows=BVPair.compareValues(prior.record.values,BVPair.legacySnapshot(newer.record));
       beforeLabel=prior.day+' · 외부 안경 '+prior.record.label;frameBefore=prior.record.frame
     }else{
       rows=BVPair.comparePairs(data,+before,after);
       beforeLabel=product(BVPair.by(data.pairs,+before));frameBefore=BVObservationUI.frameFor(data,+before)
     }
     write('compareProducts','기존: '+beforeLabel+'\n새 안경: '+product(newer));
     BVObservationUI.drawRows(body,rows,r=>r.label+' ('+r.unit+')');
     const frameAfter=BVObservationUI.frameFor(data,after);
     if(frameBefore||frameAfter){
       show('compareFrame',true);
       BVObservationUI.drawRows($('compareFrameRows'),BVPair.frameComparison(frameBefore,frameAfter),r=>BVObservationUI.fieldNames[r.key])
     }
   }catch(e){write('compareProducts',e.message)}
 }
 $('compareBefore').onchange=$('compareAfter').onchange=showComparison;
 function setupComparison(){
   const sorted=[...data.pairs].sort((a,b)=>a.day.localeCompare(b.day)||a.id-b.id);
   const ext=(data.observations||[]).filter(x=>x.record.kind==='external');
   show('comparison',sorted.length>=2||sorted.length>=1&&ext.length>0);
   if(!sorted.length||sorted.length===1&&!ext.length)return;
   const options=sorted.map(p=>[p.id,'#'+p.id+' · '+p.day+' · '+(BVPair.by(data.orders,p.record.order)?.frame||'안경')]);
   const externalOptions=ext.map(o=>['external:'+o.id,o.day+' · 외부 안경 '+o.record.label]);
   set('compareBefore',[...options,...externalOptions]);set('compareAfter',options);
   $('compareBefore').value=sorted.length>=2?sorted.at(-2).id:externalOptions[0][0];$('compareAfter').value=sorted.at(-1).id;
   showComparison()
 }
 const obsMode=k=>['external','frame','adjustment'].includes(k);
 function change(kind){
   mode=kind;show('handover',kind==='pair');show('follow',kind==='check');show('observation',obsMode(kind));show('reviewBox',kind!=='view');write('message','');
   if(kind==='check')showPair();
   if(obsMode(kind))BVObservationUI.form(kind,data,choose('pair'));
 }
 $('addExternal').onclick=()=>change('external');
 $('addFrame').onclick=()=>change('frame');$('addAdjustment').onclick=()=>change('adjustment');
 $('startHandover').onclick=()=>change('pair');$('cancelObs').onclick=()=>change(data.pairs.length?'view':'pair');
 $('pair').onchange=()=>{showPair();change('view')};
 $('newPair').onclick=()=>change('pair');$('newCheck').onclick=()=>change('check');
 $('action').onchange=()=>{$('result').value=val('action')==='조정 없음'?'해당 없음':''};
 function render(selected){
   show('workspace',true);show('previous',!!data.pairs.length);
   const final=data.visits.filter(v=>v.exam_id&&v.record.final);
   set('visit',final.map(v=>[v.id,'#'+v.id+' · '+date(v.created_at)+(v.record.depth?' · TrueDepth':'')]),final.length?'최종 검안 기록 선택':'최종 도수를 먼저 확인하세요');
   const matching=!trial&&String(data.customer?.id)===params.get('customer');
   const hint=matching?+params.get('visit'):0;
   if(final.some(v=>v.id===hint))$('visit').value=hint;
   const fit=matching?BVPair.by(data.fittings,+params.get('fitting')):null;
   const w=fit?BVPair.by(data.orders,fit.workorder_id):matching?BVPair.by(data.orders,+params.get('order')):null;
   if(w&&!hint){
     const id=w.calc?.master?.visit;
     const matches=final.filter(v=>id&&v.id===id);
     if(matches.length===1)$('visit').value=matches[0].id;
   }
   visit();
   if(w&&Array.from($('order').options).some(x=>+x.value===w.id)){
     $('order').value=w.id;product();
     if(fit&&Array.from($('fitting').options).some(x=>+x.value===fit.id))$('fitting').value=fit.id;
   }
   set('sizeSource',data.sizes.map(m=>[m.id,'#'+m.id+' · '+date(m.measured_at)+' · '+m.face_width+' mm']),'직접 입력');
   for(const key of ['front','temple'])set(key,['S','M','L','기타'],'선택');
   for(const k of ['pdR','pdL','hR','hL','vdR','vdL','panto','wrap','width','ear','vd'])$(k).value='';
   write('candidate','');$('sizing').open=$('centering').open=false;
   set('pair',data.pairs.map(p=>[p.id,'#'+p.id+' · '+p.day+' · '+(BVPair.by(data.orders,p.record.order)?.frame||'안경')]));
   if(BVPair.by(data.pairs,selected))$('pair').value=selected;
   BVObservationUI.history(data);setupComparison();showPair();change(data.pairs.length&&(selected||(!hint&&!w))?'view':'pair')
 }
 function loadDemo(){
   trial=true;const today=date(new Date()),past=BVPair.plus(today,-32);
   const final={R:{S:-1,C:-0.25,A:170},L:{S:-1,C:0,A:null}};
   const order={frame:'로마 클래식 M',lens:'단초점',sku:'CL-M',rx:{...final,ADD:0},calc:{spec:{a:53,B:41,dbl:18,temple:145},R:{ed:58.3,pd:31.5},L:{pd:31.5}}};
   data={consentId:1,visits:[{id:11,exam_id:1,created_at:past,record:{final,ADD:0,depth:{samples:12,gapMM:62,rangeMM:0.8,landmarks:{nose:19,temples:142,leftEar:81,rightEar:83}}}}],
    orders:[{id:22,...order},{id:21,...order}],fittings:[{id:33,frame:order.frame,workorder_id:22,actual:{gap:148,pressure:'없음',vd:12,panto:8,bendAt:102,bendAngle:30}}],
    sales:[{id:41,sku:'CL-M',date:today,qty:1}],cares:[{id:51,sale_date:today,due_date:BVPair.plus(today,7),status:'예정'}],cases:[],
    sizes:[{id:61,face_width:152,ear_depth:112,measured_at:today}],observations:[],
    pairs:[{id:71,day:past,record:{kind:'pair',visit:11,order:21,front:'M',temple:'M',pdR:31,pdL:32,hR:20,hL:20},checks:[{day:BVPair.plus(past,7),record:{stage:'7',issue:'흘러내림',action:'코받침 조정',result:'일부 개선'}}]}]};
   write('state','가상 손님 · 안경 두 벌 비교 연습입니다. 이 화면을 떠나면 입력값이 사라집니다.');show('demo',false);
   render();change('pair');
   $('visit').value=11;visit();$('order').value=22;product();$('fitting').value=33;$('sale').value=41;care();$('care').value=51;
   $('front').value='M';$('temple').value='L';$('sizeSource').value=61;$('vd').value=12;$('sizeSource').onchange();$('sizing').open=true
 }
 $('demo').onclick=loadDemo;
 function read(){
   if(obsMode(mode))return BVObservationUI.read(mode);
   if(mode==='check')return {kind:'check',pair:choose('pair'),stage:val('stage'),issue:val('issue'),action:val('action'),result:val('result')};
   const r={kind:'pair',visit:choose('visit'),order:choose('order'),fitting:choose('fitting'),sale:choose('sale'),care:choose('care'),front:val('front'),temple:val('temple')};
   for(const k of ['pdR','pdL','hR','hL']){
     const s=val(k).trim();r[k]=s===''?null:/^\d+(?:\.\d{1,2})?$/.test(s)?Number(s):NaN
   }
   const optics={};
   for(const k of ['vdR','vdL','panto','wrap']){
     const s=val(k).trim().replace(/−/g,'-');optics[k]=s===''?null:/^[+-]?\d+(?:\.\d{1,2})?$/.test(s)?Number(s):NaN;
   }
   if(Object.values(optics).some(x=>x!==null))r.optics=optics;
   return r
 }
 function lock(b){
   for(const node of document.querySelectorAll('#previous button,#previous select,#handover input,#handover select,#follow select,#obsPanel button,#observation input,#observation select,#observation button'))node.disabled=b;
   if(!b&&data){$('addFrame').disabled=$('addAdjustment').disabled=!data.pairs.length;}
   show('confirmBox',b);show('review',!b);$('agree').checked=false;$('save').disabled=!trial;show('agreeLabel',!trial);
   write('save',trial?'가상 이력에 반영':'이력에 저장')
 }
 $('review').onclick=()=>{
   try{
     const r=read();
     preview=BVPair.request({record:r,requestId:crypto.randomUUID(),consentId:data.consentId,reviewed:true});BVPair.validate(data,r);
     const info=obsMode(r.kind)?BVObservationUI.info(r):r.kind==='pair'?[describe(current('orders','order')),rx(current('visits','visit')),'프런트 '+r.front+' / 템플 '+r.temple,measurements(r),...['fitting','sale','care'].map(k=>$(k).selectedOptions[0].text)].filter(Boolean).join('\n'):$('pair').selectedOptions[0].text+'\n'+checkLine(r);
     write('summary',(trial?'가상 예시 · 서버 저장 안 함':data.customer.name+' · '+data.customer.store+' #'+data.customer.id)+'\n'+info);
     write('message','');lock(true)
   }catch(e){preview=null;write('message',e.message)}
 };
 $('agree').onchange=()=>$('save').disabled=!$('agree').checked;
 $('edit').onclick=()=>{preview=null;lock(false);write('message','')};
 async function api(path,body){
   const res=await fetch(base+path,{cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json','X-BV-Visit':'1'},body:JSON.stringify(body)}:{})});
   const j=await res.json();if(!res.ok||!j.ok)throw Error(j.error||'매장 연결을 확인하세요.');return j
 }
 $('save').onclick=async()=>{
   if(!preview||busy||(!trial&&!$('agree').checked))return;
   busy=true;for(const id of ['save','agree','edit'])$(id).disabled=true;
   const r=preview.record;
   try{
     if(trial){
       const item={record:r,id:++serial,day:date(new Date())};
       if(r.kind==='pair')data.pairs.unshift({...item,checks:[]});else if(obsMode(r.kind))data.observations.unshift(item);else BVPair.by(data.pairs,r.pair).checks.unshift(item);
       data.saved=item.id
     }else data=await api('/'+data.customer.id+'/eyewear',preview);
     preview=null;lock(false);render(r.kind==='pair'?data.saved:r.pair);
     if(obsMode(r.kind)){
       change(data.pairs.length?'view':'pair');$('obsHistory').open=true;
       if(r.kind==='external'&&data.pairs.length){$('compareBefore').value='external:'+data.saved;showComparison();$('comparison').open=true;}
     }
     write('state',trial?'가상 이력 반영 완료 · 서버에는 저장하지 않았습니다.':data.customer.name+' · '+data.customer.store+' · 저장 완료 #'+data.saved);
     $(obsMode(r.kind)?'obsPanel':'previous').scrollIntoView({block:'start'})
   }catch(e){write('message',e.message+' 이력을 확인하거나 같은 요청으로 다시 시도하세요.')}
   finally{busy=false;for(const id of ['save','agree','edit'])$(id).disabled=false}
 };
 async function select(){
   const id=choose('customer');if(!id)return;
   $('customer').disabled=true;
   try{
     data=await api('/'+id+'/eyewear');
     write('state',data.customer.name+' · '+data.customer.store+' · #'+id+' · 기록 동의 확인');
     $('exam').href='refraction.html?customer='+id;$('profile').href='profile.html?id='+id;
     $('orderLink').href='master-order.html?customer='+id;$('fitLink').href='fit.html?customer='+id;show('links',true);render(String(id)===params.get('customer')?+params.get('pair'):null);
   }catch(e){write('state',e.message);$('customer').disabled=false}
 }
 $('customer').onchange=select;
 async function start(){
   try{
     const j=await api('');
     set('customer',j.customers.map(c=>[c.id,c.name+' · '+c.tail+' (#'+c.id+')']),'손님 선택');show('pick',true);write('state',j.store+' · 손님을 선택하세요.');
     const id=+params.get('customer');
     if(j.customers.some(x=>x.id===id)){$('customer').value=id;await select()}
   }catch(e){write('state',e.message+' 실제 고객 정보는 입력하지 마세요.');show('demo',true)}
 }
 window.addEventListener('pagehide',()=>{data=preview=null;document.querySelector('main').replaceChildren()});
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 start()
})();
