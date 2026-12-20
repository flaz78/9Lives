import {request} from 'node:http';
import {open} from 'node:fs/promises';
import {constants} from 'node:fs';
import {encrypt,decrypt} from '../util/crypto.js';
import {query} from '../storage/pg/pool.js';

const formats=new Set('doc docx ppt pptx xls xlsx pdf md markdown txt log xml csv tsv json png jpg jpeg webp gif bmp tif tiff'.split(' '));
const MAX=10*1024*1024;
type Doc={name:string,text:string,preview?:string,truncated?:boolean};
export const redactBot=(s:string)=>s.replace(/\b\d{7,}:[\w-]{30,}/g,'[token Telegram rimosso]');
export const readerEnabled=()=>process.env.DOCUMENT_READER==='1';

export function decodeUpload(file:any){
    if(typeof file?.fileName!=='string'||!file.fileName||typeof file.dataUrl!=='string'||file.dataUrl.length>MAX*1.35)
        throw Error('Allegato non valido o oltre 10 MiB');
    const encoded=file.dataUrl.match(/^data:[^,]*;base64,([A-Za-z0-9+/]+=*)$/)?.[1];
    if(!encoded)throw Error('Formato allegato non valido');
    const bytes=Buffer.from(encoded,'base64');
    if(!bytes.length||bytes.length>MAX)throw Error('Allegato vuoto o oltre 10 MiB');
    return bytes;
}

export async function extract(name:string,bytes:Buffer,signal?:AbortSignal):Promise<Doc>{
    const ext=name.split('.').pop()?.toLowerCase()||'';
    if(!readerEnabled()||!formats.has(ext)||!bytes.length||bytes.length>MAX)throw Error('Unsupported or oversized attachment');
    return new Promise((resolve,reject)=>{
        const timeout=AbortSignal.timeout(70000);
        const req=request({socketPath:'/documents/read.sock',method:'POST',path:'/'+ext,
            headers:{'content-length':bytes.length},signal:signal?AbortSignal.any([signal,timeout]):timeout},res=>{
            let body='';
            res.setEncoding('utf8');
            res.on('error',reject);
            res.on('data',chunk=>{body+=chunk;if(body.length>3500000)res.destroy(Error('Oversize document'));});
            res.on('end',()=>{
                try{
                    const doc=JSON.parse(body);
                    if(res.statusCode!==200||typeof doc.text!=='string'||(!doc.text.trim()&&!doc.preview)||
                        (doc.preview&&!/^\/9j\/[A-Za-z0-9+/]+=*$/.test(doc.preview)))throw Error();
                    resolve({name:redactBot(name).slice(0,200),text:redactBot(doc.text),preview:doc.preview,truncated:!!doc.truncated});
                }catch{reject(Error('Unreadable document'));}
            });
        });
        req.on('error',reject);
        req.end(bytes);
    });
}

export async function readUpload(file:{fileName:string,path:string},signal?:AbortSignal){
    const fd=await open(file.path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    try{
        const st=await fd.stat();
        if(!st.isFile()||st.nlink!==1||st.size>MAX)throw Error('Invalid attachment');
        return await extract(file.fileName,await fd.readFile(),signal);
    }finally{await fd.close();}
}

export function pack(docs:Doc[]){
    return docs.length?encrypt(JSON.stringify(docs)):null;
}
export async function jobUpload(files:any){
    if(files===undefined)return null;
    if(!Array.isArray(files)||files.length>5)throw Error('Max 5 allegati');
    const docs:Doc[]=[];
    for(const file of files)docs.push(await extract(file.fileName,decodeUpload(file)));
    return pack(docs);
}
export async function jobContext(id:string){
    const row=(await query('SELECT ciphertext FROM job_documents WHERE job_id=$1',[id])).rows[0];
    if(!row)return;
    const documents:Doc[]=JSON.parse(decrypt(row.ciphertext));
    return {documents};
}

// Only a server-issued attachment can become input to a scheduled job.
const recent=new Map<string,{until:number,docs:Doc[]}>();
export function forgetDocuments(session:string){for(const key of recent.keys())if(key.startsWith(session+'\0'))recent.delete(key);}
export async function documentsFor(ctx:any,session:string,prompt:string,signal:AbortSignal,owner?:string):Promise<Doc[]>{
    if(ctx?.documents)return ctx.documents;
    if(!readerEnabled())return [];
    const files=ctx?.attachments||[];
    const key=session+'\0'+owner;
    for(const [k,v] of recent)if(v.until<=Date.now())recent.delete(k);
    if(!files.length){
        const prev=owner&&recent.get(key);
        if(prev&&prev.until>Date.now()&&(/(?:allegat[oi]|document[oi]|quel file|nel file|nella foto|immagine|foglio excel|presentazione|nel pdf)/i.test(prompt)||
           prev.docs.some(d=>prompt.includes(d.name))))return prev.docs;
        // A pre-upgrade upload may have an explicit, verified link to its original message.
        if(!prev && owner && session.startsWith('telegram:live:') && /(?:allegat[oi]|document[oi]|file|relazione|docx)/i.test(prompt)){
            const link=(await query(`SELECT d.ciphertext FROM job_documents d JOIN chat_history h ON h.id=d.source_message
                WHERE h.role='user' AND h.session_key=$1 AND h.created_at>now()-interval '24 hours'
                AND NOT EXISTS(SELECT FROM chat_history m WHERE m.session_key=h.session_key AND m.id>h.id AND m.role='user' AND (m.content LIKE '%telegram_uploads/%' OR m.content LIKE '%inviato allegati Telegram%'))
                ORDER BY h.id DESC LIMIT 1`,[session])).rows[0];
            if(link)return JSON.parse(decrypt(link.ciphertext));
        }
        return [];
    }
    recent.delete(key);
    if(files.length>5)throw Error('Max 5 attachments');
    const docs:Doc[]=[];
    for(const f of files)docs.push(await readUpload(f,signal));
    if(owner&&!session.startsWith('cron:')&&!session.includes(':run-')){
        if(recent.size>=12)recent.delete(recent.keys().next().value!);
        recent.set(key,{until:Date.now()+1800000,docs});
    }
    return docs;
}
export function attachContent(prompt:string,docs:Doc[],budget:number){
    const cap=Math.min(56000,Math.floor(budget*0.45));
    let remaining=cap,images=0;
    const parts:any[]=[{type:'text',text:redactBot(prompt)||'Analizza gli allegati.'}];
    for(const [i,d] of docs.entries()){
        const allowance=Math.floor(remaining/(docs.length-i));
        const text=Buffer.from(d.text).subarray(0,allowance).toString();
        remaining-=Buffer.byteLength(text);
        const truncated=d.truncated||text!==d.text;
        parts.push({type:'text',text:JSON.stringify({allegato:d.name,testo:text,parziale:truncated})});
        if(d.preview&&images++<3)parts.push({type:'image_url',image_url:{url:'data:image/jpeg;base64,'+d.preview}});
    }
    return parts;
}
