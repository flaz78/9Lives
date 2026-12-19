import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../src/runtime/executionGateway.js';
import { GuardrailLoader } from '../src/runtime/guardrailLoader.js';
import { pinned, sameOriginRedirect } from '../src/util/egress.js';

test('closed validation, disjoint allow lists, deny and worker requirement',()=>{
    const ctx = {sessionKey:'s',liveId:'fixture',channelContext:null};
    const tool = {name:'job.list',description:'test',inputSchema:{type:'object',properties:{liveId:{type:'string'}}},
        sideEffecting:false,handler:async()=>{}};
    const guard = {skills:{allow:['job'],deny:[] as string[]},filesystem:{allow:['**'],deny:[]},
        api:{allow:['*'],deny:[]},limits:{max_iterations:2,max_tool_calls:2},confirmation_required:[]};
    const policy = {guard,assigned:true,profile:'read-only',grants:[]};
    assert.equal(evaluate(tool,{},ctx,policy),'allow');
    assert.equal(evaluate(tool,{liveId:2},ctx,policy),'deny');
    assert.equal(evaluate(tool,{liveId:'other'},ctx,policy),'deny');
    assert.equal(evaluate(tool,{extra:true},ctx,policy),'deny');
    const merged = new GuardrailLoader('.').merge(guard,{skills:{allow:['other']}});
    assert.equal(evaluate(tool,{},ctx,{...policy,guard:merged}),'deny');
    guard.skills.deny.push('job.list');
    assert.equal(evaluate(tool,{},ctx,policy),'deny');
    assert.equal(evaluate({...tool,name:'blender.liveExecute'},{},ctx,policy),'isolation');
});

test('reject mixed DNS, private addresses and cross-origin redirects',async()=>{
    for (const ip of ['127.0.0.1','169.254.169.254','10.1.2.3','::1','::ffff:127.0.0.1','192.168.1.1']) {
        await assert.rejects(pinned('https://fixture.test',['fixture.test'],async()=>['8.8.8.8',ip]));
    }
    assert.throws(()=>sameOriginRedirect('https://fixture.test','//127.0.0.1'));
    assert.equal(sameOriginRedirect('https://fixture.test','/ok'),'https://fixture.test/ok');
});

test('streamed calls reassemble arguments and reject truncation before dispatch',async()=>{
    const {streamed}=await import('../src/runtime/stream.js');
    async function* chunks(finish:boolean):AsyncGenerator<any> {
        yield {choices:[{index:0,delta:{tool_calls:[{index:0,id:'a',function:{name:'job__list',arguments:'{'}}]}}]};
        yield {choices:[{index:0,delta:{tool_calls:[{index:0,function:{arguments:'}'}}]},
            finish_reason:finish?'tool_calls':null}]};
    }
    const result=await streamed(chunks(true));
    assert.deepEqual(JSON.parse(result.message.tool_calls![0].function.arguments),{});
    await assert.rejects(streamed(chunks(false)),/Incomplete/);
});
