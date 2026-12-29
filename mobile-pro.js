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
 const items=await q(`SELECT w.id,w.store,w.customer_id,w.sku,w.frame,w.lens,w.status,w.created_at,c.name
 FROM workorders w JOIN customers c ON c.id=w.customer_id AND c.store=w.store
 JOIN LATERAL(SELECT required FROM consents WHERE customer_id=c.id ORDER BY id DESC LIMIT 1) v ON v.required
 WHERE w.store=$1 ORDER BY w.id DESC LIMIT 100`,[store]);
 return {ok:true,items};
}
module.exports={overview,dates,workorders};
