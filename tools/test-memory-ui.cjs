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
 const row={id:'2',paired:true,source:'manual',role:'assistant',content:'Esempio '+x.liveId,createdAt:new Date()};
 const memory={summary:x.liveId==='c'?[]:[{source:'manual',messages:2,sessions:1},{source:'cron',messages:442,sessions:221}],
   rows:x.liveId==='c'||x.search==='xyz'?[]:x.source==='cron'?[{id:'9',source:'cron',messages:4,createdAt:new Date()}]:x.before?[{...row,id:'1',content:'Precedente'}]:[row],
   next:x.before||x.source||x.search||x.liveId==='c'?'':'2'};
 if(method==='memory.previewDelete')window.proposal=x;
 if(method==='memory.confirmDelete')window.confirmations.push(window.proposal);
 const count=x.mode==='all'?444:x.mode==='pair'?2:x.ids?.length;
 const payload=({'memory.previewDelete':{token:'test',count,restricted:x.mode==='all'?442:0},'memory.confirmDelete':{deleted:1}})[method]??({'live.list':lives,'chat.active':false,'dashboard.read':{lives,jobs:[]},'memory.read':memory})[method]??[];
 setTimeout(()=>this.onmessage({data:JSON.stringify({type:'res',ok:true,id,payload})}),5);
 }
 };
 });
 await p.goto('http://localhost:4173/ui/');
 const assert=require('node:assert/strict');
 await p.locator('.mobile button').click();
 await p.locator('nav button[aria-current]').nth(8).click();
 const view=p.locator('dashboard-view');
 await view.getByText('Esempio b').waitFor();
 assert.equal(await view.locator('select').inputValue(),'b');
 await view.getByText('Carica altri').click();
 await view.getByText('Precedente').waitFor();
 const actions=()=>p.evaluate(()=>window.confirmations);
 p.once('dialog',d=>d.dismiss());
 await view.getByText('Elimina messaggio',{exact:true}).first().click();
 assert.equal((await actions()).length,0);
 await view.locator('input[type=checkbox]').first().check();
 await view.locator('input[type=checkbox]').last().check();
 p.once('dialog',d=>d.accept());
 await view.getByText('Elimina selezionati (2)').click();
 await view.getByText(/Messaggi eliminati/).waitFor();
 assert.deepEqual((await actions())[0].ids,['2','1']);
 await view.getByText('Attività pianificate').click();
 await view.getByText(/Canale riservato/).waitFor();
 await view.locator('.item').filter({hasText:'4 messaggi'}).waitFor();
 assert.equal(await view.locator('input').count(),0);
 await view.locator('select').selectOption('a');
 await view.getByText('Esempio a').waitFor();
 await view.locator('input[type=search]').fill('xyz');
 await view.getByText('Nessun risultato.').waitFor();
 await p.setViewportSize({width:1366,height:850});
 await view.locator('select').selectOption('c');
 await view.getByText('Nessuna attività salvata.').waitFor();
 await view.locator('select').selectOption('b');
 await view.getByText('Esempio b').waitFor();
 for(const [label,mode] of [['Elimina messaggio','selected'],['Elimina domanda e risposta','pair'],['Svuota memoria agente','all']]){
   let question='';
   p.once('dialog',d=>{question=d.message();return d.accept()});
   await view.getByText(label,{exact:true}).click();
   await p.waitForFunction(mode=>window.confirmations.at(-1)?.mode===mode,mode);
   assert(question.includes('Schedule'));
   if(mode==='all')assert(question.includes('442')&&question.includes('444'));
   await view.getByText(/Messaggi eliminati/).waitFor();
 }
 assert.equal((await actions()).length,4);
 console.log('PASS confirmation, cancel, single, pair, multiple and all');
 console.log('PASS memory dashboard without local sessions, mobile and desktop, pagination, privacy, search, agent switching');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
