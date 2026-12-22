import {createConnection} from 'node:net';

let busy=false;
export async function executePython(code:unknown){
    if(typeof code!=='string'||!code.trim())throw Error('Missing source');
    const line=JSON.stringify({code})+'\n';
    if(Buffer.byteLength(line)>65536)throw Error('Source too large');
    if(busy)throw Error('Busy');
    busy=true;
    try{
        return await new Promise<string>((resolve,reject)=>{
            const socket=createConnection('/run/coding/python.sock');
            let out='';
            socket.setEncoding('utf8');
            socket.setTimeout(9000,()=>socket.destroy(Error('Timeout')));
            socket.on('error',reject);
            socket.on('connect',()=>socket.write(line));
            socket.on('data',chunk=>{out+=chunk;if(out.length>40000)socket.destroy(Error('Limit'));});
            socket.on('close',()=>out?resolve(out):reject(Error('Offline')));
        });
    }finally{busy=false;}
}
