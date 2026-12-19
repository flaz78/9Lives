import { query } from '../storage/pg/pool.js';
import { digest } from './runStore.js';

export function budget(kind:'live'|'crew',id:string) {
    const defaults = kind==='live' ? 524288 : 1048576;
    const limits = JSON.parse(process.env.RUN_BUDGETS || '{}');
    const value = limits[kind]?.[id] ?? defaults;
    if (!Number.isSafeInteger(value) || value<=0 || value>2000000000) throw Error('Invalid budget');
    return value as number;
}

export async function identify(id:string,live:string,crew:string|undefined,engine:string,provider:string) {
    const known=['openai','google','strata','ollama','gemini','isolated-responses'];
    await query(`UPDATE harness_runs SET live_ref=$2,crew_ref=$3,runtime_engine=$4,provider=$5,budget=$6
        WHERE id=$1`,[id,digest(live).slice(0,12),crew?digest(crew).slice(0,12):null,engine,
        known.includes(provider)?provider:'custom',budget('live',live)]);
}

export class BudgetExceeded extends Error {}
export async function reserve(id:string,amount:number,shared?:{remaining:number}) {
    if (shared && (shared.remaining-=amount)<0) throw new BudgetExceeded();
    const r=await query(`UPDATE harness_runs SET estimated=estimated+$2,requests=requests+1
        WHERE id=$1 AND estimated+$2<=budget AND state='running' AND lease_until>now()`,[id,amount]);
    if (!r.rowCount) throw new BudgetExceeded();
}

export async function measure(id:string,total?:number) {
    await query(`UPDATE harness_runs SET measured_tokens=CASE
        WHEN requests=1 THEN $2::integer ELSE measured_tokens+$2::integer END WHERE id=$1`,
        [id,Number.isSafeInteger(total) && total!>=0 ? total : null]);
}

// Restricted to the authenticated installation owner by WS. No free-form events.
export async function observe(id?:string, archived=false) {
    if (!id) return (await query(`SELECT r.id,r.successor,r.turn_id,r.runtime_engine,r.provider,r.live_ref,r.crew_ref,
        r.created_at,r.state,r.phase,r.failures,r.estimated,r.budget,r.measured_tokens,r.requests,
        round(extract(epoch FROM (CASE WHEN r.state IN ('queued','running') THEN now() ELSE r.updated_at END-r.created_at))*1000) AS ms,
        (SELECT count(*)::int FROM harness_tools WHERE run_id=r.id) AS calls,
        (SELECT count(*)::int FROM harness_approvals WHERE run_id=r.id AND status='pending' AND expires_at>now()) AS pending
        FROM harness_runs r WHERE archived=$1 ORDER BY created_at DESC LIMIT 100`,[archived])).rows;
    const events = await query(`SELECT e.seq,e.recorded_at,e.phase,e.state,e.invocation,t.tool
        FROM harness_events e LEFT JOIN harness_tools t ON t.invocation=e.invocation AND t.run_id=e.run_id
        WHERE e.run_id=$1 ORDER BY e.seq`,[id]);
    const approvals = await query(`SELECT tool,status,requested_at,decided_at,used_at
        FROM harness_approvals WHERE run_id=$1 ORDER BY requested_at`,[id]);
    const artifact = await query('SELECT run_id FROM crew_receipts WHERE run_id=$1',[id]);
    return {events:events.rows,approvals:approvals.rows,receipt:artifact.rows[0]?.run_id ?? null};
}

export async function manageRun(id:string, action:string) {
    // An ambiguous external effect must retain the session lock.
    const sql = action==='cancel'
        ? "SET state='cancelled',seq=seq+1 WHERE id=$1 AND NOT archived AND state='paused' AND phase='interrupted' AND successor IS NULL"
        : action==='archive' || action==='restore'
        ? "SET archived=NOT archived WHERE id=$1 AND archived="+(action==='restore'?'true':'false')+
          " AND state NOT IN ('running','queued') AND phase!='ambiguous'"
        : undefined;
    return !!sql && (await query('UPDATE harness_runs '+sql,[id])).rowCount===1;
}
