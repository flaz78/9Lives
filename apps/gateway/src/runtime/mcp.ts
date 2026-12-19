// MCP 2025-06-18 over a private, newline framed Unix socket transport.
import { createConnection, createServer, type Socket } from 'node:net';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { query } from '../storage/pg/pool.js';
import { digest } from './runStore.js';
import { toolRegistry } from './toolRegistry.js';

const protocolVersion = '2025-06-18';
const descriptor = { name:'mcp.liveCapabilities', description:'Read the authorized Live runtime type',
    inputSchema:{type:'object',properties:{},additionalProperties:false} };
const info = {name:'9Lives',version:'1.0.0'};
type Scope = {secret:string,live:string};
type Runtime = 'native'|'codex';

function frames(socket:Socket,receive:(frame:any)=>void) {
    let buffer = '';
    socket.setEncoding('utf8');
    socket.setTimeout(5000,()=>socket.destroy());
    socket.on('error',()=>socket.destroy());
    socket.on('data',chunk=>{
        buffer += chunk;
        if (buffer.length>65536) return socket.destroy();
        let pos;
        while ((pos=buffer.indexOf('\n'))>=0) {
            const line = buffer.slice(0,pos);
            buffer = buffer.slice(pos+1);
            try { receive(JSON.parse(line)); }
            catch { socket.destroy(); break; }
        }
    });
}

export function mcpServer(scope:Scope,read:(live:string)=>Promise<Runtime>,
    audit:(op:string,accepted:boolean)=>Promise<void>) {
    if (scope.secret.length<32 || !scope.live) throw Error('Missing MCP scope');
    let since=Date.now(), count=0;
    const server = createServer(socket=>{
        let state = 0;
        frames(socket,frame=>{
            if (frame.jsonrpc!=='2.0') throw Error();
            if (state===1 && frame.method==='notifications/initialized' && frame.id===undefined) {
                state=2;
                return;
            }
            if (!Number.isSafeInteger(frame.id)) throw Error();
            const send = (payload:object)=>socket.write(JSON.stringify({jsonrpc:'2.0',id:frame.id,...payload})+'\n');
            const args = frame.params;
            if (state===0 && frame.method==='initialize') {
                const token = args?._meta?.['9lives/token'];
                if (typeof token!=='string' || !timingSafeEqual(Buffer.from(digest(token)),Buffer.from(digest(scope.secret))) ||
                    args.protocolVersion!==protocolVersion) throw Error();
                state=1;
                send({result:{protocolVersion,capabilities:{tools:{}},serverInfo:info}});
                return;
            }
            if (state!==2) throw Error();
            if (Date.now()-since>=60000) { since=Date.now(); count=0; }
            if (++count>60) throw Error();
            if (frame.method==='tools/list') return send({result:{tools:[descriptor]}});
            const op = randomUUID();
            const accepted = frame.method==='tools/call' && args?.name===descriptor.name &&
                args.arguments && Object.getPrototypeOf(args.arguments)===Object.prototype &&
                Object.keys(args.arguments).length===0;
            void audit(op,!!accepted).then(async()=>{
                if (!accepted) return send({error:{code:-32602,message:'Denied'}});
                const engine = await read(scope.live);
                if (!['native','codex'].includes(engine)) throw Error();
                send({result:{content:[{type:'text',text:engine}],_meta:{operationId:op}}});
            }).catch(()=>socket.destroy());
        });
    });
    server.maxConnections=8;
    return server;
}

// Never execute a server-provided command or trust its descriptions as instructions.
export function registerMcpClient(endpoint:string,secret:string,live:string) {
    if (!endpoint || !live || secret.length<32) throw Error('Invalid MCP configuration');
    toolRegistry.register({...descriptor,sideEffecting:false,handler:async ctx=>{
        if (ctx.liveId!==live) throw Error('MCP scope denied');
        const socket = createConnection({path:endpoint,signal:ctx.signal});
        return new Promise<{runtime:Runtime}>((resolve,reject)=>{
            let stage=1;
            const deadline = setTimeout(()=>socket.destroy(),5000);
            socket.once('close',()=>{clearTimeout(deadline);reject(Error('MCP disconnected'));});
            const send = (method:string,params:object,id?:number)=>
                socket.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
            frames(socket,frame=>{
                if (frame.jsonrpc!=='2.0' || frame.id!==stage || frame.error) throw Error();
                const data = frame.result;
                if (stage===1 && data.protocolVersion===protocolVersion && data.capabilities?.tools) {
                    send('notifications/initialized',{});
                    send('tools/list',{},++stage);
                } else if (stage===2 && data.tools.some((x:any)=>x.name===descriptor.name &&
                    x.inputSchema?.type==='object' && !Object.keys(x.inputSchema.properties ?? {}).length &&
                    !x.inputSchema.required?.length && x.inputSchema.additionalProperties===false)) {
                    send('tools/call',{name:descriptor.name,arguments:{}},++stage);
                } else if (stage===3 && !data.isError && data.content?.[0]?.type==='text' &&
                    ['native','codex'].includes(data.content[0].text)) {
                    resolve({runtime:data.content[0].text});
                    socket.destroy();
                } else throw Error();
            });
            send('initialize',{protocolVersion,clientInfo:info,capabilities:{},_meta:{'9lives/token':secret}},1);
        });
    }});
}

export function startMcp() {
    const {MCP_SERVER_SOCKET,MCP_CLIENT_SOCKET,MCP_SECRET='',MCP_LIVE=''} = process.env;
    if (MCP_SERVER_SOCKET) {
        const server=mcpServer({secret:MCP_SECRET,live:MCP_LIVE},async id=>
            (await query('SELECT runtime_engine FROM lives WHERE id=$1',[id])).rows[0].runtime_engine,
            async (op,accepted)=>{await query('INSERT INTO interop_audit(operation_id,principal_hash,accepted) VALUES($1,$2,$3)',
                [op,digest(MCP_LIVE),accepted]);});
        server.on('error',()=>console.error('MCP server unavailable'));
        server.listen(MCP_SERVER_SOCKET);
    }
    if (MCP_CLIENT_SOCKET) registerMcpClient(MCP_CLIENT_SOCKET,MCP_SECRET,MCP_LIVE);
}
