// Dedicated networkless container. Never start a browser in the gateway.
import {createServer} from 'node:http';
import {unlinkSync} from 'node:fs';
import {networkInterfaces} from 'node:os';
import {chromium} from 'playwright';

if(process.getuid?.()!==1000 || Object.keys(networkInterfaces()).some(n=>n!=='lo'))
    throw Error('Expected unprivileged offline container');
const socket='/reader/page.sock';
try {unlinkSync(socket);} catch(e:any) {if(e.code!=='ENOENT')throw e;}
let busy=false;
createServer(async(req,res)=>{
    if(req.method!=='POST'||busy) {res.writeHead(503).end();return;}
    busy=true;
    let browser;
    try {
        let html='';
        req.setEncoding('utf8');
        for await(const part of req){
            html+=part;
            if(html.length>2000000) throw Error();
        }
        browser=await chromium.launch({executablePath:'/usr/bin/chromium',timeout:12000});
        const page=await browser.newPage({javaScriptEnabled:false,serviceWorkers:'block',acceptDownloads:false});
        await page.route('**/*',route=>route.abort());
        await page.setContent('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; form-action \'none\'">'+html,
            {waitUntil:'domcontentloaded',timeout:5000});
        const title=(await page.title()).slice(0,300);
        const content=(await page.locator('body').innerText({timeout:3000})).slice(0,10000);
        res.end(JSON.stringify({title,content}));
    } catch {res.writeHead(502).end();}
    finally {await browser?.close().catch(()=>{});busy=false;}
}).listen(socket);
