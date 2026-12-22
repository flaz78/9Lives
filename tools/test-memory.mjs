// Run with node --experimental-strip-types tools/test-memory.mjs after installing PGlite in .memory-test.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readMemory,planDeletion,applyDeletion} from '../apps/gateway/src/runtime/memoryExplorer.ts';
const {PGlite}=createRequire(new URL('../.memory-test/package.json',import.meta.url))('@electric-sql/pglite');
const db=new PGlite();
try {
 await db.exec(`CREATE TABLE chat_history(id bigserial PRIMARY KEY,live_id text,session_key text,role text default 'user',
 content text,created_at timestamptz default now(),partial_answer text,turn_state text,chat_title text,parent_crew text,parent_session text);
 INSERT INTO chat_history(live_id,session_key,content)
 SELECT 'A','ui:A:'||(i%2),'test '||i FROM generate_series(1,63) AS i;
 INSERT INTO chat_history(live_id,session_key,content) VALUES
 ('B','ui:B:1','Other agent'),('A','ws-trigger:A:123','Manual'),
 ('A','cron:job','Secret'),('A','telegram:123','Secret'),('A','whatsapp:123','Secret'),
 ('A','ui:A:run-test','Secret'),('A','ui:B:4','Secret'),('A','ws:A:device','legacy');
 UPDATE chat_history SET turn_state='pending',partial_answer='Progress' WHERE content='legacy';
 UPDATE chat_history SET chat_title='Chosen' WHERE id=1;`);
 await db.exec(`CREATE TABLE harness_runs(session_hash text,state text);
 INSERT INTO chat_history(live_id,session_key,role,content,chat_title) VALUES
 ('Pairs','ui:Pairs:1','user','Q1','My title'),('Pairs','ui:Pairs:1','assistant','A1',null),
 ('Pairs','ui:Pairs:1','user','Q2',null),('Pairs','ui:Pairs:1','assistant','A2',null),
 ('Pairs','ui:Pairs:1','user','Q3',null),('Pairs','ui:Pairs:1','assistant','A3',null);`);
 await db.exec(readFileSync('apps/gateway/src/storage/pg/migrations/101_chat_pairs.sql','utf8'));
 const load=(args={},active=false)=>readMemory(db.query.bind(db),{liveId:'A',...args},()=>active);
 const first=await load();
 assert.equal(first.rows.length,30);
 assert.equal(first.rows[0].status,'interrupted');
 assert.equal((await load({search:'pRoGrEsS'},true)).rows[0].status,'pending');
 const second=await load({before:first.next}),third=await load({before:second.next});
 const all=[...first.rows,...second.rows,...third.rows];
 assert.equal(all.length,65);assert.equal(new Set(all.map(r=>r.id)).size,65);
 assert.equal(third.next,'');
 assert.equal((await load({source:'manual'})).rows[0].content,'Manual');
 assert.equal((await load({search:'chosen'})).rows.length,30);
 assert.equal((await load({search:'%'})).rows.length,0);
 assert.equal((await load({liveId:'B'})).rows.length,1);
 assert.equal((await load({liveId:'C'})).summary.length,0);
 for(const source of ['cron','telegram','whatsapp','private']){
   const {rows}=await load({source});
   assert(rows.length>0);
   assert(rows.every(r=>!('content' in r)&&!('session_key' in r)&&!('partial' in r)));
 }
 assert(!JSON.stringify(all).match(/Secret|Other agent|session_key/));
 await assert.rejects(load({source:'bogus'}));
 console.log('PASS multiple sessions, legacy, isolation, private channels, literal search, status, pagination');
 const read=db.query.bind(db);
 const idle=()=>false;
 const plan=(mode,ids,liveId='Pairs')=>planDeletion(read,{liveId,mode,ids},idle);
 const remove=proposal=>db.transaction(tx=>applyDeletion(tx.query.bind(tx),proposal,idle));
 const code=readFileSync('apps/gateway/src/runtime/orchestrator.ts','utf8');
 const question=code.match(/WITH question AS \([^`]+/)[0];
 const answer=code.match(/WITH answered AS \([^`]+/)[0];
 await read(question,['New','ws-trigger:New:1','hello','world',null,null]);
 const pending=await read("INSERT INTO chat_history(live_id,session_key,role,content,turn_state) VALUES ('New','ui:New:1','user','prompt','pending') RETURNING id");
 await read(answer,[pending.rows[0].id,'New','ui:New:1','response']);
 const linked=await load({liveId:'New'});
 assert.equal(linked.rows.length,4);
 assert(linked.rows.every(r=>r.paired));
 await remove(await plan('pair',[String(linked.rows[0].id)],'New'));
 assert.deepEqual((await load({liveId:'New'})).rows.map(r=>r.content),['world','hello']);
 console.log('PASS new manual and web chat pair persistence');
 const pairs=async()=>Object.fromEntries((await load({liveId:'Pairs'})).rows.map(r=>[r.content,r]));
 const before=await pairs();
 assert(before.Q1.paired&&before.A1.paired);
 const id=key=>String(before[key].id);
 await assert.rejects(plan('selected',[id('Q1')],'A'));
 await assert.rejects(plan('selected',[]));
 await assert.rejects(plan('all',[id('Q1')]));
 await assert.rejects(plan('selected',[String((await load({source:'cron'})).rows[0].id)],'A'));
 const single=await plan('selected',[id('Q1')]);
 await assert.rejects(applyDeletion(read,single,()=>true));
 await db.exec("INSERT INTO harness_runs VALUES (encode(sha256(convert_to('ui:Pairs:1','UTF8')),'hex'),'running')");
 await assert.rejects(remove(single));
 await db.exec("DELETE FROM harness_runs");
 await remove(single);
 assert.equal((await pairs()).A1.title,'My title');
 assert.equal((await pairs()).A1.paired,false);
 await assert.rejects(plan('pair',[id('A1')]));
 const pair=await plan('pair',[id('A2')]);
 assert.equal(pair.versions.length,2);
 await remove(pair);
 assert.deepEqual(Object.keys(await pairs()).sort(),['A1','A3','Q3']);
 const multi=await plan('selected',[id('Q3'),id('A1')]);
 await remove(multi);
 assert.deepEqual(Object.keys(await pairs()),['A3']);
 const stale=await plan('all',[],'A');
 assert.equal(stale.restricted,5);
 await db.exec("INSERT INTO chat_history(live_id,session_key,content) VALUES ('A','ui:A:1','New')");
 await assert.rejects(remove(stale));
 assert.equal((await load()).rows[0].content,'New');
 await remove(await plan('all',[],'A'));
 assert.equal((await load()).summary.length,0);
 assert.equal((await load({liveId:'B'})).rows.length,1);
 console.log('PASS single, stable pairs, multiple, clear all, stale confirmation, active runs, title and agent isolation');
} finally {await db.close()}
