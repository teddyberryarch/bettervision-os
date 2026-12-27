'use strict';
(()=>{
 const $=id=>document.getElementById(id),el=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e},base='/api/pos-connector';
 let data=null,preview=null,busy=false;
 async function req(path,body){const r=await fetch(base+path,body?{method:'POST',headers:{'Content-Type':'application/json','X-BV-POS':'1'},body:JSON.stringify(body)}:{}),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'요청 실패');return j}
 const format={sales:'event_id,receipt,line,sku,date,kind,qty,amount_krw,original_event\n판매 SALE / 반품 RETURN. 반품은 원판매 event_id 필요. 금액은 KRW 정수, 0 이상.',stock:'sku,date,count\n외부 상품 코드별 날짜와 정수 재고 수량.'};
 function revise(){$('format').textContent=format[$('type').value]+'\n헤더를 정확히 맞추고 500행 이하로 입력하세요. 개인정보·카드 정보·고객 식별값은 넣지 마세요.';preview=null;$('import').disabled=true}
 for(const id of ['provider','type','csv'])$(id).oninput=revise;
 $('file').onchange=async()=>{const f=$('file').files[0];if(!f)return;if(f.size>160000){$('importStatus').textContent='파일 크기가 제한을 넘었습니다.';return}$('csv').value=await f.text();revise()};
 function list(id,rows,make){$(id).replaceChildren(...rows.map(r=>{const e=el('div');e.className='master-item';const d=el('div'),[a,b]=make(r);d.append(el('strong',a),el('p',b));e.append(d);return e}));if(!rows.length)$(id).append(el('p','수신 기록이 없습니다.'))}
 async function load(){data=await req('');if(data.demo){$('state').textContent='데모 모드 · 실제 POS 연결과 수신은 저장하지 않습니다.';return}
 const me=await fetch('/api/me').then(r=>r.json());
 $('mappingCard').hidden=me.user?.role!=='hq';$('importCard').hidden=me.user?.role!=='store';$('state').textContent='접속 계정: '+(me.user?.store||'본사')+' · 공급사 자료 직접 수신 / API 연동 전';
 list('maps',data.mappings,r=>[r.store+' · '+r.provider+' · '+r.external_sku+' → '+r.local_sku,'매핑 v'+r.rev]);
 list('activity',data.activity,r=>[r.store+' · '+r.provider,'판매 '+r.sales+'행 / 반품 '+r.returns+'행 · 순액 '+Number(r.net_krw).toLocaleString('ko-KR')+'원']);
 list('links',data.links,r=>[r.store+' · #'+r.order_id+' · '+r.state,r.provider+' / '+r.receipt+' / '+r.line+' · '+r.sku]);
 list('stock',data.stock,r=>[r.store+' · '+r.external_sku+' → '+r.local_sku,r.day+' 외부 '+r.external_count+' / OS '+(r.internal_count??'미연결')+' / 차이 '+(r.delta??'—')])
 }
 $('mappingForm').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;try{const v={store:$('store').value,provider:$('mapProvider').value.trim(),externalSku:$('external').value.trim(),localSku:$('local').value.trim()};v.expected=data.mappings.find(m=>m.store===v.store&&m.provider===v.provider&&m.external_sku===v.externalSku)?.rev||0;await req('/mapping',v);await load();$('mapStatus').textContent='매핑 저장 완료';}catch(e){$('mapStatus').textContent=e.message}finally{busy=false}};
 const input=()=>({provider:$('provider').value.trim(),type:$('type').value,csv:$('csv').value});
 $('importForm').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;try{const v=input(),r=await req('/preview',v);preview=JSON.stringify(v);$('import').disabled=!!r.duplicate;$('importStatus').textContent=r.duplicate?'이미 수신한 자료입니다.':'검토: 신규 '+r.newRows+'행 / 기존 '+r.existingRows+'행. 저장 전 원본 수량과 금액을 확인하세요.'}catch(e){$('importStatus').textContent=e.message;preview=null;$('import').disabled=true}finally{busy=false}};
 $('import').onclick=async()=>{if(busy||preview!==JSON.stringify(input()))return;busy=true;$('import').disabled=true;try{const r=await req('/import',input());preview=null;await load();$('importStatus').textContent='저장 완료 · 신규 '+r.newRows+'행 / 기존 '+r.existingRows+'행. 내부 결제·재고 미변경.'}catch(e){$('importStatus').textContent=e.message}finally{busy=false}};
 revise();load().catch(e=>$('state').textContent=e.message)
})();
