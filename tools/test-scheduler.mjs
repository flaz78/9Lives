// From apps/gateway run node --import tsx ../../tools/test-scheduler.mjs with the PGlite test dependency.
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const {PGlite}=createRequire(new URL('../.memory-test/package.json',import.meta.url))('@electric-sql/pglite');
const db=new PGlite();
Object.assign(process.env,{OPENAI_API_KEY:'test',OPENAI_BASE_URL:'http://127.0.0.1:1/v1',TELEGRAM_AUTO_RESEARCH_BOT:'test',
  SKILLS_DIR:'../../workspace/skills',BOOTSTRAP_DIR:'../../workspace/bootstrap',TOOL_PROFILE:'supervised',REPORT_GRANTS:'{}',
  DATABASE_URL:'postgresql://127.0.0.1:1/unused',STREAM_PROVIDERS:''});
const server=createServer();
server.listen(0,'127.0.0.1');await once(server,'listening');
process.env.OPENAI_BASE_URL='http://127.0.0.1:'+server.address().port+'/v1';
try{
 const dir='src/storage/pg/migrations/';
 for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())await db.exec(readFileSync(dir+f,'utf8').replace(/^\uFEFF/,''));
 const {pool,query}=await import('../apps/gateway/src/storage/pg/pool.ts');
 pool.query=async(sql,params)=>{
    const r=await db.query(sql,params);return {...r,rowCount:r.rows.length||r.affectedRows};
 };
 const {saveZone,loadZone,jobRange,zoneInfo}=await import('../apps/gateway/src/runtime/schedulerZone.ts');
 const {preview,dashboard}=await import('../apps/gateway/src/runtime/dashboard.ts');
 const {scheduled,digest,reconcileSchedules}=await import('../apps/gateway/src/runtime/runStore.ts');
 const {grant}=await import('../apps/gateway/src/runtime/scheduledReports.ts');
 const {executeScheduledJob}=await import('../apps/gateway/src/runtime/scheduler.ts');
 const {telegramPin,resolveRecipient}=await import('../apps/gateway/src/runtime/scheduledTelegram.ts');
 const {encrypt}=await import('../apps/gateway/src/util/crypto.ts');
 const {toolRegistry}=await import('../apps/gateway/src/runtime/toolRegistry.ts');
 await import('../apps/gateway/src/runtime/searxngTools.ts');
 await import('../apps/gateway/src/runtime/browserTools.ts');
 await saveZone('auto');assert.equal(zoneInfo().zone,zoneInfo().automatic);
 await assert.rejects(saveZone('no/such'));
 for(const [zone,hour] of [['America/New_York',12],['Europe/Rome',6]]){
   await saveZone(zone);await loadZone();
   const time=preview({cron_expr:'30 7 * * *'},new Date('2026-12-22T05:30Z'))[0];
   assert.equal(new Date(time).getUTCHours(),hour);
 }
 const range=jobRange({start_date:'2026-03-29',end_date:'2026-03-29'});
 assert.equal(range.high-range.low+1,23*3600000);
 assert.equal(preview({cron_expr:'30 2 * * *'},new Date('2026-03-28T23:00Z'))[0],Date.parse('2026-03-30T00:30Z'));
 let n=0;
 for(const utc of ['2026-10-25T00:30Z','2026-10-25T01:30Z'])await scheduled('fold',new Date(utc),async()=>{n++});
 assert.equal(n,1);
 const workout={id:'w',live_id:'test',crew_id:null,enabled:true,cron_expr:'50 9 * * *',report_cron:'0 8 * * *',prompt:'original'};
 process.env.REPORT_GRANTS=JSON.stringify({w:{kind:'workout',hash:digest(JSON.stringify(['w','test',null,'0 8 * * *','original']))}});
 assert.equal(grant(workout),'workout');assert.throws(()=>grant({...workout,prompt:'changed'}));
 console.log('PASS zone persistence, DST, single occurrence, report rescheduling');
 const old=randomUUID(),other=randomUUID();
 for(const cause of [old,other]){
   const run=randomUUID();
   await query("insert into harness_occurrences(id,job_id,occurrence,state) values ($1,$2,now(),'ambiguous')",[cause,cause]);
   await query("insert into harness_runs(id,owner_hash,session_hash,turn_id,correlation_id,cause_id,state,phase) values($1,'x','s',$1,$1,$2,'paused','interrupted')",[run,cause]);
   if(cause===other)await query('insert into scheduled_delivery(occurrence_id,run_id) values($1,$2)',[cause,run]);
 }
 await reconcileSchedules();
 for(const cause of [old,other])assert.equal((await query('select state from harness_occurrences where id=$1',[cause])).rows[0].state,cause===old?'failed':'ambiguous');
 console.log('PASS recovery excludes uncertain deliveries');
 const bots=[{id:'test',token:'fake',whitelist:'123'}];
 await query("INSERT INTO secrets(key,ciphertext) VALUES('telegram.bots',$1)",[encrypt(JSON.stringify(bots))]);
 await db.exec(`insert into lives(id,name,skills) values('test','test','["telegram","searxng","browser"]');
 insert into jobs(id,live_id,name,cron_expr,prompt) values('scan','test','scan','0 10 * * *','ricerca web searxng.search browser__extractText');`);
 const job=(await query("select * from jobs where id='scan'")).rows[0];
 job.telegram_pin=await telegramPin(job);
 assert.throws(()=>resolveRecipient(job,[{...bots[0],whitelist:'123 456'}],'test'));
 await query("update jobs set telegram_pin=$1 where id='scan'",[job.telegram_pin]);
 let sent=0,mode='ok',step=0;
 toolRegistry.getTool('searxng.search').handler=async()=>({results:[{url:'https://example.org/'}]});
 toolRegistry.getTool('browser.extractText').handler=async()=>({text:'Source'});
 globalThis.fetch=async (url,options)=>{
   if(String(url).startsWith('https://api.telegram.org/botfake/')){
     assert.equal(JSON.parse(options.body).chat_id,'123');sent++;
     if(mode==='lost')throw Error('missing receipt');
     return Response.json({ok:true,result:{message_id:7}});
   }
   throw Error('Unexpected request');
 };
 server.on('request',async(req,res)=>{
   let body='';
   for await(const chunk of req)body+=chunk;
   const which=step++;
   if(mode==='long' && which===4)assert.equal(JSON.parse(body).tools,undefined);
   const call=which===0?['searxng__search',{query:'fixture'}]:['browser__extractText',{url:'https://example.org/'}];
   if(mode==='long' && which>1)call[1].url+='page'+which;
   const message=which===(mode==='long'?4:2)||mode==='skip'?{role:'assistant',content:'Report'}:{role:'assistant',content:null,
     tool_calls:[{id:'call'+which,type:'function',function:{name:call[0],arguments:JSON.stringify(call[1])}}]};
   res.writeHead(200,{'Content-Type':'application/json'});
   res.end(JSON.stringify({choices:[{message}]}));
 });
 const fire=day=>scheduled(job.id,new Date('2026-12-'+day+'T09:00Z'),(cause,signal)=>
    executeScheduledJob(job,'cron:scan:'+day,cause,signal,()=>{}));
 await fire(22);assert.equal(sent,1);
 assert.equal(await fire(22),false);
 mode='skip';await assert.rejects(fire(23),/research/);
 assert.equal((await dashboard(true)).jobs[0].state,'failed');
 mode='long';step=0;await fire(21);assert.equal(step,5);assert.equal(sent,2);
 mode='lost';step=0;await assert.rejects(fire(24),/delivery/);
 assert.equal((await dashboard(true)).jobs[0].state,'ambiguous');
 assert.equal(await fire(25),false);assert.equal(sent,3);
 console.log('PASS scheduled research, Telegram receipt, false success blocked, no resend on uncertainty');
}finally{server.close();await db.close()}
