// From apps/gateway run node --import tsx ../../tools/test-current-turn.mjs.
// Uses the same local PGlite installation as test-memory.mjs. No remote model or bot.
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
const {PGlite}=createRequire(new URL('../.memory-test/package.json',import.meta.url))('@electric-sql/pglite');
const db=new PGlite();
const requests=[];
const server=createServer(async(req,res)=>{
    let body='';
    for await(const data of req)body+=data;
    const input=JSON.parse(body);
    requests.push(input);
    const tool=input.messages.at(-1).content==='Fai una prova';
    const message=tool?{role:'assistant',content:'Old topic preamble',tool_calls:[
        {id:'call1',type:'function',function:{name:'unavailable__fixture',arguments:'{}'}}
    ]}:{role:'assistant',content:'Final only'};
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({choices:[{message}]}));
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
Object.assign(process.env,{OPENAI_BASE_URL:'http://127.0.0.1:'+server.address().port+'/v1',
  OPENAI_API_KEY:'fixture',SKILLS_DIR:'../../workspace/skills',BOOTSTRAP_DIR:'../../workspace/bootstrap',
  DATABASE_URL:'postgresql://127.0.0.1:1/unused',STREAM_PROVIDERS:''});
try{
    const dir='src/storage/pg/migrations/';
    for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())
        await db.exec(readFileSync(dir+f,'utf8').replace(/^\uFEFF/,''));
    await db.exec("insert into lives(id,name) values('fixture','fixture')");
    const {pool}=await import('../apps/gateway/src/storage/pg/pool.ts');
    pool.query=async(sql,params)=>{
        const result=await db.query(sql,params);
        return {...result,rowCount:result.rows.length||result.affectedRows};
    };
    const {runLive}=await import('../apps/gateway/src/runtime/orchestrator.ts');
    for(const sessionKey of ['ui:fixture:1','telegram:live:fixture:bot:1']){
        const deltas=[];
        const send=userMessage=>runLive({liveId:'fixture',sessionKey,userMessage,onDelta:t=>deltas.push(t)});
        await send('Come si prepara il risotto?');
        await send('Qual è la capitale del Canada?');
        const messages=requests.at(-1).messages;
        assert.match(messages[0].content,/only the requests in the current user message/);
        assert.equal(messages.at(-1).content,'Qual è la capitale del Canada?');
        assert.equal(messages.filter(m=>m.role==='user'&&!m.content.startsWith('[Past question')).length,1);
        assert.match(messages[1].content,/reference only.*risotto/);
        await send('E quanti abitanti ha?');
        assert.match(requests.at(-1).messages.at(-3).content,/capitale del Canada/);
        deltas.length=0;
        assert.equal(await send('Fai una prova'),'Final only');
        assert.deepEqual(deltas,['Final only']);
        const saved=await db.query('SELECT content FROM chat_history WHERE session_key=$1 ORDER BY id DESC LIMIT 1',[sessionKey]);
        assert.equal(saved.rows[0].content,'Final only');
        console.log('PASS',sessionKey,'topic switch, follow-up, tool preamble, persistence');
    }
    const {runCrew}=await import('../apps/gateway/src/runtime/crewOrchestrator.ts');
    await db.exec(`INSERT INTO crews(id,name,member_live_ids) VALUES('team','team','["fixture"]')`);
    for(const sessionKey of ['ui:crew:team:1','telegram:crew:team:bot:1']){
        const send=userMessage=>runCrew({crewId:'team',sessionKey,userMessage});
        await send('Come si prepara il risotto?');
        await send('Qual è la capitale del Canada?');
        const messages=requests.at(-1).messages;
        assert.match(messages[1].content,/reference only.*risotto/);
        assert.equal(messages.at(-1).content,'Qual è la capitale del Canada?');
        console.log('PASS',sessionKey,'crew history separated from current request');
    }
}finally{server.close();await db.close()}
