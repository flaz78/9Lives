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
 localStorage.setItem('9lives_token','test');
 localStorage.setItem('9lives:last-view','chat');
 localStorage.setItem('9lives:last-live','b');
 localStorage.setItem('9lives:chat-session:b','ui:b:old');
 let sessions=[{sessionKey:'ui:b:old',title:'Vecchia',updated:new Date()}];
 window.WebSocket=class {
 static OPEN=1;
 readyState=1;
 constructor(){window.mock=this;setTimeout(()=>this.onopen(),10)}
 close(){this.onclose({code:1006})}
 send(str){
 const {id='init',method,params:x}=JSON.parse(str);
 if(method==='chat.rename')sessions[0].title=x.title;
 if(method==='chat.clear')sessions=[];
 if(method==='chat.send'){
   window.turn={role:'user',sessionKey:x.sessionKey,content:x.message,status:'pending'};
   sessions.unshift({sessionKey:x.sessionKey,title:x.message,updated:new Date(),status:'pending'});
 }
 const current=!!window.turn&&window.turn.sessionKey===x.sessionKey;
 const payload=({'live.list':[{id:'a',name:'A'},{id:'b',name:'B'}],'chat.sessions':sessions,'chat.active':current&&window.turn.status==='pending','chat.rename':true,'chat.clear':true,'chat.history':current?[window.turn]:x.sessionKey==='ui:b:old'?[{role:'assistant',content:'```html\n<p>Ciao</p>\n```'}]:[]})[method]??[];
 setTimeout(()=>this.onmessage({data:JSON.stringify({type:'res',ok:true,id,payload})}),5);
 }
 };
 });
 await p.goto('http://localhost:4173/ui/');
 const wait=()=>p.getByText('Scarica index.html').waitFor();
 await wait();
 const assert=require('node:assert/strict');
 const toggle=p.locator('chat-view .toggle');
 const drawer=p.locator('dialog.history');
 await toggle.click();
 await drawer.waitFor();
 const box=await drawer.boundingBox();
 assert(box.x===0&&box.width<390&&box.height>=840);
 await p.keyboard.press('Escape');
 await drawer.waitFor({state:'hidden'});
 await toggle.click();
 await p.touchscreen?.tap(385,400).catch(()=>p.mouse.click(385,400));
 await drawer.waitFor({state:'hidden'});
 await p.setViewportSize({width:1366,height:850});
 const side=p.locator('aside.history');
 await side.waitFor();
 const chat=p.locator('.chat-container');
 const left=await side.boundingBox(),right=await chat.boundingBox();
 assert(left.x+left.width<=right.x&&right.width>450);
 await p.getByText('Vecchia').click();
 assert(await side.isVisible());
 await toggle.click();
 await side.waitFor({state:'detached'});
 assert((await chat.boundingBox()).width>right.width);
 await p.reload();
 await wait();
 assert(!await side.isVisible());
 await toggle.click();
 await side.waitFor();
 await p.locator('.new').click();
 const input=p.locator('chat-view input[type=text]');
 await input.fill('Domanda Creator');
 await input.press('Enter');
 await side.getByText('In corso…').waitFor();
 const leave=()=>p.locator('nav button[aria-current]').nth(9).click();
 const back=()=>p.locator('nav button[aria-current]').nth(1).click();
 await leave();
 await back();
 await p.getByText('Risposta in corso…').waitFor();
 await p.locator('.message.user').filter({hasText:'Domanda Creator'}).waitFor();
 await leave();
 await p.evaluate(()=>{window.turn.status='timeout';window.turn.partial='Frammento salvato'});
 await back();
 await p.getByText('Frammento salvato').waitFor();
 await p.getByText('Riprendi domanda').click();
 assert.equal(await input.inputValue(),'Domanda Creator');
 console.log('PASS leaving, returning to pending chat, timeout, partial answer and restoring question');
 await p.reload();
 await wait();
 await p.setViewportSize({width:390,height:844});
 await side.waitFor({state:'detached'});
 console.log('PASS desktop positioning, toggle, saved state, mobile drawer, Escape and backdrop');
 await p.evaluate(()=>window.mock.close());
 await p.getByText(/Riconnessione/).waitFor();
 await wait();
 await p.getByText(/Storico/).click();
 p.once('dialog',d=>d.accept('Rinominata'));
 await p.getByLabel('Rinomina').click();
 await p.getByText('Rinominata').waitFor();
 await p.getByText(/Nuova chat/).click();
 await p.getByText(/Storico/).click();
 await p.getByText('Rinominata').click();
 await wait();
 await p.getByText(/Storico/).click();
 p.once('dialog',d=>d.accept());
 await p.locator('.thread button').last().click();
 await p.getByText('Scarica index.html').waitFor({state:'detached'});
 console.log('PASS mobile history, reconnect, download control, rename, new, resume, delete');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
