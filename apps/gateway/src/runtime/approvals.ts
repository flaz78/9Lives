import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { query } from '../storage/pg/pool.js';
import { digest } from './runStore.js';

export type Notice = {nonce:string, tool:string, scope:string, fingerprint:string};
export type Approver = {principal:string, scope:string, notify:(notice:Notice)=>Promise<void>,
    autoResearch?:()=>Promise<boolean>};
export type Binding = {run:string, invocation:string, tool:string, args:string, policy:string};

export async function decide(principal:string, scope:string, nonce:string, approve:boolean, onlyPending=false) {
    if (!principal || !scope || typeof approve !== 'boolean' || !/^[a-f0-9-]{36}$/.test(nonce)) return false;
    const r = await query(`UPDATE harness_approvals SET status=$4,decided_at=now()
        WHERE principal_hash=$1 AND scope_hash=$2 AND nonce=$3 AND status='pending'
        AND (NOT $5::boolean OR 1=(SELECT count(*) FROM harness_approvals a
            WHERE a.principal_hash=$1 AND a.scope_hash=$2 AND a.status='pending' AND a.expires_at>now()))
        AND expires_at>now() AND EXISTS (SELECT 1 FROM harness_runs WHERE id=run_id
        AND state='running' AND lease_until>now())`,
        [digest(principal),digest(scope),nonce,approve?'approved':'denied',onlyPending]);
    return r.rowCount === 1;
}

function params(nonce:string,a:Approver,b:Binding) {
    return [nonce,digest(a.principal),digest(a.scope),b.run,b.invocation,b.tool,b.args,b.policy];
}

export async function request(a:Approver,b:Binding,signal:AbortSignal) {
    const nonce = randomUUID();
    await query(`INSERT INTO harness_approvals
        (nonce,principal_hash,scope_hash,run_id,invocation,tool,args_hash,policy_hash,status)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,'pending')`,params(nonce,a,b));
    try {
        signal.throwIfAborted();
        await a.notify({nonce,scope:a.scope,tool:b.tool,fingerprint:b.args.slice(0,12)});
        for (;;) {
            signal.throwIfAborted();
            const r = await query('SELECT status FROM harness_approvals WHERE nonce=$1 AND expires_at>now()',[nonce]);
            const status = r.rows[0]?.status;
            if (status === 'approved') return nonce;
            if (status !== 'pending') break;
            await sleep(500,undefined,{signal});
        }
    } finally {
        await query(`UPDATE harness_approvals SET status='expired'
            WHERE nonce=$1 AND status IN ('pending','approved') AND (expires_at<=now() OR $2)`,
            [nonce,signal.aborted]);
    }
    return null;
}

export async function consume(nonce:string,a:Approver,b:Binding) {
    const r = await query(`UPDATE harness_approvals SET status='used',used_at=now()
        WHERE nonce=$1 AND principal_hash=$2 AND scope_hash=$3 AND run_id=$4 AND invocation=$5
        AND tool=$6 AND args_hash=$7 AND policy_hash=$8 AND status='approved' AND expires_at>now()
        AND EXISTS (SELECT 1 FROM harness_runs WHERE id=run_id AND state='running' AND lease_until>now())`,
        params(nonce,a,b));
    return r.rowCount === 1;
}
