'use strict';
// The OS catalogue is the source of truth. Examples below are strictly offline.
const BVConsumer=(()=>{
 const groups=['전체','테','선글라스','고글','렌즈','콘택트','액세서리'];
 const models=[['CL','로마 클래식','테',189000,'panto'],['WD','로마 와이드','테',189000,'square'],['SL','로마 슬림','테',189000,'oval'],['RD','로마 라운드','테',189000,'round'],['SP','편광 선글라스','선글라스',230000,'square'],['SC','클립온 선글라스','선글라스',90000,'panto']];
 const flats=[['X1','알도R 1.60 렌즈','렌즈',120000],['X2','누진렌즈','렌즈',160000],['X3','청광렌즈','렌즈',90000],['X4','변색렌즈','렌즈',140000],['X5','1일용 콘택트 (30P)','콘택트',35000],['X6','1개월용 콘택트 (2P)','콘택트',28000],['X7','난시용 콘택트 (30P)','콘택트',42000],['X8','컬러 콘택트 (10P)','콘택트',30000],['X9','코받침 교체 세트','액세서리',18000],['X10','안경 케이스','액세서리',12000],['X11','안경 클리너 세트','액세서리',9000],['X12','스포츠 스트랩','액세서리',15000],['Y1','수입 A 라인 티타늄','테',470000],['Y2','국산 B 라인 아세테이트','테',210000],['L1','1.50 렌즈','렌즈',50000],['L2','1.56 렌즈','렌즈',70000],['L3','1.67 렌즈','렌즈',160000],['L4','1.74 렌즈','렌즈',220000]];
 const dims={CL:[[50,53,56],[40,41,42],[16,18,19]],WD:[[51,54,57],[38,39,40],[16,18,19]],SL:[[49,52,55],[36,37,38],[17,18,19]],RD:[[48,51,54],[46,47,48],[18,19,20]]};
 const specs={};for(const [prefix,d] of Object.entries(dims))['S','M','L'].forEach((s,i)=>specs[prefix+'-'+s]={a:d[0][i],b:d[1][i],dbl:d[2][i],temple:[140,145,150][i]});
 specs.Y1={a:53,b:41,dbl:18,temple:145,metal:true};specs.Y2={a:51,b:43,dbl:19,temple:140};
 const sampleCatalog=()=>[...models.flatMap(([prefix,name,cat,price])=>['S','M','L'].map(size=>({sku:prefix+'-'+size,name:name+' '+size,cat,price,sample:true}))),...flats.map(([sku,name,cat,price])=>({sku,name,cat,price,sample:true}))];
 const category=x=>groups.includes(x.cat)&&x.cat!=='전체'?x.cat:x.cat==='프레임'||x.sku?.startsWith('DEMO-')?'테':x.cat==='안경렌즈'?'렌즈':x.cat||'기타';
 const asArray=a=>Array.isArray(a)?a:Object.values(a||{});
 const price=x=>{const n=Number(x?.list_price??x?.price??0);return Number.isFinite(n)&&n>=0?n:0};
 const money=n=>Math.round(n).toLocaleString('ko-KR')+'원';
 const size=(face,temple)=>'F'+(face<=134?1:face<=144?2:3)+' × T'+(temple<=140?1:temple<=148?2:3);
 const shape=x=>models.find(m=>x.sku?.startsWith(m[0]+'-'))?.[4]||'panto';
 const description=x=>{
  const k=category(x);if(k==='테')return {CL:'균형 잡힌 클래식 실루엣',WD:'넓은 전면 실루엣',SL:'슬림하고 가벼운 인상의 디자인',RD:'둥근 라인의 부드러운 인상'}[x.sku?.split('-')[0]]||'소재·전면 폭·다리 길이를 매장에서 비교해 보세요.';
  return {'선글라스':'렌즈 색상, 차광 특성과 도수 적용 가능 여부를 매장에서 확인하세요.','렌즈':'도수·프레임·용도에 맞는 굴절률과 옵션을 안경사와 상담하세요.','콘택트':'착용 적합성과 사용 방법은 매장에서 확인하세요.','액세서리':'보관, 관리 및 착용 편의를 위한 용품입니다.'}[k]||'상세 사항은 매장에서 확인하세요.';
 };
 function estimate(list,items){const catalog=asArray(list);return items.map(x=>{const p=catalog.find(y=>y.sku===x.sku);if(!p||!Number.isInteger(x.qty)||x.qty<1||x.qty>5)throw Error('등록 상품과 수량을 확인하세요.');return {...x,name:p.name,price:price(p),total:price(p)*x.qty}})}
 function frontGroup(face){
  if(!Number.isFinite(face)||face<120||face>155)throw Error('얼굴 폭 120~155 mm를 입력하세요. 범위를 벗어나면 매장에서 확인하세요.');
  const n=face<=134?1:face<=144?2:3;return {face,front:'F'+n,size:['S','M','L'][n-1]};
 }
 function frontCandidates(face,list,frameSpecs){
  const group=frontGroup(face),target=group.size;
  return {...group,items:asArray(list).filter(x=>category(x)==='테'&&/^(CL|WD|SL|RD)-(S|M|L)$/.test(x.sku)&&x.sku.endsWith('-'+target)&&!!frameSpecs?.[x.sku])};
 }
 function sampleMatch(v,list){const target=size(v.face,v.temple).startsWith('F1')?'S':size(v.face,v.temple).startsWith('F2')?'M':'L';return asArray(list).filter(x=>category(x)==='테'&&x.sku.endsWith('-'+target)&&specs[x.sku]).map(x=>({...x,spec:specs[x.sku],level:'예시 후보',why:['전면 폭의 예시 사이즈 기준']}))}
 const profile=()=>({membership:{tier:'일반',points:1200},measurement:{pd:63.5,face_width:142,size_code:'F2×T2',method:'합성 예시',measured_at:'2026-09-01'},vision:{last:'2026-09-01',next:'2027-09-01',months:12,exams:[{date:'2025-09-01',se:-2},{date:'2026-09-01',se:-2.25}]},quotes:[{id:1,created_at:'2026-09-01',total:309000}],purchases:[{sku:'CL-M',name:'로마 클래식 M',last_date:'2026-09-01',net_qty:1}]});
 return {groups,sampleCatalog,specs,category,asArray,price,money,size,shape,description,estimate,frontGroup,frontCandidates,sampleMatch,profile};
})();
if(typeof module!=='undefined')module.exports=BVConsumer;
