'use strict';
// Count each delivered pair once per product/combination, including nonresponses
// only in the delivery total. Never send per-visit information to HQ.
async function report(pool) {
 const {rows}=await pool.query(`
 WITH pairs AS (
 SELECT w.sku,p.record->>'front' AS front,p.record->>'temple' AS temple,p.customer_id,
  (coalesce(b.responded,false) OR coalesce(a.status='완료' AND a.comfort IN ('편함','불편'),false)) AS responded,
  (coalesce(b.discomfort,false) OR coalesce(a.status='완료' AND a.comfort='불편',false)) AS discomfort,
  coalesce(b.adjusted,false) AS adjusted,b.day30
 FROM bv_eyewear p JOIN customers c ON c.id=p.customer_id AND c.store=p.store
 JOIN workorders w ON w.id=p.order_id AND w.customer_id=p.customer_id AND w.store=p.store
 LEFT JOIN aftercare a ON a.id=p.care_id AND a.store=p.store AND a.customer_id=p.customer_id
 LEFT JOIN LATERAL (
   SELECT bool_or(x.record->>'issue' IS NOT NULL) AS responded,
    bool_or(x.record->>'issue'<>'편함') AS discomfort,
    bool_or(x.record->>'action' IN ('코받침 조정','템플 벌림 조정','귀 굽힘 조정','경사각 조정')) AS adjusted,
    max(x.record->>'issue') FILTER (WHERE x.stage='30') AS day30
   FROM bv_eyewear x WHERE x.pair_id=p.id AND x.customer_id=p.customer_id AND x.store=p.store
 ) b ON true
 WHERE p.pair_id IS NULL AND (SELECT required FROM consents WHERE customer_id=p.customer_id ORDER BY id DESC LIMIT 1) IS TRUE
 )
 SELECT sku,front,temple,count(*)::int AS delivered,
 count(*) FILTER (WHERE responded)::int AS responses,
 CASE WHEN count(DISTINCT customer_id) FILTER (WHERE responded)>=5 THEN count(*) FILTER (WHERE discomfort)::int END AS issues,
 CASE WHEN count(DISTINCT customer_id) FILTER (WHERE responded)>=5 THEN count(*) FILTER (WHERE adjusted)::int END AS adjustments,
 count(day30)::int AS replies30,
 CASE WHEN count(DISTINCT customer_id) FILTER (WHERE day30 IS NOT NULL)>=5 THEN count(*) FILTER (WHERE day30='편함')::int END AS comfortable30
 FROM pairs GROUP BY sku,front,temple HAVING count(DISTINCT customer_id)>=5 ORDER BY delivered DESC,sku,front,temple`);
 return rows
}
module.exports=report;

// Store operations metrics: due denominators are calculated at KST calendar days.
// A measurement registration is not a verified clinical outcome.
async function quality(pool){
 const {rows}=await pool.query(`
 WITH eligible AS (
  SELECT p.id,p.store,p.customer_id,p.fitting_id,
   ((p.created_at AT TIME ZONE 'Asia/Seoul')::date + 7 <= (now() AT TIME ZONE 'Asia/Seoul')::date) AS due7,
   ((p.created_at AT TIME ZONE 'Asia/Seoul')::date + 30 <= (now() AT TIME ZONE 'Asia/Seoul')::date) AS due30,
   (coalesce(a.status='완료' AND a.comfort IN ('편함','불편'),false)
     OR EXISTS(SELECT 1 FROM bv_eyewear x WHERE x.pair_id=p.id AND x.customer_id=p.customer_id AND x.store=p.store AND x.stage='7')) AS answered7,
   EXISTS(SELECT 1 FROM bv_eyewear x WHERE x.pair_id=p.id AND x.customer_id=p.customer_id AND x.store=p.store AND x.stage='30') AS answered30,
   EXISTS(SELECT 1 FROM bv_eyewear_observations o WHERE o.pair_id=p.id AND o.customer_id=p.customer_id AND o.store=p.store AND o.kind='frame') AS frame_measured,
   adj.id IS NOT NULL AS adjusted,
   coalesce(adj.record->>'result'='해소',false) AS resolved
  FROM bv_eyewear p JOIN customers c ON c.id=p.customer_id AND c.store=p.store
  JOIN workorders w ON w.id=p.order_id AND w.customer_id=p.customer_id AND w.store=p.store
  LEFT JOIN aftercare a ON a.id=p.care_id AND a.customer_id=p.customer_id AND a.store=p.store
  LEFT JOIN LATERAL (
    SELECT o.id,o.record FROM bv_eyewear_observations o
    WHERE o.pair_id=p.id AND o.customer_id=p.customer_id AND o.store=p.store AND o.kind='adjustment'
    ORDER BY o.id DESC LIMIT 1
  ) adj ON true
  WHERE p.pair_id IS NULL AND (SELECT required FROM consents WHERE customer_id=p.customer_id ORDER BY id DESC LIMIT 1) IS TRUE
 )
 SELECT store,count(*)::int AS delivered,
  count(*) FILTER (WHERE fitting_id IS NOT NULL)::int AS fit_linked,
  count(*) FILTER (WHERE frame_measured)::int AS frame_measured,
  count(*) FILTER (WHERE due7)::int AS due7,
  count(*) FILTER (WHERE due7 AND answered7)::int AS answered7,
  count(*) FILTER (WHERE due30)::int AS due30,
  count(*) FILTER (WHERE due30 AND answered30)::int AS answered30,
  count(*) FILTER (WHERE adjusted)::int AS measured_adjustments,
  CASE WHEN count(DISTINCT customer_id) FILTER (WHERE adjusted)>=5
    THEN count(*) FILTER (WHERE resolved)::int END AS resolved
 FROM eligible GROUP BY store HAVING count(DISTINCT customer_id)>=5 ORDER BY store`);
 return rows
}
module.exports.quality=quality;
