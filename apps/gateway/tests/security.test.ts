import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../src/runtime/executionGateway.js';
import { GuardrailLoader } from '../src/runtime/guardrailLoader.js';
import { pinned, sameOriginRedirect } from '../src/util/egress.js';
import { agentEndpoint } from '../src/runtime/searxngTools.js';
import { toolRegistry } from '../src/runtime/toolRegistry.js';
import { decisions, privateOwner } from '../src/channels/telegram/decisions.js';
import { randomUUID } from 'node:crypto';

test('Telegram buttons and short commands are private, scoped and unambiguous',async()=>{
    const sent:any[]=[];
    const records:any[]=[];
    const bot:any={
        sendMessage:async(chat:string,text:string,opts:any)=>{
            sent.push({chat,text,opts});return {message_id:sent.length};
        }, editMessageText:async()=>{},answerCallbackQuery:async()=>{}
    };
    let authorized=true;
    const actions=decisions(bot,'fixture',async()=>authorized,async(...args)=>{records.push(args);return true;});
    const msg:any={chat:{type:'private',id:55},from:{id:55},message_id:100,text:'/approve'};
    const notice=()=>({nonce:randomUUID(),scope:'scope',tool:'job.create',fingerprint:'test'});
    const a=notice(),b=notice();
    assert(!privateOwner({...msg,forward_date:12},msg.from,['55']));
    assert(!privateOwner({...msg,chat:{type:'group',id:55}},msg.from,['55']));
    assert(!privateOwner(msg,msg.from,['@test']));
    await actions.notify('55',a);
    await actions.notify('55',b);
    await actions.command(msg,true);
    const buttons=sent[0].opts.reply_markup.inline_keyboard[0];
    assert(buttons.every((x:any)=>x.callback_data.length<=64));
    const q:any={id:'q',message:{chat:msg.chat,message_id:1},from:msg.from,data:buttons[1].callback_data};
    await actions.callback({...q,from:{id:56}});
    await actions.callback({...q,message:{...q.message,message_id:2}});
    authorized=false;
    await actions.callback(q);
    authorized=true;
    assert.equal(records.length,0);
    await actions.callback(q);
    await actions.callback(q);
    assert.equal(records.length,1);
    assert.deepEqual(records[0].slice(2),[a.nonce,false,false]);
    await actions.command({...msg,message_id:1},true);
    await actions.command({...msg,reply_to_message:{message_id:1}},true);
    await actions.command(msg,false);
    assert.equal(records.length,1);
    await actions.command(msg,true);
    assert.deepEqual(records[1].slice(2),[b.nonce,true,true]);
    const c=notice();
    await actions.notify('55',c);
    await actions.command({...msg,text:'/deny '+c.nonce},true);
    assert.deepEqual(records[2].slice(2),[c.nonce,false,false]);
});

test('SearXNG is scoped to the compose service, bounded and supervised',()=>{
    const tool=toolRegistry.getTool('searxng.search')!;
    const guard={skills:{allow:['*'],deny:[] as string[]},filesystem:{allow:[],deny:[]},
        api:{allow:['*'],deny:[] as string[]},limits:{max_iterations:2,max_tool_calls:2},confirmation_required:[]};
    const policy={guard,assigned:true,profile:'supervised',grants:[]};
    const ctx={sessionKey:'s',liveId:'fixture',channelContext:null};
    const check=(args:object)=>evaluate(tool,args,ctx,policy);
    assert.equal(check({query:'test'}),'ask');
    assert.equal(evaluate(tool,{query:'test'},ctx,policy,true),'allow');
    assert.equal(evaluate(tool,{query:'test'},ctx,{...policy,profile:'read-only'},true),'deny');
    assert.equal(evaluate(tool,{query:'test'},ctx,{...policy,guard:{...guard,confirmation_required:[tool.name]}},true),'ask');
    const browser={...tool,name:'browser.extractText',inputSchema:{type:'object',properties:{url:{type:'string'}},required:['url']}};
    assert.equal(evaluate(browser,{url:'https://example.org/'},ctx,policy,true),'allow');
    assert.equal(evaluate(browser,{url:'http://example.org/'},ctx,policy,true),'deny');
    assert.equal(evaluate({...tool,name:'chat.clearMemory',sideEffecting:true},{query:'test'},ctx,policy,true),'ask');
    assert.equal(evaluate({...tool,name:'browser.navigate'},{query:'test'},ctx,policy,true),'isolation');
    const reddit={...tool,name:'reddit.search'};
    assert.equal(evaluate(reddit,{query:'test'},ctx,policy),'ask');
    assert.equal(evaluate(reddit,{query:'test'},ctx,policy,true),'allow');
    assert.equal(evaluate(reddit,{query:'test'},ctx,{...policy,assigned:false},true),'deny');
    const old=process.env.OFFLINE_WEB_READER;
    try {
        process.env.OFFLINE_WEB_READER='1';
        const nav={...browser,name:'browser.navigate',sideEffecting:true};
        assert.equal(evaluate(nav,{url:'https://example.org/'},ctx,policy,true),'allow');
        assert.equal(evaluate(nav,{url:'http://example.org/'},ctx,policy,true),'deny');
        assert.equal(evaluate(nav,{url:'https://example.org/'},ctx,policy),'ask');
        assert.equal(evaluate({...nav,name:'browser.screenshot'},{url:'https://example.org/'},ctx,policy,true),'isolation');
    } finally {if(old===undefined)delete process.env.OFFLINE_WEB_READER;else process.env.OFFLINE_WEB_READER=old;}
    for (const n of [1,5,10]) assert.equal(check({query:'test',max_results:n}),'ask');
    for (const n of [0,11,1.5,'3',null]) assert.equal(check({query:'test',max_results:n}),'deny');
    assert.equal(check({query:'   '}),'deny');
    assert.equal(check({query:'test',url:'http://localhost'}),'deny');
    assert.equal(evaluate(tool,{query:'test'},ctx,{...policy,assigned:false}),'deny');
    assert.equal(evaluate(tool,{query:'test'},ctx,{...policy,profile:'read-only'}),'deny');
    guard.api.deny.push('http://searxng:8080/search');
    assert.equal(check({query:'test'}),'deny');
    assert.equal(evaluate(tool,{query:'test'},ctx,policy,true),'deny');
    assert.equal(agentEndpoint('http://searxng:8080/'),'http://searxng:8080');
    for(const url of ['http://localhost:8080','http://searxng:8081','http://searxng:8080/admin','http://searxng:8080@other'])assert.throws(()=>agentEndpoint(url));
});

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

test('scheduled reports pin job, schedule, live, recipient and weather date',async()=>{
    const {grant,forecast}=await import('../src/runtime/scheduledReports.js');
    const {digest}=await import('../src/runtime/runStore.js');
    const old=process.env.REPORT_GRANTS;
    const job={id:'a',live_id:'b',crew_id:null,cron_expr:'0 8 * * *',prompt:'to me@example.invalid',enabled:true};
    process.env.REPORT_GRANTS=JSON.stringify({a:{kind:'weather',hash:digest(JSON.stringify(['a','b',null,job.cron_expr,job.prompt]))}});
    try{
        assert.equal(grant(job),'weather');
        assert.equal(grant({...job,id:'unknown'}),undefined);
        for(const change of [{enabled:false},{live_id:'other'},{prompt:'else@example.invalid'},{cron_expr:'* * * * *'},{crew_id:'other'}])
            assert.throws(()=>grant({...job,...change}));
        const day='2026-12-20';
        const data={current:{time:day+'T09:00',temperature_2m:11,weather_code:1},
            hourly:{time:Array.from({length:24},(_,i)=>day+'T'+String(i).padStart(2,'0')+':00'),
            precipitation_probability:Array(24).fill(0),weather_code:Array(24).fill(0)}};
        data.hourly.precipitation_probability[17]=80;
        assert.match(forecast(data,day).text,/peggioramento dopo le 16/);
        data.current.weather_code=63;
        assert.match(forecast(data,day).text,/INDOOR/);
        assert.throws(()=>forecast(data,'2026-12-21'));
    }finally{if(old===undefined)delete process.env.REPORT_GRANTS;else process.env.REPORT_GRANTS=old;}
});

test('attachments are bounded, scrub bot credentials and keep follow-up access scoped',async()=>{
    const {decodeUpload,attachContent,documentsFor,redactBot,forgetDocuments}=await import('../src/runtime/documents.js');
    assert.equal(decodeUpload({fileName:'x.md',dataUrl:'data:text/plain;base64,SGk='}).toString(),'Hi');
    assert.throws(()=>decodeUpload({fileName:'empty.txt',dataUrl:'data:,'}));
    const fake='123456789:'+ 'A'.repeat(35);
    assert.ok(!redactBot(fake).includes(fake));
    const parts=attachContent('read', [{name:'x.md',text:'a'.repeat(9900)}],1000);
    assert.equal(JSON.parse(parts[1].text).parziale,true);
    assert.equal(JSON.parse(parts[1].text).testo.length,450);
    forgetDocuments('fixture');
    assert.deepEqual(await documentsFor({},'fixture','read /etc/passwd',new AbortController().signal),[]);
});
