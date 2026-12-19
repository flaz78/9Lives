import {request} from 'node:http';
import {fetchHtml} from '../util/httpUtils.js';

export const webReads = new Set(['searxng.search','browser.extractText','reddit.search']);
export const offlineReader = (name:string) =>
    name==='browser.navigate' && process.env.OFFLINE_WEB_READER==='1';

export async function renderPage(url:string, signal?:AbortSignal) {
    const {html,statusCode}=await fetchHtml(url,5,signal);
    if(statusCode!==200) return {error:'Page returned HTTP '+statusCode+'. Use indexed sources if available.'};
    return new Promise((resolve,reject)=>{
        const req=request({socketPath:'/reader/page.sock',method:'POST',path:'/',
            signal:signal?AbortSignal.any([signal,AbortSignal.timeout(24000)]):AbortSignal.timeout(24000)
        },res=>{
            let body='';
            res.setEncoding('utf8');
            res.on('error',reject);
            res.on('data',chunk=>{
                body+=chunk;
                if(body.length>80000) res.destroy(Error('Oversize response'));
            });
            res.on('end',()=>{
                try {
                    const {title,content}=JSON.parse(body);
                    if(res.statusCode!==200||typeof title!=='string'||typeof content!=='string') throw Error();
                    resolve({url,title:title.slice(0,300),content:content.slice(0,10000),source:'Offline Chromium, scripts disabled'});
                } catch {reject(Error('Renderer unavailable'));}
            });
        });
        req.on('error',reject);
        req.end(html);
    });
}
