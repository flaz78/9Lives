import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createServer as ipc } from 'node:net';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

const url=process.env.HARNESS_FIXTURE;
assert.match(url,/^postgresql:\/\/postgres:[a-f0-9]+@127\.0\.0\.1:\d+\/fixture$/);
const base=process.argv[2];
assert.match(base,/^dist\/benchmark-[0-9a-f]{32}$/);
const endpoint=process.platform==='win32'?String.raw`\\.\pipe\bench-`+randomUUID():'/tmp/'+randomUUID()+'.sock';
Object.assign(process.env,{DATABASE_URL:url,OPENAI_API_KEY:'fixture',SKILLS_DIR:'../../workspace/skills',
    BOOTSTRAP_DIR:'bootstrap',CODEX_SOCKET:endpoint,CODEX_ISOLATED:'1'});
const code='export const answer = 42;';
const report='Fixture report: 42 [source A]';
let bytes=0, sent=0;
const model=createServer((req,res)=>{
    let body='';
    req.on('data',chunk=>{body+=chunk;});
    req.on('end',()=>{
        bytes+=Buffer.byteLength(body);
        const {messages}=JSON.parse(body);
        const last=messages.at(-1);
        const call=last.content==='two reads';
        const content=last.content==='coding'?code:last.content==='recall' ? (body.includes('fact: violet')?'violet':'lost') : report;
        const message=call?{role:'assistant',content:null,tool_calls:[0,1].map(n=>({
            type:'function',id:'call'+n,function:{name:'job__list',arguments:'{}'}}))}:{role:'assistant',content};
        res.setHeader('content-type','application/json');
        res.end(JSON.stringify({choices:[{message}]}));
    });
});
const mock=ipc(socket=>socket.once('data',chunk=>{
    bytes+=chunk.length;
    socket.end([{type:'version',version:'codex-cli 0.179.0'},{type:'thread.started',thread_id:randomUUID()},
        {type:'turn.started'},{type:'item.completed',item:{type:'agent_message',text:JSON.parse(chunk.toString()).prompt.includes('coding')?code:report}},
        {type:'turn.completed'}].map(e=>JSON.stringify(e)+'\n').join(''));
}));
await new Promise(resolve=>mock.listen(endpoint,resolve));
await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
process.env.OPENAI_BASE_URL='http://127.0.0.1:'+model.address().port+'/v1';
const log=console.log;
console.log=()=>{};
const {pool,query}=await import('../src/storage/pg/pool.ts');
const oldPool=(await import('../'+base+'/storage/pg/pool.ts')).pool;
const store=await import('../src/runtime/runStore.ts');
const rows=[];
try {
    await query(`INSERT INTO lives(id,name,skills) VALUES ('bench','fixture','["cron_scheduler"]'),('peer','fixture','[]')`);
    await query(`INSERT INTO lives(id,name,runtime_engine,model_provider) VALUES ('engine','fixture','codex','isolated-responses')`);
    await query(`INSERT INTO crews(id,name,member_live_ids,orchestration_mode) VALUES ('benchmark','benchmark','["bench","peer"]','pipeline')`);
    for (const [label,path] of [['baseline','../'+base],['native','../src']]) {
        const {runLive}=await import(path+'/runtime/orchestrator.ts');
        const {runCrew}=await import(path+'/runtime/crewOrchestrator.ts');
        const {toolRegistry}=await import(path+'/runtime/toolRegistry.ts');
        toolRegistry.register({name:'job.list',description:'fixture',inputSchema:{type:'object',properties:{}},
            sideEffecting:false,handler:async()=>{sent++;return {items:[]};}});
        const cases=['report','multi-tool','long','crew','coding'];
        if(label==='native') cases.push('cron','recovery','coding-ipc');
        for (const scenario of cases) {
            for(let i=-3;i<30;i++) {
                const key=randomUUID();
                if (scenario==='long') await query(`INSERT INTO chat_history(live_id,session_key,role,content)
                    SELECT 'bench',$1,'user',CASE WHEN n=1 THEN 'fact: violet' ELSE 'filler' END FROM generate_series(1,40)n`,[key]);
                bytes=0;sent=0;
                let success=false;
                const start=performance.now();
                if (scenario==='cron') {
                    const fire=()=>store.scheduled(key,new Date(0),async()=>{sent++;});
                    await Promise.all([fire(),fire()]);
                    success=sent===1;
                } else if (scenario==='recovery') {
                    const id=randomUUID();
                    await store.createRun(id,key,key);
                    await store.checkpoint(id,'model');
                    await store.checkpoint(id,'dispatch',randomUUID());
                    await query('UPDATE harness_runs SET lease_until=now() WHERE id=$1',[id]);
                    await store.recover();
                    success=(await store.replay(id,key)).at(-1).phase==='ambiguous';
                } else if (scenario==='crew') {
                    success=await runCrew({crewId:'benchmark',sessionKey:key,userMessage:'report'})===report;
                } else {
                    const userMessage=scenario.startsWith('coding')?'coding':scenario==='long'?'recall':scenario==='multi-tool'?'two reads':'briefing from source A: 42';
                    const result=await runLive({liveId:scenario==='coding-ipc'?'engine':'bench',sessionKey:key,userMessage});
                    if (scenario.startsWith('coding')) {
                        assert.equal(result,code);
                        const file=base+'/'+key+'.mjs';
                        await writeFile(file,result,{flag:'wx'});
                        success=(await import('../'+file)).answer===42;
                    } else success=scenario==='long'?result==='violet':result===report && (scenario!=='multi-tool'||sent===2);
                }
                if (i>=0) rows.push({label,scenario,i,success,ms:+(performance.now()-start).toFixed(2),
                    bytes,callbacks:sent,processPeakKiB:process.resourceUsage().maxRSS});
            }
            const group=rows.slice(-30);
            const times=group.map(x=>x.ms).sort((a,b)=>a-b);
            log(label,scenario,group.filter(x=>x.success).length,times[14],times[28]);
        }
    }
    await writeFile('../../docs/harness/benchmark.json',JSON.stringify(rows,null,1)+'\n');
    assert(rows.filter(r=>r.label==='native').every(r=>r.success));
} finally {
    await Promise.all([pool.end(),oldPool.end()]);
    model.close();
    mock.close();
}
