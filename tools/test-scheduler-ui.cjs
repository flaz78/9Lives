const {chromium}=require('../apps/gateway/node_modules/playwright');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try {
 const p=await browser.newPage({hasTouch:true,viewport:{width:390,height:844}});
 p.setDefaultTimeout(6000);
 p.on('pageerror',console.error);
 await p.route('http://localhost:4173/ui/**',r=>{
 const file=new URL(r.request().url()).pathname.slice(4)||'index.html';
 return r.fulfill({path:'.chat-test-build/'+file});
 });
 await p.addInitScript(()=>{
 localStorage.setItem('9lives-language','it');
 localStorage.setItem('9lives_token','test');
 localStorage.setItem('9lives:last-view','chat');
 localStorage.setItem('9lives:last-live','b');

 window.confirmations=[];
 window.WebSocket=class {
 static OPEN=1;
 readyState=1;
 constructor(){window.mock=this;setTimeout(()=>this.onopen(),10)}
 close(){this.onclose({code:1006})}
 send(str){
 const {id='init',method,params:x}=JSON.parse(str);
 const lives=[{id:'a',name:'Creator'},{id:'b',name:'Schedule'},{id:'c',name:'Empty'}];
 if(method==='scheduler.setZone')window.zone=x.zone;
 const settings={selected:window.zone||'auto',zone:window.zone==='UTC'?'UTC':'Europe/Rome',automatic:'Europe/Rome',zones:['UTC','Europe/Rome','America/New_York']};
 const now='2026-12-22T13:00:00Z';
 const jobs=[{id:'one',name:'Morning',state:'failed',failure_reason:'research',occurrence:now,enabled:true,days:[Date.parse('2026-12-23T06:30:00Z')]}];
 const payload=({'live.list':lives,'chat.active':false,'scheduler.zone':settings,'scheduler.setZone':settings,
  'creds.get':{value:{enabled:true,content:'test'}},'dashboard.read':{lives,jobs,now,zone:settings.zone}})[method]??[];
 setTimeout(()=>this.onmessage({data:JSON.stringify({type:'res',ok:true,id,payload})}),5);
 }
 };
 });
 await p.goto('http://localhost:4173/ui/');
 const assert=require('node:assert/strict');
 await p.locator('.mobile button').click();
 await p.locator('nav button[aria-current]').last().click();
 const zone=p.locator('#schedule-zone');
 await zone.waitFor();
 await zone.selectOption('UTC');
 const save=p.locator('settings-view .card').filter({has:zone}).locator('button');
 await save.click();
 await p.getByText('Pianificazione aggiornata').waitFor();
 assert.equal(await zone.inputValue(),'UTC');
 await p.setViewportSize({width:1366,height:850});
 await zone.selectOption('auto');
 await save.click();
 await p.getByText('Pianificazione aggiornata').waitFor();
 assert.equal(await p.evaluate(()=>window.zone),'auto');
 await p.locator('nav button[aria-current]').nth(7).click();
 const item=p.locator('dashboard-view .item');
 await item.filter({hasText:'Ricerca incompleta'}).waitFor();
 assert((await item.textContent()).includes('07:30'));
 console.log('PASS mobile timezone selection, automatic, calendar and failure status');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
