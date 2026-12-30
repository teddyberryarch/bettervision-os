'use strict';
// Explicit empty-database enrollment; encrypted dump and restore into a different empty target only.
const fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {pipeline}=require('node:stream/promises'),{spawn}=require('node:child_process');
const pilot=require('../pilot-env');
const MAGIC=Buffer.from('BVPILOT1');
function key(env){const k=Buffer.from(env.PILOT_BACKUP_KEY||'','base64');if(k.length!==32)throw Error('PILOT_BACKUP_KEY must be a base64-encoded 32-byte key');return k}
function pgEnv(u,env){
 return {...process.env,PGHOST:u.hostname.replace(/^\[|\]$/g,''),PGPORT:u.port||'5432',PGDATABASE:decodeURIComponent(u.pathname.slice(1)),PGUSER:decodeURIComponent(u.username),PGPASSWORD:u.password?decodeURIComponent(u.password):(env.PGPASSWORD||''),PGSSLMODE:env.PGSSL==='off'?'disable':'verify-full',...(env.PILOT_CA_FILE?{PGSSLROOTCERT:env.PILOT_CA_FILE}:{}),PGCONNECT_TIMEOUT:'8'}
}
function run(cmd,args,u,env){
 return new Promise((resolve,reject)=>{const p=spawn(cmd,args,{env:pgEnv(u,env),stdio:['ignore','ignore','pipe']});let stderr='';p.stderr.on('data',x=>{stderr=(stderr+x).slice(-8000)});p.once('error',()=>reject(Error(cmd+' unavailable')));p.once('exit',n=>{if(n===0)return resolve();const reason=/password|authentication/i.test(stderr)?'authentication required or rejected':/version mismatch|server version/i.test(stderr)?'server/client version mismatch':/already exists/i.test(stderr)?'target schema already exists':/permission denied/i.test(stderr)?'permission denied':/connection|could not connect/i.test(stderr)?'connection failed':'check PostgreSQL tool output in the authorized environment';reject(Error(cmd+' failed; '+reason))});})
}
async function restoreList(dump,list){
 const toc=await new Promise((resolve,reject)=>{const p=spawn('pg_restore',['--list',dump],{stdio:['ignore','pipe','ignore']});let data='';p.stdout.on('data',x=>{data+=x;if(data.length>8*1024*1024){p.kill();reject(Error('Backup manifest exceeds limit'))}});p.once('error',()=>reject(Error('pg_restore unavailable')));p.once('exit',n=>n===0?resolve(data):reject(Error('Cannot read backup manifest')))});
 // A new PostgreSQL database already has public. Preserve it rather than dropping it.
 const filtered=toc.split('\n').filter(line=>!/^\d+;\s+\d+\s+\d+\s+SCHEMA\s+-\s+public(?:\s|$)/.test(line)&&!/^\d+;\s+\d+\s+\d+\s+COMMENT\s+-\s+SCHEMA\s+public(?:\s|$)/.test(line)).join('\n');
 await fsp.writeFile(list,filtered,{flag:'wx',mode:0o600})
}
async function withPool(u,env,fn){const {Pool}=require('pg'),p=new Pool(pilot.poolOptions(u,env));try{return await fn(p)}finally{await p.end()}}
async function init(env,c,prepare=false){
 return withPool(c.url,env,async p=>{
  const client=await p.connect();try{
   await client.query('BEGIN');
   await client.query("SELECT pg_advisory_xact_lock(hashtext('bv_pilot_enrollment'))");
   if(prepare){
    const {rows}=await client.query("SELECT to_regclass('bv_pilot_environment') AS marker");
    if(rows[0].marker){
     // Existing recognized pilots are read-only here. A mismatch must never be repaired automatically.
     await pilot.verify(client,env);await client.query('COMMIT');
     return {ok:true,action:'verified_marker'};
    }
    if(env.PILOT_ENROLL_CONFIRM!==c.instance)throw Error('Explicit empty pilot enrollment confirmation required');
   }
   await pilot.empty(client);
   await client.query('CREATE TABLE bv_pilot_environment(singleton BOOLEAN PRIMARY KEY CHECK(singleton),instance_id TEXT NOT NULL,created_at TIMESTAMPTZ DEFAULT now())');
   await client.query('INSERT INTO bv_pilot_environment(singleton,instance_id) VALUES(true,$1)',[c.instance]);await client.query('COMMIT');
   return {ok:true,action:'initialized',message:'Empty database marked; start the pilot server separately.'}
  }catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
 })
}
async function backup(env,c,file){
 if(!file)throw Error('Backup path required');const k=key(env);await withPool(c.url,env,p=>pilot.verify(p,env));
 const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'bv-backup-'));await fsp.chmod(dir,0o700);const dump=path.join(dir,'dump');let created=false;
 try{
  await run('pg_dump',['--format=custom','--no-owner','--no-privileges','--schema=public','--file='+dump],c.url,env);await fsp.chmod(dump,0o600);
  const iv=crypto.randomBytes(12),head=Buffer.concat([MAGIC,Buffer.from(c.instance),iv]);const cipher=crypto.createCipheriv('aes-256-gcm',k,iv);cipher.setAAD(head);
  await fsp.writeFile(file,head,{flag:'wx',mode:0o600});created=true;
  await pipeline(fs.createReadStream(dump),cipher,fs.createWriteStream(file,{flags:'a',mode:0o600}));
  await fsp.appendFile(file,cipher.getAuthTag());return {ok:true,action:'encrypted_backup',bytes:(await fsp.stat(file)).size}
 }catch(e){if(created)await fsp.unlink(file).catch(()=>{});throw e}finally{await fsp.rm(dir,{recursive:true,force:true})}
}
async function restore(env,c,file){
 const t=pilot.dbUrl(env.PILOT_RESTORE_TARGET_URL,env),newId=env.PILOT_RESTORE_TARGET_ID;
 if(!file||!pilot.id(newId)||newId===c.instance||env.PILOT_RESTORE_CONFIRM!==newId)throw Error('Separate target ID and matching explicit restore confirmation required');
 if(t.hostname===c.url.hostname&&String(t.port||5432)===String(c.url.port||5432)&&t.pathname===c.url.pathname)throw Error('Source and target must differ');
 const k=key(env),size=(await fsp.stat(file)).size,headLen=MAGIC.length+36+12;
 if(size<=headLen+16)throw Error('Invalid backup size');
 const fd=await fsp.open(file,'r'),head=Buffer.alloc(headLen),tag=Buffer.alloc(16);
 try{await fd.read(head,0,head.length,0);await fd.read(tag,0,16,size-16)}finally{await fd.close()}
 if(!head.subarray(0,MAGIC.length).equals(MAGIC)||head.subarray(MAGIC.length,MAGIC.length+36).toString()!==c.instance)throw Error('Backup source marker mismatch');
 const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'bv-restore-'));await fsp.chmod(dir,0o700);const dump=path.join(dir,'dump');
 try{
  const decipher=crypto.createDecipheriv('aes-256-gcm',k,head.subarray(headLen-12));decipher.setAAD(head);decipher.setAuthTag(tag);
  // Authenticate the entire backup before pg_restore receives any data.
  await pipeline(fs.createReadStream(file,{start:headLen,end:size-17}),decipher,fs.createWriteStream(dump,{flags:'wx',mode:0o600}));
  await withPool(t,env,p=>pilot.empty(p));
  const list=path.join(dir,'restore.list');await restoreList(dump,list);
  await run('pg_restore',['--exit-on-error','--single-transaction','--no-owner','--no-privileges','--use-list='+list,'--dbname='+decodeURIComponent(t.pathname.slice(1)),dump],t,env);
  await withPool(t,env,async p=>{
   await pilot.verify(p,env);const client=await p.connect();try{await client.query('BEGIN');
    // A restored copy must require fresh authentication and never impersonate the source.
    await client.query('UPDATE bv_pilot_environment SET instance_id=$1 WHERE singleton=true',[newId]);
    const {rows}=await client.query("SELECT to_regclass('bv_sessions') AS sessions,to_regclass('bv_principals') AS principals,to_regclass('users') AS legacy");
    if(rows[0].sessions)await client.query('DELETE FROM bv_sessions');
    if(rows[0].principals)await client.query('UPDATE bv_principals SET invite_hash=NULL,invite_until=NULL');
    if(rows[0].legacy)await client.query('UPDATE users SET token=NULL');
    await client.query('COMMIT');
   }catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
  });
  return {ok:true,action:'restored_to_empty_target',sessionsRevoked:true}
 }finally{await fsp.rm(dir,{recursive:true,force:true})}
}
async function main(env,args){
 const c=pilot.config(env),[action,file]=args;
 if(action==='init')return init(env,c);
 if(action==='prepare')return init(env,c,true);
 if(action==='verify'){await withPool(c.url,env,p=>pilot.verify(p,env));return {ok:true,action:'verified_marker'}}
 if(action==='backup')return backup(env,c,file);
 if(action==='restore')return restore(env,c,file);
 throw Error('Use init | prepare | verify | backup <new-file> | restore <backup-file>')
}
if(require.main===module)main(process.env,process.argv.slice(2)).then(r=>console.log(JSON.stringify(r))).catch(()=>{console.error('Pilot DB operation failed. Verify the requested action, markers, empty target, configuration and database/tool permissions. No credentials printed.');process.exitCode=1});
module.exports=main;
