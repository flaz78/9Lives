// Dedicated container. No agent tools, project tree, Docker socket or DB access.
import {createServer} from 'node:http';
import {unlinkSync,constants} from 'node:fs';
import {open,readdir} from 'node:fs/promises';
import nodemailer from 'nodemailer';

const socket='/delivery/mail.sock';
const filePattern=/^workout_\d{4}-\d\d-\d\d\.md$/;
try {unlinkSync(socket);} catch(e:any){if(e.code!=='ENOENT')throw e;}
process.umask(0o077);
createServer(async(req,res)=>{
    try{
        if(req.method!=='POST'||req.url!=='/') throw Error();
        let data='';
        req.setEncoding('utf8');
        for await(const part of req){
            data+=part;
            if(data.length>80000)throw Error();
        }
        const {op,email,password,subject,text,html,filename,report}=JSON.parse(data);
        if(op==='previous' && filePattern.test(filename)){
            const last=(await readdir('/reports')).filter(n=>filePattern.test(n)&&n<filename).sort().pop();
            if(!last){res.end('{}');return;}
            const f=await open('/reports/'+last,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
            try{
                const stat=await f.stat();
                if(!stat.isFile()||stat.size>40000||stat.nlink!==1)throw Error();
                res.end(JSON.stringify({last,body:await f.readFile('utf8')}));
            }finally{await f.close();}
            return;
        }
        if(op!=='send'||typeof email!=='string'||!/^[-a-zA-Z0-9._+]+@[-a-zA-Z0-9.]+$/.test(email)||
           !password||!text||!subject||/[\r\n]/.test(subject)||subject.length>250)throw Error();
        const attachments=[];
        if(filename){
            if(!filePattern.test(filename)||typeof report!=='string'||!report||Buffer.byteLength(report)>40000)throw Error();
            const file=await open('/reports/'+filename,'wx',0o600);
            try{await file.writeFile(report);}finally{await file.close();}
            attachments.push({filename,content:Buffer.from(report),contentType:'text/markdown'});
        }
        const transport=nodemailer.createTransport({host:'smtp.gmail.com',port:465,secure:true,
            connectionTimeout:12000,greetingTimeout:12000,socketTimeout:30000,
            auth:{user:email,pass:password},disableFileAccess:true,disableUrlAccess:true});
        const info=await transport.sendMail({from:email,to:email,subject,text,html,attachments});
        if(info.accepted.length!==1||info.rejected.length||!info.messageId||!info.response.startsWith('250'))throw Error();
        res.end(JSON.stringify({messageId:info.messageId}));
    }catch{res.writeHead(502).end();}
}).listen(socket);
