import {wallSlot} from './schedulerZone.js';
import { createHash, randomUUID } from 'node:crypto';
import { query } from '../storage/pg/pool.js';

export const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const advance = 'seq=seq+1, updated_at=now()';
const lease = "lease_until=now()+interval '90 seconds'";

export async function createRun(id: string, owner: string, key: string, cause?: string, fingerprint?: string, previous?: string, retry=false) {
    if (previous) {
        const resumed = await query(`WITH claimed AS (
            UPDATE harness_runs SET successor=$1
            WHERE id=$3 AND owner_hash=$4 AND session_hash=$5 AND request_hash=$6
            AND NOT archived AND successor IS NULL AND runtime_engine='native' AND crew_ref IS NULL
            AND updated_at>now()-interval '30 days' AND invocation IS NULL
            AND ((state='paused' AND phase='interrupted') OR ($7 AND state='failed' AND phase IN ('model','new')))
            AND (cause_id IS NULL OR resumed_from IS NOT NULL)
            AND NOT EXISTS (SELECT FROM harness_tools WHERE run_id=$3)
            AND NOT EXISTS (SELECT FROM harness_runs WHERE resumed_from=$3)
            RETURNING *)
            INSERT INTO harness_runs
            (id,owner_hash,session_hash,turn_id,correlation_id,cause_id,request_hash,resumed_from)
            SELECT $1,owner_hash,session_hash,$2,CASE WHEN $7 THEN $1 ELSE correlation_id END,id,request_hash,id
            FROM claimed`,[id,randomUUID(),previous,digest(owner),digest(key),fingerprint,retry]);
        if (!resumed.rowCount) throw Error('Run cannot resume');
        return;
    }
    await query(`INSERT INTO harness_runs
        (id,owner_hash,session_hash,turn_id,correlation_id,cause_id,request_hash)
        VALUES($1,$2,$3,$4,coalesce($5::uuid,$1),$5,$6)`,
        [id,digest(owner),digest(key),randomUUID(),cause,fingerprint]);
}

export async function replay(id: string, owner: string, after = 0) {
    return (await query(`SELECT e.* FROM harness_events e JOIN harness_runs r ON r.id=e.run_id
        WHERE r.id=$1 AND r.owner_hash=$2 AND e.seq>$3 ORDER BY e.seq LIMIT 500`,
        [id,digest(owner),after])).rows;
}

export type Phase = 'model' | 'dispatch' | 'returned';
export async function checkpoint(id: string, phase: Phase, invocation?: string) {
    const result = await query(`UPDATE harness_runs SET state='running',phase=$2,
        invocation=$3,${advance} WHERE id=$1 AND lease_until>now() AND (
        ($2='model' AND state='queued') OR
        ($2='dispatch' AND state='running' AND phase IN ('model','returned')) OR
        ($2='returned' AND state='running' AND phase='dispatch' AND invocation=$3))`,
        [id,phase,invocation]);
    if (!result.rowCount) throw Error('Run fenced');
}

// Only exempt fully recorded research turns. A missing tool record, a mixed
// turn or an unknown action must still require manual reconciliation.
const researchOnly = `(EXISTS (SELECT 1 FROM harness_tools t
    WHERE t.run_id=harness_runs.id AND t.invocation=harness_runs.invocation
      AND t.tool IN ('searxng.search','browser.extractText','reddit.search','browser.offlineRead'))
    AND NOT EXISTS (SELECT 1 FROM harness_events e
      LEFT JOIN harness_tools t ON t.run_id=e.run_id AND t.invocation=e.invocation
      WHERE e.run_id=harness_runs.id AND e.phase='dispatch'
        AND (t.tool IS NULL OR t.tool NOT IN ('searxng.search','browser.extractText','reddit.search','browser.offlineRead'))))`;

export async function finish(id: string, state: 'completed'|'failed'|'cancelled',failure?:'budget'|'execution'|'aborted') {
    const result = await query(`UPDATE harness_runs SET ${advance},
        failures=$3, state=CASE WHEN (phase='dispatch' OR (phase='returned' AND $2='failed')) AND NOT ${researchOnly} THEN 'paused' ELSE $2 END,
        phase=CASE WHEN phase='dispatch' OR (phase='returned' AND $2='failed') THEN CASE WHEN ${researchOnly} THEN 'interrupted' ELSE 'ambiguous' END ELSE phase END
        WHERE id=$1 AND state IN ('queued','running') AND lease_until>now()
        RETURNING state`, [id,state,failure]);
    return result.rows[0]?.state;
}

// Only release an interrupted slot if there is evidence that no external action started.
export async function reconcileSchedules(){
    await query(`UPDATE harness_occurrences o SET state='done',failure_reason=NULL
        WHERE state='ambiguous' AND EXISTS (SELECT FROM scheduled_delivery d
            WHERE d.occurrence_id=o.id AND d.accepted_at IS NOT NULL)`);
    await query(`UPDATE harness_occurrences o SET state='failed',failure_reason=coalesce(failure_reason,'interrupted')
        WHERE state='ambiguous'
          AND NOT EXISTS (SELECT FROM scheduled_delivery d WHERE d.occurrence_id=o.id)
          AND EXISTS (SELECT FROM harness_runs r WHERE r.cause_id=o.id AND r.phase IN ('interrupted','model','new'))
          AND NOT EXISTS (SELECT FROM harness_runs r WHERE r.cause_id=o.id AND
              (r.state IN ('queued','running','completed') OR r.crew_ref IS NOT NULL OR r.phase IN ('ambiguous','dispatch','returned')
               OR EXISTS (SELECT FROM harness_tools t WHERE t.run_id=r.id)
               OR EXISTS (SELECT FROM harness_events e WHERE e.run_id=r.id AND e.phase='dispatch')))`);
}

export async function recover() {
    await query("UPDATE harness_approvals SET status='expired' WHERE status IN ('pending','approved') AND expires_at<=now()");
    await query(`UPDATE harness_runs SET ${advance},
        state=CASE WHEN phase IN ('dispatch','returned') AND ${researchOnly} THEN 'failed' ELSE 'paused' END,
        phase=CASE WHEN phase IN ('dispatch','returned') AND NOT ${researchOnly} THEN 'ambiguous' ELSE 'interrupted' END
        WHERE state IN ('queued','running') AND lease_until<=now()`);
    await query("UPDATE harness_occurrences SET state='ambiguous' WHERE state='active' AND lease_until<=now()");
    await reconcileSchedules();
    await query("DELETE FROM harness_runs WHERE NOT archived AND state IN ('failed','completed','cancelled') AND updated_at < now()-interval '30 days'");
}

export function heartbeat(id: string, abort: AbortController, job = false) {
    const table = job ? 'harness_occurrences' : 'harness_runs';
    const condition = job ? "state='active'" : "state IN ('queued','running')";
    return setInterval(() => {
        void query(`UPDATE ${table} SET ${lease} WHERE ${condition} AND id=$1 AND lease_until>now()`, [id])
            .then(r => { if (!r.rowCount) abort.abort(); }, () => abort.abort());
    }, 20000).unref();
}

export async function scheduled(job: string, instant: Date, execute: (id:string, signal:AbortSignal)=>Promise<void>, report=false) {
    const id = randomUUID();

    const claim = await query(`INSERT INTO harness_occurrences(id,job_id,occurrence,state,wall_slot)
        VALUES ($1,$2,$3,'active',$4) ON CONFLICT DO NOTHING`, [id,job,instant,wallSlot(instant)]);
    if (!claim.rowCount) {
        await query(`INSERT INTO harness_occurrences(id,job_id,occurrence,state,wall_slot,failure_reason)
            VALUES ($1,$2,$3,'skipped',$4,'locked') ON CONFLICT DO NOTHING`, [id,job,instant,wallSlot(instant)]);
        return false;
    }
    const controller = new AbortController();
    const timer = heartbeat(id,controller,true);
    let status = 'ambiguous', reason:string|null=null;
    try {
        await execute(id, controller.signal);
        controller.signal.throwIfAborted();
        status = 'done';
        return true;
    } catch(error){
        reason=error instanceof ScheduleError?error.code:'execution';
        throw error;
    } finally {
        clearInterval(timer);
        // A missing receipt after dispatch needs review. Pure research can safely run at the next slot.
        await query(`UPDATE harness_occurrences SET state=CASE
            WHEN EXISTS (SELECT FROM scheduled_delivery WHERE occurrence_id=$1 AND accepted_at IS NOT NULL) THEN 'done'
            WHEN EXISTS (SELECT FROM scheduled_delivery WHERE occurrence_id=$1) THEN 'ambiguous'
            WHEN $2='done' THEN 'done'
            WHEN NOT EXISTS (SELECT FROM harness_runs r WHERE r.cause_id=$1 AND
                (r.crew_ref IS NOT NULL OR r.phase='ambiguous' OR r.state IN ('queued','running') OR
                EXISTS(SELECT FROM harness_events e LEFT JOIN harness_tools t ON t.invocation=e.invocation AND t.run_id=e.run_id
                    WHERE e.run_id=r.id AND e.phase='dispatch' AND
                    (t.tool IS NULL OR t.tool NOT IN ('searxng.search','browser.extractText','reddit.search','browser.offlineRead')))))
            THEN 'failed' ELSE 'ambiguous' END, failure_reason=$3
            WHERE id=$1 AND state='active'`,[id,status,reason]);
    }
}

export class ScheduleError extends Error {
    constructor(public code:'authorization'|'blocked'|'research'|'delivery'|'empty'|'configuration'|'changed'|'timeout'|'report'){
        super(code);
    }
}

export async function recordTool(id:string,invocation:string,name:string) {
    await query('INSERT INTO harness_tools(invocation,run_id,tool) VALUES($1,$2,$3)',[invocation,id,name]);
}
