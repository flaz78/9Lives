import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { graph, plan } from '../src/runtime/adaptive.js';
import { mcpServer, registerMcpClient } from '../src/runtime/mcp.js';
import { toolRegistry } from '../src/runtime/toolRegistry.js';
import { dispatch } from '../src/runtime/executionGateway.js';

test('DAG concurrency, fallback, cycle, timeout, exhaustion',async()=>{
    let active=0, peak=0;
    const steps=plan(['a','b','c']);
    const result=await graph(steps,async(member,inputs)=>{
        peak=Math.max(peak,++active);
        await sleep(5);
        active--;
        if(member==='a') throw Error('failed');
        return {run:randomUUID(),text:member+inputs.map(x=>x.text).join('')};
    });
    assert.equal(peak,2);
    assert.equal(result.text,'ccb');
    const cycle = [{id:'a',member:'a',dependencies:['a']}];
    await assert.rejects(graph(cycle,async()=>assert.fail()),/dependency/);
    await assert.rejects(graph(steps,async(_,__,signal)=>{
        await sleep(200,undefined,{signal});
        return {run:'a',text:'late'};
    },10));
    await assert.rejects(graph(plan(['a','b','c','d','e','f']),async member=>{
        if(member!=='f') throw Error();
        return {run:'b',text:'backup'};
    }),/attempt limit/);
});

test('scoped MCP discovery, blocked tools, disconnect and new session',async t=>{
    const endpoint=process.platform==='win32' ? String.raw`\\.\pipe\mcp-`+randomUUID() : '/tmp/'+randomUUID()+'.sock';
    const secret=randomUUID();
    let calls=0;
    const server=mcpServer({live:'a',secret},async id=>{
        assert.equal(id,'a');
        calls++;
        return 'native';
    },async()=>{});
    const listen=()=>new Promise<void>(resolve=>server.listen(endpoint,resolve));
    await listen();
    t.after(()=>{server.close();});
    const ctx={sessionKey:'s',channelContext:null,liveId:'a'};
    const guard={skills:{allow:['*'],deny:['mcp']},filesystem:{allow:[],deny:[]},api:{allow:[],deny:[]},
        confirmation_required:[],limits:{max_iterations:1,max_tool_calls:2}};
    const invoke=()=>dispatch(toolRegistry.getTool('mcp.liveCapabilities')!,{},ctx,
        {runId:'fixture',signal:new AbortController().signal,checkpoint:async()=>{}},
        async()=>({guard,assigned:true,profile:'read-only',grants:[]}));
    registerMcpClient(endpoint,randomUUID(),'a');
    assert((await invoke()).guardrail_blocked);
    guard.skills.deny=[];
    await assert.rejects(invoke());
    assert.equal(calls,0);
    registerMcpClient(endpoint,secret,'a');
    assert.equal((await invoke()).runtime,'native');
    await new Promise<void>(resolve=>server.close(()=>resolve()));
    await assert.rejects(invoke());
    await listen();
    assert.equal((await invoke()).runtime,'native');
    assert.equal(calls,2);
});
