import {mkdir,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';

assert.match(process.env.HARNESS_FIXTURE,/^postgresql:\/\/postgres:[a-f0-9]+@127\.0\.0\.1:\d+\/fixture$/);
process.env.DATABASE_URL=process.env.HARNESS_FIXTURE;
process.env.GATEWAY_TOKEN=randomUUID();
const model=createServer((req,res)=>{
  if(req.method==='GET'){
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({data:[{id:'gpt-4o-mini'}]}));return;
  }
  let body='';
  req.on('data',chunk=>{body+=chunk;});
  req.on('end',()=>{
    const last=JSON.parse(body).messages.at(-1);
    if(last.content==='Cancel fixture')return;
    const message=last.role==='tool'?{role:'assistant',content:'Fixture completed'}:
      {role:'assistant',content:null,tool_calls:[{type:'function',id:'call',function:{name:'chat__clearMemory',arguments:'{"confirm":true}'}}]};
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({choices:[{message}]}));
  });
});
await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
Object.assign(process.env,{OPENAI_API_KEY:'fixture',OPENAI_BASE_URL:'http://127.0.0.1:'+model.address().port+'/v1',
  SKILLS_DIR:'../../workspace/skills',BOOTSTRAP_DIR:'bootstrap',TOOL_PROFILE:'supervised'});
process.env.LIVES_DIR='dist/ui-fixture-'+randomUUID();
const originalFetch=globalThis.fetch;
globalThis.fetch=(input,init)=>{
  if(new URL(input.url??input).hostname!=='127.0.0.1')throw Error('Offline fixture');
  return originalFetch(input,init);
};
const {toolRegistry}=await import('../src/runtime/toolRegistry.ts');
let calls=0;
toolRegistry.register({name:'chat.clearMemory',description:'mock',sideEffecting:true,
  inputSchema:{type:'object',properties:{confirm:{type:'boolean'}},required:['confirm']},
  handler:async()=>{calls++;return {done:true};}});
const {setupWsServer}=await import('../src/ws/wsServer.ts');
const {pool}=await import('../src/storage/pg/pool.ts');
let uiDir='../control-ui/dist';
const app=createServer(async (req,res)=>{
    const file=req.url==='/'?'index.html':req.url.replace(/^\/(ui\/)?/,'');
    if (!/^(logo\.png|index\.html|assets\/[\w.-]+\.js)$/.test(file)) {res.writeHead(404);res.end();return;}
    res.setHeader('content-type',file.endsWith('js')?'application/javascript':file.endsWith('png')?'image/png':'text/html');
    res.end(await readFile(uiDir+'/'+file));
});
const ws=setupWsServer(app);
await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'msedge'});
try {
  const {preview}=await import('../src/runtime/dashboard.ts');
  const start=new Date(2026,1,2,9,30,1);
  assert.equal(preview({cron_expr:'0 8 * * *'},start).length,13);
  assert.equal(preview({cron_expr:'*/5 * * * * *'},start)[0],+start+4000);
  assert.equal(preview({cron_expr:'0 10 * * *',end_date:new Date(2026,1,2)},start).length,1);
  await pool.query("INSERT INTO jobs(id,live_id,name,cron_expr,prompt) VALUES('daily-ui','fixture','Daily review','0 8 * * *','private fixture')");
  await pool.query("INSERT INTO lives(id,name) VALUES ('atlas','Atlas'),('nova','Nova'),('sage','Sage'),('milo','Milo')");
  await pool.query("INSERT INTO crews(id,name,member_live_ids,orchestration_mode) VALUES ('m7crew','Studio','[\"atlas\",\"nova\"]','adaptive')");
  const shots='../../docs/harness/m7';
  await mkdir(shots,{recursive:true});
  const audit=[];
  if(process.env.M6_UI_DIR){
    const origin='http://127.0.0.1:'+app.address().port;
    const timings=[];
    for(let i=-2;i<30;i++){
      for(const version of i%2?['M7','M6']:['M6','M7']){
        uiDir=version==='M6'?process.env.M6_UI_DIR:'../control-ui/dist';
        const p=await browser.newPage({viewport:{width:1440,height:900}});
        await p.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
        await p.addInitScript(token=>localStorage.setItem('9lives_token',token),process.env.GATEWAY_TOKEN);
        await p.goto(origin);
        await p.waitForFunction(()=>document.querySelector('app-root')?.shadowRoot?.querySelector('nav'));
        const ms=await p.evaluate(()=>performance.now());
        if(i>=0)timings.push({version,ms});
        await p.close();
      }
    }
    await writeFile(shots+'/nav.json',JSON.stringify(timings,null,2));
    uiDir='../control-ui/dist';
  }
  for (const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:900}});
    page.setDefaultTimeout(7000);
    const origin='http://127.0.0.1:'+app.address().port;
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await page.addInitScript(token=>localStorage.setItem('9lives_token',token),process.env.GATEWAY_TOKEN);
    await page.goto(origin);
    const visit=async name=>{
      if(page.viewportSize().width<=980)await page.getByRole('button',{name:/Menu/}).click();
      await page.locator('nav').getByRole('button',{name}).click();
    };
    page.on('pageerror',e=>console.error(e.message));
    await page.getByText('Your Lives').waitFor();
    await page.locator('.bars span').first().waitFor();
    await page.locator('.card').first().waitFor();
    await page.screenshot({path:'../../docs/harness/home-'+width+'.png'});
    if(width===1440){
      const axe=existsSync('../../node_modules/axe.min.js');
      if(axe)await page.addScriptTag({path:'../../node_modules/axe.min.js'});
      await page.emulateMedia({reducedMotion:'reduce'});
      for(const size of [320,390,768,1024,1440]){
        await page.setViewportSize({width:size,height:size===768?540:900});
        for(const name of ['Home','Lives','Crews','Chat','Skills','Connectors','Job calendar','Settings','Observatory']){
          await visit(name);
          await page.waitForTimeout(230);
          const overflow=await page.locator('main').evaluate(el=>el.scrollWidth-el.clientWidth);
          await page.screenshot({path:shots+'/'+name.replace(' ','-')+'-'+size+'.png'});
          const issues=axe && [390,1440].includes(size)?await page.evaluate(async()=>{
            const r=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
            return r.violations.map(v=>[v.id,v.impact,v.nodes.length,v.nodes[0].target]);
          }):[];
          audit.push({size,name,overflow,issues});
        }
      }
      await visit('Crews');
      await page.locator('.card').filter({hasText:'Studio'}).getByTitle('Edit',{exact:true}).click();
      await page.getByText('Adaptive dependencies').waitFor();
      await page.getByText('Down',{exact:true}).first().click();
      await page.getByText('Final review · atlas').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('.modal').waitFor({state:'hidden'});
      await page.getByLabel('Theme').selectOption('light');
      await visit('Home');
      await page.locator('.bars span').first().waitFor();
      await page.screenshot({path:shots+'/light.png'});
      await page.getByLabel('Theme').selectOption('dark');
      await writeFile(shots+'/audit.json',JSON.stringify({axe,audit},null,2));
      assert(audit.every(row=>row.overflow===0 && !row.issues.length));
    }
    await visit('Job calendar');
    await page.getByText('Daily review').waitFor();
    await page.locator('.week button').nth(1).click();
    await page.getByText('Daily review').waitFor();
    await visit('System');
    await page.getByText('Memory used').waitFor();
    await visit('Approvals');
    await page.getByText('Approval center').waitFor();
    await visit('Chat');
    const input=page.getByPlaceholder('Type a message...');
    await page.locator('chat-view select[aria-label=Live]').selectOption('fixture');
    await input.fill('Test approval');
    await input.press('Enter');
    const button=page.getByRole('button',{name:width===1440?'Deny':'Approve',exact:true});
    await button.waitFor();
    assert.equal(calls,0);
    await button.click();
    await page.getByText('Fixture completed').waitFor();
    assert.equal(calls,width===1440?0:1);
    if(width===1440){
      await input.fill('Cancel fixture');
      await input.press('Enter');
      await page.getByText('Stop',{exact:true}).click();
      await page.waitForFunction(()=>!document.querySelector('app-root').shadowRoot.querySelector('chat-view').shadowRoot.querySelector('input[type=text]').disabled);
      await page.getByText('Run details').click();
      await page.getByText(/· cancelled ·/).first().waitFor();
    }
    await visit('Memory');
    await page.getByLabel('Choose Live').selectOption('fixture');
    await page.getByText('Test approval',{exact:true}).first().waitFor();
    await visit('Observatory');
    await page.getByRole('searchbox').fill('budget');
    await page.locator('.runs button').first().click();
    await page.getByText('Stopped · budget').waitFor();
    await page.getByRole('button',{name:'Replay events'}).click();
    await page.getByText('3 · failed / model').waitFor();
    await page.getByRole('searchbox').fill('');
    const content=await page.locator('observatory-view').evaluate(node=>node.shadowRoot.textContent);
    assert(!content.includes('canary') && !content.includes(process.env.GATEWAY_TOKEN));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:'../../docs/harness/m7-observatory-'+width+'.png'});
    if(width===390){
      await visit('Lives');
      await page.getByText('Customize avatar').first().click();
      await page.getByLabel('preset',{exact:true}).first().selectOption('5');
      await page.getByText('Avatar saved').waitFor();
      await page.reload();
      await page.getByText('Your Lives').waitFor();
      await visit('Lives');
      await page.getByText('Customize avatar').first().click();
      assert.equal(await page.getByLabel('preset',{exact:true}).first().inputValue(),'5');
      await page.getByText('+ New Agent').focus();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
      assert(await page.locator('.modal input:focus').count());
      await page.getByPlaceholder('e.g.: personal_assistant').fill('m7test');
      await page.getByPlaceholder('e.g.: My Assistant').fill('Assistant M7');
      await page.locator('.skills-selection .skill-toggle').first().click();
      await page.getByText('Create Live',{exact:true}).click();
      const card=page.locator('lives-view .card').filter({hasText:'Assistant M7'});
      await card.getByTitle('Edit',{exact:true}).click();
      await page.getByPlaceholder('Job Name').fill('Monthly summary');
      await page.getByPlaceholder(/Cron Expr/).fill('0 12 1 1 *');
      await page.getByPlaceholder(/Prompt to run/).fill('Summarize');
      await page.getByText('+ Add Job').click();
      await page.getByText('Monthly summary',{exact:true}).first().waitFor();
      assert.equal((await pool.query("SELECT * FROM jobs JOIN lives ON jobs.live_id=lives.id WHERE lives.id='m7test' AND jsonb_array_length(skills)>0")).rowCount,1);
    }
    if(width===390){
      for(const client of ws.clients)client.close();
      await page.getByText(/Disconnected/).waitFor();
    }
    await page.close();
  }
} finally {
  await browser.close();
  ws.close();
  app.close();
  model.close();
  await pool.query('UPDATE jobs SET enabled=false');
  await (await import('../src/runtime/scheduler.ts')).reloadJobs(ws);
  await pool.end();
}
