import { createServer as ipcServer } from 'node:net';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { SessionLanes } from '../src/runtime/lanes.js';

test('global cap, round robin and cleanup after rejection', async () => {
    const lanes = new SessionLanes(2);
    let count = 0, peak = 0;
    const order: number[] = [];
    const tasks = ['a','a','b','c','d'].map((key,i)=>lanes.enqueue(key,async()=>{
        order.push(i);
        peak = Math.max(peak,++count);
        await sleep(5);
        count--;
        if (!i) throw Error('fixture');
    }));
    const results = await Promise.allSettled(tasks);
    await sleep(0);
    assert.equal(results[0].status,'rejected');
    assert.equal(peak,2);
    assert.deepEqual(order,[0,2,3,4,1]);
    assert.equal(lanes.sessions,0);
});

test('temporary database and fake model', {skip:!process.env.HARNESS_FIXTURE}, async t=>{
    const url = process.env.HARNESS_FIXTURE!;
    assert.match(url,/^postgresql:\/\/postgres:[a-f0-9]+@127\.0\.0\.1:\d+\/fixture$/);
    process.env.DATABASE_URL=url;
    process.env.OPENAI_API_KEY='fixture';
    process.env.SKILLS_DIR='../../workspace/skills';
    process.env.BOOTSTRAP_DIR='../../workspace/bootstrap';
    let interrupted=false;
    let fault='';
    const server = createServer((req,res)=>{
        let body='';
        req.on('data',chunk=>{body+=chunk;});
        req.on('end',()=>{
        if (fault==='timeout') return;
        if (fault==='invalid') {
            res.setHeader('content-type','application/json');
            res.end(JSON.stringify({choices:[{message:{role:'assistant',content:null,
                tool_calls:[{id:'bad',type:'function',function:{name:'chat__clearMemory',arguments:'{'}}]}}]}));
            return;
        }
        if (JSON.parse(body).stream) {
            res.setHeader('content-type','text/event-stream');
            for (const text of ['fixture-','answer']) {
                res.write('data: '+JSON.stringify({choices:[{index:0,delta:{content:text},finish_reason:null}]})+'\n\n');
            }
            if (!interrupted) res.write('data: '+JSON.stringify({choices:[{index:0,delta:{},finish_reason:'stop'}],
                usage:{total_tokens:12}})+'\n\n');
            res.end('data: [DONE]\n\n');
            return;
        }
        res.setHeader('content-type','application/json');
        res.end(JSON.stringify({choices:[{message:{role:'assistant',content:body.includes('You are a crew supervisor') ?
            JSON.stringify({steps:[{liveId:'fixture',task:'draft',kind:'draft'}]}) : 'fixture-answer'}}]}));
        });
    });
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
    t.after(()=>{server.close();});
    const addr = server.address();
    assert(addr && typeof addr !== 'string');
    process.env.OPENAI_BASE_URL='http://127.0.0.1:'+addr.port+'/v1';
    const {pool,query} = await import('../src/storage/pg/pool.js');
    t.after(()=>pool.end());
    const store = await import('../src/runtime/runStore.js');
    const {nativeRuntime} = await import('../src/runtime/nativeRuntime.js');
    const {runLive,explicitSearch} = await import('../src/runtime/orchestrator.js');
    const prompt='Cerca sul web le ultime notizie di Saluzzo e fammi un riepilogo citando le fonti';
    assert.equal(explicitSearch(prompt),'le ultime notizie di Saluzzo');
    assert.equal(explicitSearch('Non cercare sul web dati personali'),'');
    assert.equal(explicitSearch('Cerca in memoria la mia nota'),'');
    const {toolRegistry:registry}=await import('../src/runtime/toolRegistry.js');
    await import('../src/runtime/searxngTools.js');
    const search=registry.getTool('searxng.search')!;
    const saved=search.handler;
    let queries=0;
    search.handler=async(_,args)=>{
        assert.equal(args.query,'le ultime notizie di Saluzzo');
        queries++;
        return {results:[{title:'test',content:'data',url:'https://example.org/news'}]};
    };
    const tg={liveId:'fixture',sessionKey:'telegram:live:fixture:test:1',userMessage:prompt,
        approver:{principal:'test',scope:'test',notify:async()=>{throw Error('Unexpected approval');},autoResearch:async()=>true}};
    await runLive(tg);
    assert.equal(queries,0);
    await query("UPDATE lives SET skills='[\"searxng\"]' WHERE id='fixture'");
    const answer=await runLive(tg);
    assert.equal(queries,1);
    assert.match(answer,/fixture-answer/);
    assert.match(answer,/https:\/\/example.org\/news/);
    await runLive({...tg,allowedToolNames:['job.list']});
    assert.equal(queries,1);
    await query("UPDATE lives SET skills='[]' WHERE id='fixture'");
    await query("DELETE FROM chat_history WHERE session_key=$1",[tg.sessionKey]);
    search.handler=saved;

    const ticket = randomUUID();
    let run = '', final = '';
    const request = {sessionKey:'canary-session',liveId:'fixture',userMessage:'canary-secret',
        replayTicket:ticket,onRun:(id:string)=>{run=id;},onDone:(text:string)=>{final=text;}};
    assert.equal(await runLive(request),'fixture-answer');
    assert.equal(final,'fixture-answer');
    const events = await store.replay(run,ticket);
    assert.deepEqual(events.map(e=>e.state),['queued','running','completed']);
    assert.deepEqual(await store.replay(run,ticket,1),events.slice(1));
    assert.deepEqual(await store.replay(run,'wrong'),[]);
    assert(!JSON.stringify(events).includes('canary'));
    assert.equal(await store.finish(run,'cancelled'),undefined);

    await query(`INSERT INTO chat_history(live_id,session_key,role,content)
        SELECT 'fixture','long','user','fact '||n FROM generate_series(1,32) n`);
    await runLive({...request,sessionKey:'long'});
    assert.equal((await query("SELECT id FROM chat_history WHERE session_key='long'")).rowCount,34);
    const cp = await query('SELECT selected_ids FROM context_checkpoints');
    assert.equal(cp.rowCount,1);
    const other = await query("SELECT id FROM chat_history WHERE session_key='canary-session'");
    assert(other.rows.every(x=>!cp.rows[0].selected_ids.includes(x.id)));
    await query("DELETE FROM chat_history WHERE session_key='long'");
    assert.equal((await query('SELECT * FROM context_checkpoints')).rowCount,0);
    assert.equal(other.rowCount,2);

    const blocked = nativeRuntime(async (_,ctx)=>{
        await sleep(5000,undefined,{signal:ctx.signal});
        return 'unexpected';
    });
    const cancel = await blocked.start({sessionKey:'abort',onRun:(id,key)=>{
        assert(!blocked.cancel(id,'wrong'));
        assert(blocked.cancel(id,key));
    }});
    assert.equal(cancel.status,'cancelled');
    assert.equal((await blocked.start({sessionKey:'deadline',timeoutMs:100})).status,'cancelled');

    const prior = randomUUID();
    const retry = nativeRuntime(async ()=>'safe');
    await store.createRun(prior,ticket,'resume',undefined,store.digest(JSON.stringify([null,null,null,null])));
    await store.checkpoint(prior,'model');
    await query("UPDATE harness_runs SET lease_until=now() WHERE id=$1",[prior]);
    await store.recover();
    await assert.rejects(retry.resume(prior,'wrong',{sessionKey:'resume'}));
    assert.equal((await retry.resume(prior,ticket,{sessionKey:'resume'})).status,'completed');
    await assert.rejects(retry.resume(prior,ticket,{sessionKey:'resume'}));
    {
    const {manageRun,observe}=await import('../src/runtime/observatory.js');
    assert.equal(await manageRun(prior,'cancel'),false);
    const interrupted=randomUUID();
    await store.createRun(interrupted,ticket,'stopped');
    await query("UPDATE harness_runs SET lease_until=now() WHERE id=$1",[interrupted]);
    await store.recover();
    assert.equal(await manageRun(interrupted,'archive'),true);
    assert.ok((await observe(undefined,true)).some((r:any)=>r.id===interrupted));
    assert.equal(await manageRun(interrupted,'cancel'),false);
    assert.equal(await manageRun(interrupted,'restore'),true);
    assert.equal(await manageRun(interrupted,'cancel'),true);
    assert.equal((await store.replay(interrupted,ticket)).at(-1).state,'cancelled');
    const failed=randomUUID();
    await store.createRun(failed,ticket,'again',undefined,store.digest(JSON.stringify([null,null,null,null])));
    await store.checkpoint(failed,'model');
    await store.finish(failed,'failed','execution');
    const again=()=>store.createRun(randomUUID(),ticket,'again',undefined,store.digest(JSON.stringify([null,null,null,null])),failed,true);
    await assert.rejects(retry.resume(failed,ticket,{sessionKey:'again'}));
    assert.equal((await Promise.allSettled([again(),again()])).filter(x=>x.status==='fulfilled').length,1);
    }
    for (const mode of ['dispatch','returned','expired','mixed']) {
        const id=randomUUID(), key='research-'+mode;
        await store.createRun(id,ticket,key);
        await store.checkpoint(id,'model');
        for (const name of [mode==='mixed'?'gmail.sendEmail':'searxng.search','browser.extractText']) {
            const invocation=randomUUID();
            await store.recordTool(id,invocation,name);
            await store.checkpoint(id,'dispatch',invocation);
            if(name!=='browser.extractText'||mode==='returned') await store.checkpoint(id,'returned',invocation);
        }
        if(mode==='expired'){
            await query('UPDATE harness_runs SET lease_until=now() WHERE id=$1',[id]);
            await store.recover();
        } else await store.finish(id,'failed','execution');
        const last=(await store.replay(id,ticket)).at(-1);
        assert.equal(last.phase, mode==='mixed'?'ambiguous':'interrupted');
        assert.equal(last.state, mode==='mixed'?'paused':'failed');
        if(mode!=='mixed') assert.equal((await retry.start({sessionKey:key})).status,'completed');
    }
    const crash = randomUUID();
    await store.createRun(crash,ticket,'effect');
    await store.checkpoint(crash,'model');
    await store.checkpoint(crash,'dispatch',randomUUID());
    await query("UPDATE harness_runs SET lease_until=now() WHERE id=$1",[crash]);
    await store.recover();
    assert.equal((await store.replay(crash,ticket)).at(-1).phase,'ambiguous');
    const {manageRun}=await import('../src/runtime/observatory.js');
    assert.equal(await manageRun(crash,'archive'),false);
    assert.equal(await manageRun(crash,'cancel'),false);
    await assert.rejects(store.checkpoint(crash,'model'));
    const {dispatch} = await import('../src/runtime/executionGateway.js');
    const {decide} = await import('../src/runtime/approvals.js');
    const {GuardrailLoader} = await import('../src/runtime/guardrailLoader.js');
    const loader = new GuardrailLoader(process.env.BOOTSTRAP_DIR!);
    const guard = loader.merge(await loader.loadGlobal(),{});
    guard.skills = {allow:['*'],deny:[]};
    let sent = 0;
    for (const action of ['deny','expire','policy','arguments','approve']) {
        const input = {confirm:true};
        const policy = {assigned:true,guard,profile:'supervised',grants:[]};
        const tool = {name:'chat.clearMemory',description:'fixture',sideEffecting:true,
            inputSchema:{type:'object',properties:{confirm:{type:'boolean'}},required:['confirm']},
            handler:async()=>{sent++;return 'sent';}};
        const agent = nativeRuntime(async (_,control)=>{
            const result = await dispatch(tool,input,{sessionKey:'s',liveId:'fixture',channelContext:null},
                control,async()=>policy,{principal:'owner',scope:'s',notify:async ({nonce})=>{
                    assert.equal(sent,0);
                    assert(!await decide('other','s',nonce,true));
                    assert(!await decide('owner','other',nonce,true));
                    if (action === 'expire') {
                        await query('UPDATE harness_approvals SET expires_at=now() WHERE nonce=$1',[nonce]);
                        assert(!await decide('owner','s',nonce,true));
                        return;
                    }
                    if(action==='approve'){
                        const sibling=await query(`INSERT INTO harness_approvals
                            (nonce,principal_hash,scope_hash,run_id,invocation,tool,args_hash,policy_hash,status)
                            SELECT gen_random_uuid(),principal_hash,scope_hash,run_id,gen_random_uuid(),tool,args_hash,policy_hash,'pending'
                            FROM harness_approvals WHERE nonce=$1 RETURNING nonce`,[nonce]);
                        assert(!await decide('owner','s',nonce,true,true));
                        assert(await decide('owner','s',sibling.rows[0].nonce,false));
                    }
                    assert(await decide('owner','s',nonce,action!=='deny',action==='approve'));
                    assert(!await decide('owner','s',nonce,true));
                    if (action==='policy') policy.assigned=false;
                    if (action==='arguments') input.confirm=false;
                }});
            return result === 'sent' ? 'sent' : 'blocked';
        });
        const outcome = await agent.start({sessionKey:'s'});
        assert.equal(outcome.status,'completed');
        assert.equal(outcome.text,action==='approve'?'sent':'blocked');
    }
    assert.equal(sent,1);
    const {codexTurn,compatible,CodexEvents} = await import('../src/runtime/codexAdapter.js');
    assert(compatible('native','google',false));
    assert(!compatible('codex','ollama',true));
    assert(!compatible('codex','isolated-responses',false));
    assert.throws(()=>new CodexEvents().accept('{"type":"version","version":"old"}'));
    const endpoint = process.platform==='win32' ? String.raw`\\.\pipe\lives-`+randomUUID() : '/tmp/'+randomUUID()+'.sock';
    const thread = randomUUID();
    let mode = 'complete';
    const serverIPC = ipcServer(socket=>{
        socket.on('error',()=>{});
        socket.once('data',()=>{
            if (mode==='abort') return;
            socket.end([{type:'version',version:'codex-cli 0.179.0'},
                {type:'thread.started',thread_id:thread},{type:'turn.started'},
                {type:'item.completed',item:{type:'agent_message',text:'verified'}},
                ...(mode==='complete'?[{type:'turn.completed'}]:[])].map(e=>JSON.stringify(e)+'\n').join(''));
        });
    });
    await new Promise<void>(resolve=>serverIPC.listen(endpoint,resolve));
    t.after(()=>{serverIPC.close();});
    const cli = nativeRuntime(async (_,ctrl)=>codexTurn(ctrl,'fixture','test',endpoint));
    const completed = await cli.start({sessionKey:'cli'});
    assert.equal(completed.status,'completed');
    assert.equal((await query('SELECT engine_thread FROM harness_runs WHERE id=$1',[completed.id])).rows[0].engine_thread,thread);
    mode='incomplete';
    assert.equal((await cli.start({sessionKey:'cli'})).status,'failed');
    mode='abort';
    assert.equal((await cli.start({sessionKey:'cli',timeoutMs:200})).status,'cancelled');
    const {runCrew}=await import('../src/runtime/crewOrchestrator.js');
    process.env.ADAPTIVE_CREWS='1';
    await query("INSERT INTO lives(id,name) VALUES ('reviewer','reviewer')");
    await query(`INSERT INTO crews(id,name,member_live_ids) VALUES('team','team','["fixture","reviewer"]')`);
    for (const mode of ['router_only','pipeline','supervisor_llm','adaptive']) {
        await query("UPDATE crews SET orchestration_mode=$1 WHERE id='team'",[mode]);
        const text=await runCrew({crewId:'team',sessionKey:'team-'+mode,userMessage:'fixture'});
        assert.match(text,/fixture-answer/);
    }
    const receipts=await query('SELECT receipt FROM crew_receipts');
    assert.equal(receipts.rowCount,2);
    assert(receipts.rows.every(x=>x.receipt.status==='completed'));
    mode='complete';
    process.env.CODEX_SOCKET=endpoint;
    process.env.CODEX_ISOLATED='1';
    await query("UPDATE lives SET runtime_engine='codex', model_provider='isolated-responses' WHERE id='reviewer'");
    assert.equal(await runCrew({crewId:'team',sessionKey:'mixed',userMessage:'fixture'}),'verified');
    process.env.CODEX_ISOLATED='0';
    await assert.rejects(runCrew({crewId:'team',sessionKey:'rejected',userMessage:'fixture'}),/Incompatible/);
    await query("DELETE FROM crew_chat_history WHERE crew_id='team'");
    assert.equal((await query("SELECT id FROM chat_history WHERE parent_crew='team'")).rowCount,0);
    const {observe}=await import('../src/runtime/observatory.js');
    const deltas:string[]=[];
    process.env.STREAM_PROVIDERS='openai';
    const streamed={...request,sessionKey:'stream',onDelta:(delta:string)=>deltas.push(delta)};
    assert.equal(await runLive(streamed),'fixture-answer');
    assert.deepEqual(deltas,['fixture-','answer']);
    assert.equal((await observe() as any[]).find(row=>row.id===run).measured_tokens,12);
    interrupted=true;
    await assert.rejects(runLive(streamed));
    assert.equal((await store.replay(run,ticket)).at(-1).state,'failed');
    delete process.env.STREAM_PROVIDERS;
    process.env.RUN_BUDGETS=JSON.stringify({live:{fixture:1}});
    await assert.rejects(runLive(request));
    assert.equal((await observe() as any[]).find(row=>row.id===run).failures,'budget');
    delete process.env.RUN_BUDGETS;
    fault='invalid';
    await assert.rejects(runLive(request));
    assert.equal((await query('SELECT invocation FROM harness_tools WHERE run_id=$1',[run])).rowCount,0);
    fault='timeout';
    await assert.rejects(runLive({...request,timeoutMs:400}));
    assert.equal((await store.replay(run,ticket)).at(-1).state,'cancelled');
    fault='';
    assert(!JSON.stringify(await observe()).includes('canary'));
    assert(!JSON.stringify(await observe(run)).includes(ticket));
    const broken = nativeRuntime(async()=>{ await query('SELECT 1/0');return 'unexpected'; });
    assert.equal((await broken.start({sessionKey:'db'})).status,'failed');
    let effects = 0;
    const fire = () => store.scheduled('fixture',new Date(0),async()=>{effects++;});
    await Promise.all([fire(),fire()]);
    await fire();
    assert.equal(effects,1);
    assert.equal((await query("SELECT name FROM lives WHERE id='fixture'")).rows[0].name,'test');
});
