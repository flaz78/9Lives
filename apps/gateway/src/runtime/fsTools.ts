// Copyright (c) 2026 Flavio Cerato
import { createConnection } from 'node:net';
import path from 'path';
import { toolRegistry } from './toolRegistry.js';
import { logger } from '../util/logger.js';

logger.info('fsTools module loaded');

const STORAGE_BASE = process.env.FILESYSTEM_STORAGE_DIR ?? path.join(process.cwd(), 'workspace/storage');

function storage(tool:string,args:unknown,signal?:AbortSignal):Promise<any> {
    if (process.env.STORAGE_WORKER !== '1') throw Error('Storage worker unavailable');
    return new Promise((resolve,reject)=>{
        const socket = createConnection({path:'/ipc/storage.sock',signal});
        socket.setTimeout(8000,()=>socket.destroy(Error('Worker timeout')));
        socket.once('error',reject);
        socket.once('connect',()=>socket.write(JSON.stringify({tool,args})+'\n'));
        let reply = '';
        socket.setEncoding('utf8').on('data',chunk=>{
            reply += chunk;
            if (reply.length > 2000000) socket.destroy(Error('Worker response too large'));
        });
        socket.once('end',()=>{
            try {
                const result = JSON.parse(reply);
                if (result.path) result.path = path.join(STORAGE_BASE,result.path);
                resolve(result);
            } catch { reject(Error('Invalid storage response')); }
        });
    });
}

toolRegistry.register({
    name: 'filesystem.saveFile',
    description: 'Saves content to a file in a specific subfolder',
    inputSchema: {
        type: 'object',
        properties: {
            subDir: { type: 'string', description: "Subfolder (e.g.: 'output' or 'logs')" },
            fileName: { type: 'string', description: "File name (e.g.: 'report.txt')" },
            content: { type: 'string', description: "Text content to save" }
        },
        required: ['subDir', 'fileName', 'content']
    },
    sideEffecting: true,
    handler: (ctx,input) => storage('filesystem.saveFile',input,ctx.signal)
});

toolRegistry.register({
    name: 'filesystem.list',
    description: 'Lists files and folders in a specific subfolder of the storage',
    inputSchema: {
        type: 'object',
        properties: {
            subDir: { type: 'string', description: "Subfolder to list (e.g.: 'output', 'logs' or '.' for root)", default: "." }
        }
    },
    sideEffecting: false,
    handler: (ctx,input) => storage('filesystem.list',input,ctx.signal)
});

toolRegistry.register({
    name: 'filesystem.renameFile',
    description: 'Renames or moves an existing file within the storage',
    inputSchema: {
        type: 'object',
        properties: {
            subDir: { type: 'string', description: "Subfolder where the file is located (e.g.: 'output')" },
            oldName: { type: 'string', description: "Current file name" },
            newName: { type: 'string', description: "New file name" }
        },
        required: ['subDir', 'oldName', 'newName']
    },
    sideEffecting: true,
    handler: (ctx,input) => storage('filesystem.renameFile',input,ctx.signal)
});

toolRegistry.register({
    name: 'filesystem.deleteFile',
    description: 'Deletes an existing file from storage',
    inputSchema: {
        type: 'object',
        properties: {
            subDir: { type: 'string', description: "Subfolder where the file is located" },
            fileName: { type: 'string', description: "Name of the file to delete" }
        },
        required: ['subDir', 'fileName']
    },
    sideEffecting: true,
    handler: (ctx,input) => storage('filesystem.deleteFile',input,ctx.signal)
});
