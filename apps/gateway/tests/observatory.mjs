import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';

assert.match(process.env.HARNESS_FIXTURE,/^postgresql:\/\/postgres:[a-f0-9]+@127\.0\.0\.1:\d+\/fixture$/);
process.env.DATABASE_URL=process.env.HARNESS_FIXTURE;
process.env.GATEWAY_TOKEN=randomUUID();
const model=createServer((req,res)=>{
  let body='';
  req.on('data',chunk=>{body+=chunk;});
  req.on('end',()=>{
    const last=JSON.parse(body).messages.at(-1);
    const message=last.role==='tool'?{role:'assistant',content:'Fixture completed'}:
      {role:'assistant',content:null,tool_calls:[{type:'function',id:'call',function:{name:'chat__clearMemory',arguments:'{"confirm":true}'}}]};
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({choices:[{message}]}));
  });
});
await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
Object.assign(process.env,{OPENAI_API_KEY:'fixture',OPENAI_BASE_URL:'http://127.0.0.1:'+model.address().port+'/v1',
  SKILLS_DIR:'../../workspace/skills',BOOTSTRAP_DIR:'bootstrap',TOOL_PROFILE:'supervised'});
const {toolRegistry}=await import('../src/runtime/toolRegistry.ts');
let calls=0;
toolRegistry.register({name:'chat.clearMemory',description:'mock',sideEffecting:true,
  inputSchema:{type:'object',properties:{confirm:{type:'boolean'}},required:['confirm']},
  handler:async()=>{calls++;return {done:true};}});
const {setupWsServer}=await import('../src/ws/wsServer.ts');
const {pool}=await import('../src/storage/pg/pool.ts');
const app=createServer(async (req,res)=>{
    const file=req.url==='/'?'index.html':req.url.replace(/^\/(ui\/)?/,'');
    if (!/^(logo\.png|index\.html|assets\/[\w.-]+\.js)$/.test(file)) {res.writeHead(404);res.end();return;}
    res.setHeader('content-type',file.endsWith('js')?'application/javascript':file.endsWith('png')?'image/png':'text/html');
    res.end(await readFile('../control-ui/dist/'+file));
});
const ws=setupWsServer(app);
await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'msedge'});
try {
  for (const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:900}});
    page.setDefaultTimeout(7000);
    const origin='http://127.0.0.1:'+app.address().port;
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await page.addInitScript(token=>localStorage.setItem('9lives_token',token),process.env.GATEWAY_TOKEN);
    await page.goto(origin);
    const input=page.getByPlaceholder('Type a message...');
    await page.locator('chat-view select').selectOption('fixture');
    await input.fill('Test approval');
    await input.press('Enter');
    const button=page.getByRole('button',{name:width===1440?'Deny':'Approve',exact:true});
    await button.waitFor();
    assert.equal(calls,0);
    await button.click();
    await page.getByText('Fixture completed').waitFor();
    assert.equal(calls,width===1440?0:1);
    await page.getByRole('button',{name:'Observatory'}).click();
    await page.getByRole('searchbox').fill('budget');
    await page.locator('.runs button').first().click();
    await page.getByText('Stopped · budget').waitFor();
    await page.getByRole('button',{name:'Replay events'}).click();
    await page.getByText('3 · failed / model').waitFor();
    await page.getByRole('searchbox').fill('');
    const content=await page.locator('observatory-view').evaluate(node=>node.shadowRoot.textContent);
    assert(!content.includes('canary') && !content.includes(process.env.GATEWAY_TOKEN));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:'../../docs/harness/observatory-'+width+'.png'});
    await page.close();
  }
} finally {
  await browser.close();
  ws.close();
  app.close();
  model.close();
  await pool.end();
}
