'use strict';
// Reuse scoped OS aggregates. These are internal store figures, never payments or tax advice.
const reservations=require('./mobile-reservations'),shop=require('./mobile-shop');
const bad=msg=>{throw Object.assign(Error(msg),{status:400})};
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
function dates(date){
 const value=date||today();if(!reservations.dateOK(value))bad('조회 날짜를 확인하세요.');
 return {date:value,from:value.slice(0,7)+'-01'};
}
async function overview(q,store,date,db){
 const period=dates(date),end=period.date;
 // No auto-confirm side effects; read existing supply orders as recorded.
 const [sales,series,supply,restock,notices,pickups,quotes]=await Promise.all([
  db.salesSummary(store,end),
  q('SELECT date,SUM(amount)::int AS amount,SUM(qty)::int AS qty FROM sales WHERE store=$1 AND date BETWEEN $2 AND $3 GROUP BY date ORDER BY date DESC',[store,period.from,end]),
  q('SELECT id,sku,name,cat,qty,status,deadline FROM orders WHERE store=$1 ORDER BY id DESC LIMIT 60',[store]),
  db.restockSuggest(store),
  db.listNotices(store),
  shop.staffView(q,store),
  q(`SELECT q.id,q.no,q.total,q.status,q.valid_until,q.created_at,c.id AS customer_id,c.name
 FROM quotes q JOIN customers c ON c.id=q.customer_id AND c.store=q.store
 JOIN LATERAL(SELECT required FROM consents WHERE customer_id=c.id ORDER BY id DESC LIMIT 1) v ON v.required
 WHERE q.store=$1 ORDER BY q.id DESC LIMIT 40`,[store])
 ]);
 return {ok:true,store,...period,sales,series,monthNet:series.reduce((n,x)=>n+Number(x.amount||0),0),supply,restock,notices,pickups,quotes};
}
// The mobile optical workflow uses a consent-scoped order list, not the legacy OS list.
async function workorders(q,store){
 const items=await q(`SELECT w.id,w.store,w.customer_id,w.sku,w.frame,w.lens,w.status,w.created_at,c.name,
 ${reservations.orderProgressSQL} AS progress
 FROM workorders w JOIN customers c ON c.id=w.customer_id AND c.store=w.store
 JOIN LATERAL(SELECT required FROM consents WHERE customer_id=c.id ORDER BY id DESC LIMIT 1) v ON v.required
 WHERE w.store=$1 ORDER BY w.id DESC LIMIT 100`,[store]);
 return {ok:true,items};
}
// Only customers with current required consent enter the mobile optical workflow.
// Keep the legacy OS registration/consent-management list unchanged.
async function customers(q,store){
 const rows=await q(`SELECT c.id,c.name,right(regexp_replace(coalesce(c.phone,''),'[^0-9]','','g'),4) AS tail
 FROM customers c
 JOIN LATERAL(SELECT required FROM consents WHERE customer_id=c.id ORDER BY id DESC LIMIT 1) v ON v.required
 WHERE c.store=$1 ORDER BY c.name,c.id`,[store]);
 return {ok:true,store,customers:rows};
}
// Resolve one explicit desk entry against the consent-verified customer, never a nearby order.
async function entry(q,c,kind,id){
 if(!Number.isInteger(id)||id<1||id>2147483647)bad('업무 원본을 확인하세요.');
 const queries={
  booking:'SELECT id,date,time,purpose,status FROM bookings WHERE id=$1 AND customer_id=$2 AND store=$3',
  pickup:'SELECT id,date,items,status,mobile_pair_id FROM pickups WHERE id=$1 AND customer_id=$2 AND store=$3 AND mobile_request_id IS NOT NULL',
  quote:'SELECT id,no,total,status,valid_until FROM quotes WHERE id=$1 AND customer_id=$2 AND store=$3'
 };
 if(!Object.hasOwn(queries,kind))bad('업무 종류를 확인하세요.');
 const [record]=await q(queries[kind],[id,c.id,c.store]);
 if(!record)throw Object.assign(Error('선택한 업무 원본을 확인할 수 없습니다.'),{status:403});
 return {ok:true,kind,customerId:c.id,record};
}
module.exports={overview,dates,workorders,customers,entry};
