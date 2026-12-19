import { BudgetExceeded } from './observatory.js';
import { randomUUID } from 'node:crypto';
import { lanes } from './lanes.js';
import * as store from './runStore.js';

type Request = {
    liveId?: string;
    userMessage?: string;
    allowedToolNames?: string[];
    channelContext?: unknown;
    sessionKey: string;
    signal?: AbortSignal;
    timeoutMs?: number;
    causeId?: string;
    replayTicket?: string;
    retryOriginal?: boolean;
    onRun?: (id: string, ticket: string) => void;
};
export type Control = {
    runId: string;
    recordTool?: (invocation:string,name:string)=>Promise<void>;
    signal: AbortSignal;
    checkpoint: (phase: store.Phase, invocation?: string) => Promise<void>;
};
type Outcome = {id:string, status:'completed', text:string} |
    {id:string, status:'failed'|'cancelled'|'paused', code:'execution'|'aborted'|'reconcile'};
export interface AgentRuntime<T extends Request> {
    capabilities: { cancel: boolean, resume: boolean, events: boolean };
    start(input:T): Promise<Outcome>;
    cancel(id:string,ticket:string):boolean;
    resume(id:string,ticket:string,input:T):Promise<Outcome>;
    events: typeof store.replay;
}

export function nativeRuntime<T extends Request>(execute:(request:T, control:Control)=>Promise<string>): AgentRuntime<T> {
    const active = new Map<string,{ticket:string,controller:AbortController}>();
    const runtime: AgentRuntime<T> = {
        capabilities: { cancel:true, resume:true, events:true },
        events:store.replay,
        resume(id,ticket,input) { return launch({...input,replayTicket:ticket},id); },
        cancel(id,ticket) {
            const item = active.get(id);
            if (!item || item.ticket !== ticket) return false;
            item.controller.abort();
            return true;
        },
        start: input => launch(input)
    };
    return runtime;

    async function launch(input:T, previous?:string):Promise<Outcome> {
        const id = randomUUID();
        const ticket = input.replayTicket ?? randomUUID();
        const controller = new AbortController();
        const sources = [controller.signal,AbortSignal.timeout(input.timeoutMs ?? 900000)];
        if (input.signal) sources.push(input.signal);
        const signal = AbortSignal.any(sources);
        const fingerprint = input.channelContext == null ? store.digest(JSON.stringify([
            input.liveId,input.userMessage,input.allowedToolNames,input.timeoutMs
        ])) : undefined;
        await store.createRun(id,ticket,input.sessionKey,input.causeId,fingerprint,previous,input.retryOriginal);
        active.set(id,{ticket,controller});
        const timer = store.heartbeat(id,controller);
        try {
            input.onRun?.(id,ticket);
            return await lanes.enqueue(input.sessionKey, async (): Promise<Outcome> => {
                const checkpoint = async (phase:store.Phase, invocation?:string) => {
                    await store.checkpoint(id,phase,invocation);
                    signal.throwIfAborted();
                };
                await checkpoint('model');
                const text = await execute(input,{signal,checkpoint,runId:id,recordTool:(invocation,name)=>store.recordTool(id,invocation,name)});
                signal.throwIfAborted();
                active.delete(id);
                if (await store.finish(id,'completed') !== 'completed') throw Error('Run fenced');
                return {id,status:'completed',text};
            },signal);
        } catch (error) {
            active.delete(id);
            const status = signal.aborted ? 'cancelled' : 'failed';
            // If persistence fails, never let a router retry a possibly dispatched operation.
            const actual = await store.finish(id,status,error instanceof BudgetExceeded ? 'budget' : signal.aborted ? 'aborted' : 'execution')
                .catch(()=>undefined);
            if (actual !== status) return {id,status:'paused',code:'reconcile'};
            return status === 'cancelled' ? {id,status,code:'aborted'} : {id,status,code:'execution'};
        } finally {
            clearInterval(timer);
            active.delete(id);
        }
    }
}
