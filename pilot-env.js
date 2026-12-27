'use strict';
const fs=require('node:fs');
const id=v=>typeof v==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(v);
function config(env){
 if(env.PILOT_MODE!=='true'||env.AUTH_ON!=='true'||env.DEMO_SEED!=='off'||!id(env.PILOT_INSTANCE_ID))throw Error('Explicit PILOT_MODE=true, AUTH_ON=true, DEMO_SEED=off and PILOT_INSTANCE_ID UUID required');
 const u=dbUrl(env.DATABASE_URL,env);
 return {url:u,instance:env.PILOT_INSTANCE_ID}
}
function dbUrl(value,env){
 let u;try{u=new URL(value)}catch{throw Error('PostgreSQL URL required')}
 if(!['postgres:','postgresql:'].includes(u.protocol)||!u.hostname||!/^\/[A-Za-z0-9_][A-Za-z0-9_-]{0,62}$/.test(u.pathname)||u.search||u.hash)throw Error('Use a PostgreSQL URL without query parameters');
 if(env.PGSSL==='off'&&!['localhost','127.0.0.1','[::1]'].includes(u.hostname)&&env.PILOT_PRIVATE_NETWORK!=='true')throw Error('Non-TLS database needs explicit private-network configuration');
 return u
}
function poolOptions(url,env){
 return {connectionString:url.href,ssl:env.PGSSL==='off'?false:{rejectUnauthorized:true,...(env.PILOT_CA_FILE?{ca:fs.readFileSync(env.PILOT_CA_FILE,'utf8')}:{})},connectionTimeoutMillis:8000}
}
async function verify(pool,env){
 const c=config(env);if(!pool)throw Error('Pilot PostgreSQL required');
 const r=await pool.query('SELECT instance_id FROM bv_pilot_environment WHERE singleton=true');
 if(r.rows.length!==1||r.rows[0].instance_id!==c.instance)throw Error('Pilot database marker does not match the configured instance');
 return true
}
async function empty(pool){
 const {rows}=await pool.query("SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_%' AND c.relkind IN ('r','p','v','m','S','f')");
 if(rows[0].n!==0)throw Error('Target is not empty; refusing to modify it')
}
module.exports={config,dbUrl,poolOptions,verify,empty,id};
