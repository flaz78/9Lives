import { createConnection } from 'node:net';
import { query } from '../storage/pg/pool.js';
import type { Control } from './nativeRuntime.js';

export function compatible(engine:string,provider:string,enabled=process.env.CODEX_ISOLATED === '1') {
    if (engine==='native') return provider !== 'isolated-responses';
    return enabled && engine==='codex' && provider==='isolated-responses';
}

export class CodexEvents {
    thread = '';
    text = '';
    started = false;
    done = false;
    version = false;
    accept(line:string) {
        const e = JSON.parse(line);
        if (this.done) throw Error('Unexpected trailing event');
        if (!this.version) {
            if (e.type !== 'version' || e.version !== 'codex-cli 0.179.0') throw Error('Codex version mismatch');
            this.version = true;
        } else if (e.type==='thread.started' && !this.thread && typeof e.thread_id==='string' &&
            /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(e.thread_id)) {
            this.thread = e.thread_id;
        } else if (e.type==='turn.started' && this.thread && !this.started) this.started = true;
        else if (e.type==='turn.completed' && this.started) this.done = true;
        else if (e.type==='item.completed' && this.thread && !this.started &&
            e.item?.type==='error' && /^Model metadata for .+ not found\. Defaulting to fallback metadata; this can degrade performance and cause issues\.$/.test(e.item.message)) return;
        else if (e.type==='item.completed' && this.started && e.item?.type==='agent_message' &&
            typeof e.item.text==='string') this.text=e.item.text;
        else if (this.started && ['item.started','item.completed'].includes(e.type) &&
            ['reasoning','agent_message'].includes(e.item?.type)) return;
        else throw Error('Codex failed or unsupported event');
    }
    result() {
        if (!this.done || !this.text) throw Error('Incomplete Codex stream');
        return this.text;
    }
}

export async function codexTurn(control:Control,model:string,prompt:string,endpoint=process.env.CODEX_SOCKET || '/engine/codex.sock') {
    const body = JSON.stringify({model,prompt})+'\n';
    if (Buffer.byteLength(body)>32768) throw Error('Codex request too large');
    const events = new CodexEvents();
    const id = control.runId;
    await query("UPDATE harness_runs SET runtime_engine='codex',engine_result='started' WHERE id=$1",[id]);
    const socket = createConnection({path:endpoint,signal:control.signal});
    try {
        socket.setEncoding('utf8');
        socket.write(body);
        let pending = '', total = 0;
        for await (const chunk of socket) {
            total += Buffer.byteLength(chunk);
            if (total>1100000) throw Error('Codex stream limit');
            pending += chunk;
            const lines = pending.split('\n');
            pending = lines.pop()!;
            for (const line of lines) {
                const prior = events.thread;
                events.accept(line);
                if (!prior && events.thread) await query(
                    'UPDATE harness_runs SET engine_thread=$2,engine_turn=1 WHERE id=$1',[id,events.thread]);
            }
        }
        if (pending.trim()) throw Error('Truncated Codex stream');
        control.signal.throwIfAborted();
        const text = events.result();
        await query("UPDATE harness_runs SET engine_result='completed' WHERE id=$1",[id]);
        return text;
    } catch (error) {
        await query('UPDATE harness_runs SET engine_result=$2 WHERE id=$1',[id,control.signal.aborted?'cancelled':'failed']);
        throw error;
    } finally { socket.destroy(); }
}
