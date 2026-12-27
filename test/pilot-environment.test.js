'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),{spawn}=require('node:child_process'),net=require('node:net'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const run=require('../scripts/pilot-db');
const source=process.env.BV_PILOT_SOURCE_URL,target=process.env.BV_PILOT_TARGET_URL;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
test('strict pilot: marker, initial personal HQ account, encrypted backup and distinct empty restore',{skip:!source||!target,timeout:110000},async()=>{
 for(const u of [source,target])assert.ok(['localhost','127.0.0.1'].includes(new URL(u).hostname));
 assert.notEqual(new URL(source).pathname,new URL(target).pathname);
 const env={...process.env,DATABASE_URL:source,PILOT_MODE:'true',AUTH_ON:'true',DEMO_SEED:'off',PGSSL:'off',PILOT_INSTANCE_ID:randomUUID(),PILOT_ADMIN_USER:'pilot-admin',PILOT_ADMIN_PASS:'generated-test-'+randomUUID(),PILOT_BACKUP_KEY:require('crypto').randomBytes(32).toString('base64'),PILOT_RESTORE_TARGET_URL:target,PILOT_RESTORE_TARGET_ID:randomUUID()};
 env.PILOT_RESTORE_CONFIRM=env.PILOT_RESTORE_TARGET_ID;
 const {Pool}=require('pg'),a=new Pool({connectionString:source}),b=new Pool({connectionString:target});
 let child;const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bv-pilot-test-'));const backup=path.join(dir,'backup.bvenc');
 try{
  await assert.rejects(()=>run(env,['verify']));
  await run(env,['init']);await assert.rejects(()=>run(env,['init']));
  await run(env,['verify']);await assert.rejects(()=>run({...env,PILOT_INSTANCE_ID:randomUUID()},['verify']));
  const sock=net.createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
  child=spawn(process.execPath,['server.js'],{env:{...env,PORT:String(port)},stdio:'ignore'});
  let ready=false;for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:'+port+'/api/me')).ok){ready=true;break}}catch{}await delay(200)}assert.ok(ready);
  const login=async(username,pass)=>fetch('http://127.0.0.1:'+port+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username,pass})});
  const good=await login(env.PILOT_ADMIN_USER,env.PILOT_ADMIN_PASS);assert.equal(good.status,200);
  assert.equal((await login('hq',env.HQ_PASS||'not-legacy')).status,401);
  assert.equal((await a.query('SELECT count(*)::int n FROM customers')).rows[0].n,0);
  assert.equal((await a.query('SELECT sum(stock)::int n FROM inventory')).rows[0].n,0);
  await a.query("INSERT INTO customers(name,store) VALUES('Synthetic backup test','성수점')");
  const encrypted=await run(env,['backup',backup]);assert.ok(encrypted.bytes>0);
  await assert.rejects(()=>run(env,['backup',backup]));
  const bytes=await fs.readFile(backup);assert.equal(bytes.subarray(0,8).toString(),'BVPILOT1');assert.ok(!bytes.includes(Buffer.from('Synthetic backup test')));
  const corrupt=path.join(dir,'corrupt');bytes[bytes.length-1]^=1;await fs.writeFile(corrupt,bytes);
  await assert.rejects(()=>run(env,['restore',corrupt]));
  await run(env,['restore',backup]);
  assert.equal((await b.query('SELECT count(*)::int n FROM customers')).rows[0].n,1);
  assert.equal((await b.query('SELECT count(*)::int n FROM bv_sessions')).rows[0].n,0);
  assert.equal((await b.query('SELECT instance_id FROM bv_pilot_environment')).rows[0].instance_id,env.PILOT_RESTORE_TARGET_ID);
  assert.equal((await a.query('SELECT count(*)::int n FROM bv_sessions')).rows[0].n,1);
  await assert.rejects(()=>run(env,['restore',backup]));
 }finally{if(child){child.kill();await new Promise(r=>{if(child.exitCode!==null||child.signalCode!==null)r();else child.once('exit',r)})}await a.end();await b.end();await fs.rm(dir,{recursive:true,force:true})}
});
