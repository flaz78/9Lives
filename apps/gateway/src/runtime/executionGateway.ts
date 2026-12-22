import {offlineReader,renderPage,webReads} from './webReader.js';
import { query } from '../storage/pg/pool.js';
import { randomUUID } from 'node:crypto';
import type { ToolContext, ToolDefinition } from './toolRegistry.js';
import type { Control } from './nativeRuntime.js';
import { consume, request, type Approver } from './approvals.js';
import { digest } from './runStore.js';
import { GuardrailEnforcer } from './guardrailEnforcer.js';
import type { GuardrailDefinition } from './guardrailLoader.js';

const local = new Set(['mcp.liveCapabilities','chat.clearMemory','job.list','job.create','job.update','job.delete','whatsapp.getStatus']);
const remote = new Map([
    ['searxng.search',['searxng']],
    ['browser.extractText',[]],['search.duckduckgo',['duckduckgo.com']],['reddit.search',['www.reddit.com']],
    ...['search','getTrack','getAlbum','getArtist'].map(x =>
        ['spotify.'+x,['api.spotify.com','accounts.spotify.com']] as [string,string[]])
]);

// Only flat, closed schemas used by the audited handlers. Unsupported schemas fail closed.
export function valid(schema:any, args:any) {
    if (schema?.type !== 'object' || !schema.properties || !args ||
        Object.getPrototypeOf(args) !== Object.prototype) return false;
    if (Object.keys(schema).some(k=>!['type','properties','required','description','additionalProperties'].includes(k))) return false;
    if (schema.required?.some((key:string)=> !Object.hasOwn(args,key))) return false;
    return Object.entries(args).every(([key,v])=>{
        if (!Object.hasOwn(schema.properties,key)) return false;
        const field = schema.properties[key];
        if (field.type === 'integer') {
            return Object.keys(field).every(k=>['type','description','default','minimum','maximum'].includes(k))
                && typeof v === 'number' && Number.isSafeInteger(v)
                && Number.isSafeInteger(field.minimum) && Number.isSafeInteger(field.maximum)
                && v >= field.minimum && v <= field.maximum;
        }
        if (Object.keys(field).some(k=>!['type','description','default','enum'].includes(k))) return false;
        return ['string','boolean','number'].includes(field.type) && typeof v === field.type &&
            (typeof v !== 'number' || Number.isFinite(v)) && (!field.enum || field.enum.includes(v));
    });
}

type Snapshot = {guard:GuardrailDefinition, assigned:boolean, profile:string, grants:string[]};
export function evaluate(tool:ToolDefinition,args:any,ctx:ToolContext,policy:Snapshot,autoResearch=false) {
    const {name} = tool;
    if (!policy.assigned || !valid(tool.inputSchema,args)) return 'deny';
    if (name === 'searxng.search' && (typeof args.query !== 'string' || !args.query.trim() || args.query.length > 1024)) return 'deny';
    if(name==='reddit.search' && (typeof args.query!=='string' || !args.query.trim() || args.query.length>900 ||
        (args.limit!==undefined && (!Number.isSafeInteger(args.limit)||args.limit<1||args.limit>25)))) return 'deny';
    const reader=offlineReader(name);
    const storage = ['filesystem.list','filesystem.saveFile','filesystem.deleteFile','filesystem.renameFile'].includes(name);
    if (!reader && !local.has(name) && !remote.has(name) && !(storage && process.env.STORAGE_WORKER === '1')) return 'isolation';
    if (reader || name === 'browser.extractText') {
        try {
            const url = new URL(args.url);
            if (url.protocol !== 'https:' || url.username || url.password || url.port) return 'deny';
        } catch { return 'deny'; }
    }
    if (name.startsWith('job.') && (args.crewId || args.liveId && args.liveId !== ctx.liveId)) return 'deny';
    const guard = new GuardrailEnforcer(policy.guard);
    if (storage) {
        const folder = args.subDir ?? '.';
        const component = (v:string) => !!v && !/[\\/:\x00-\x1f]/.test(v) && v !== '.' && v !== '..';
        if (folder !== '.' && !folder.split('/').every(component)) return 'deny';
        for (const leaf of [args.fileName,args.oldName,args.newName]) {
            if (leaf === undefined) continue;
            const relative = folder === '.' ? leaf : folder+'/'+leaf;
            if (!component(leaf) || !guard.checkFilesystemAccess(relative).allowed) return 'deny';
        }
    }
    const check = guard.checkToolCall(name,args);
    if (!check.allowed) return 'deny';
    for (const host of remote.get(name) ?? []) {
        const url=name==='searxng.search'?'http://searxng:8080/search':'https://'+host+'/';
        if (!new GuardrailEnforcer(policy.guard).checkToolCall(name,{url}).allowed) return 'deny';
    }
    const sensitive = reader || tool.sideEffecting || remote.has(name);
    if (!['read-only','supervised','autonomous'].includes(policy.profile)) return 'deny';
    if (policy.profile === 'read-only' && sensitive) return 'deny';
    if (autoResearch && policy.profile==='supervised' && !check.requiresConfirmation &&
        (reader || (!tool.sideEffecting && webReads.has(name)))) return 'allow';
    if (check.requiresConfirmation || sensitive &&
        !(policy.profile === 'autonomous' && policy.grants.includes(name))) return 'ask';
    return 'allow';
}

export async function dispatch(tool:ToolDefinition, args:any, ctx:ToolContext, control:Control,
    load:()=>Promise<Snapshot>, approver?:Approver, scheduledResearch=false) {
    const blocked = {error:'Action denied',guardrail_blocked:true};
    const before = await load();
    let mode = evaluate(tool,args,ctx,before);
    if (mode==='ask' && (webReads.has(tool.name)||offlineReader(tool.name)) &&
        (scheduledResearch || await approver?.autoResearch?.())) mode=evaluate(tool,args,ctx,before,true);
    if (mode === 'isolation') return {error:'Isolated worker required',guardrail_blocked:true};
    if (mode === 'deny') return blocked;
    const invocation = randomUUID();
    const bind = (policy:Snapshot) => ({
        run:control.runId, invocation, tool:tool.name,
        args:digest(JSON.stringify([ctx.liveId,ctx.sessionKey,args])),
        policy:digest(JSON.stringify(policy))
    });
    if (mode === 'ask') {
        if (!approver) return {...blocked,reason:'Approval unavailable. Use an authorized private session. Do not retry.'};
        const nonce = await request(approver,bind(before),control.signal);
        if (!nonce) return blocked;
        const current = await load();
        if (evaluate(tool,args,ctx,current) !== 'ask' ||
            !await consume(nonce,approver,bind(current))) return blocked;
    }
    control.signal.throwIfAborted();
    await control.recordTool?.(invocation,offlineReader(tool.name)?'browser.offlineRead':tool.name);
    await control.checkpoint('dispatch',invocation);
    let result;
    try {
        for(let attempt=0;;attempt++){
            try{
                result=offlineReader(tool.name)?await renderPage(args.url,control.signal):await tool.handler(ctx,args);
                if(!result?.error||!scheduledResearch||attempt||!(offlineReader(tool.name)||webReads.has(tool.name))||
                   !/timeout|timed out|HTTP (429|5\d\d)|fetch failed/i.test(String(result.error)))break;
            }catch(error){
                if(attempt||!scheduledResearch||control.signal.aborted||!(offlineReader(tool.name)||webReads.has(tool.name))||
                   !(error instanceof Error)||!/timeout|timed out|HTTP (429|5\d\d)|fetch failed/i.test(error.message))throw error;
            }
            await new Promise(resolve=>setTimeout(resolve,1500));
            control.signal.throwIfAborted();
        }
    } catch (error) {
        if (control.signal.aborted || (!offlineReader(tool.name) && (tool.sideEffecting !== false || !webReads.has(tool.name)))) throw error;
        result = {error:'Web read failed. Use other available evidence or report the missing information.'};
    }
    await control.checkpoint('returned',invocation);
    return result;
}
