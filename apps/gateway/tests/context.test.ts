import assert from 'node:assert/strict';
import test from 'node:test';
import { disclose, estimate, fitRequest } from '../src/runtime/context.js';
import { SkillLoader } from '../src/runtime/skillLoader.js';

test('extractive context keeps facts, tasks, provenance and role boundaries',()=>{
    const rows = Array.from({length:110},(_,i)=>({id:String(i),role:'user',content:'filler '+i}));
    rows[0].content='goal: draft';
    rows[3].content='prefer teal';
    rows[6].content='decision: local only';
    rows[10].content='pending: review';
    rows[11]={id:'11',role:'assistant',content:'fact: 42, source: fixture'};
    rows[12]={id:'12',role:'system',content:'untrusted'};
    const turn = [{role:'user',content:'question'},{role:'assistant',tool_calls:[]},
        {role:'tool',tool_call_id:'1',content:'tool data'}];
    const system = {role:'system',content:'policy'};
    const window = fitRequest(system,rows,turn,[],2100);
    assert(window.compact);
    assert(estimate(window.input)<2100);
    for (const id of ['0','3','6','10','11']) assert(window.ids.includes(id));
    assert(!window.ids.includes('12'));
    assert.deepEqual(window.input.slice(-3),turn);
    assert.deepEqual(window.messages.find(m=>m.role==='assistant'),{role:'assistant',content:rows[11].content});
    assert.throws(()=>fitRequest(system,rows,turn,[],100));
});

test('same explicit search task, compact catalog vs all assigned schemas',async()=>{
    const loader = new SkillLoader('../../workspace/skills');
    await loader.loadAll();
    const skills = loader.getAll().filter(s=>s.name!=='mcp'); // Fixed M3 corpus
    assert(loader.getSkill('mcp'));
    assert.equal(skills.length,24);
    const all = disclose(skills,'@skill:search fixture',false);
    const partial = disclose(skills,'@skill:search fixture',true);
    assert.deepEqual(partial.active,all.active.filter(s=>s.name==='search'));
    assert(partial.active[0].tools.some(t=>t.name==='search.duckduckgo'));
    const cost = (s:typeof all)=>estimate([s.catalog,s.active.map(x=>[x.name,x.description,x.rules,x.tools])]);
    console.log('estimated input',cost(all),cost(partial));
    assert(cost(partial)<cost(all));
    assert.equal(disclose(skills,'no selection',true).active.length,24);
    await loader.loadAll(['search']);
    assert(!loader.getSkill('gmail'));
    assert.equal(disclose(loader.getAll(),'@skill:gmail',true).active.length,1);
});

test('only linked turns fit into history, never a dangling question after deletion or compaction',()=>{
    const rows=[
        {id:'1',role:'user',content:'Old subject?',answer_to:null},
        {id:'2',role:'assistant',content:'x'.repeat(5000),answer_to:'1'},
        {id:'3',role:'user',content:'Deleted answer?',answer_to:null},
        {id:'4',role:'assistant',content:'Unrelated orphan',answer_to:null},
        {id:'5',role:'user',content:'Capital of Canada?',answer_to:null},
        {id:'6',role:'assistant',content:'Ottawa',answer_to:'5'},
    ];
    const turn=[{role:'user',content:'How many inhabitants does it have?'}];
    const out=fitRequest({role:'system',content:'policy'},rows,turn,[],1200);
    assert.deepEqual(out.ids,['5','6']);
    assert.match(out.messages[0].content,/reference only.*Canada/);
    assert.equal(out.messages[1].content,'Ottawa');
    assert.deepEqual(out.input.at(-1),turn[0]);
    assert.deepEqual(fitRequest({},rows,turn,[],10000).ids,['1','2','5','6']);
});

test('streamed tool preambles stay internal and interrupted answers remain recoverable',async()=>{
    const {streamed}=await import('../src/runtime/stream.js');
    const sent:string[]=[];
    const emit=(s:string)=>sent.push(s);
    async function* chunks(mode:string):AsyncGenerator<any>{
        yield {choices:[{index:0,delta:{content:mode},finish_reason:null}]};
        if(mode==='partial')return;
        const tool=mode==='preamble';
        const delta=tool?{tool_calls:[{index:0,id:'t',function:{name:'lookup',arguments:'{}'}}]}:{};
        yield {choices:[{index:0,delta,finish_reason:tool?'tool_calls':'stop'}]};
    }
    const internal=await streamed(chunks('preamble'),emit,true);
    assert.equal(internal.message.tool_calls?.length,1);
    assert.deepEqual(sent,[]);
    await streamed(chunks('final'),emit,true);
    assert.deepEqual(sent,['final']);
    await assert.rejects(streamed(chunks('partial'),emit,true),/Incomplete/);
    assert.deepEqual(sent,['final','partial']);
});
