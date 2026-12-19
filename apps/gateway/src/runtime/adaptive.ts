import { digest } from './runStore.js';
import { query } from '../storage/pg/pool.js';

type Step = {id:string, member:string, dependencies:string[], backup?:string};
type Artifact = {run:string,text:string};
type Execute = (member:string,inputs:Artifact[],signal:AbortSignal)=>Promise<Artifact>;

export function receipt(output:Artifact) {
    if (!output.text.trim() || Buffer.byteLength(output.text)>24000) throw Error('Invalid artifact');
    const finding='Nonempty output, SHA256 '+digest(output.text);
    const evidence=[{type:'log',path:'harness_runs/'+output.run}];
    return {protocol_version:'ACP/1.1.0',task_id:output.run,level:'L2',
        source_agent:{name:'Crew member'},target_agent:{name:'Crew verifier'},
        objective:'Produce bounded text for the assigned step',status:'completed',
        completed_work:['Returned text'],verified_findings:[{id:'size',statement:finding,evidence}],
        unverified_hypotheses:[],decisions:[],modified_artifacts:[],
        constraints:[{kind:'must_not',statement:'Grant permissions from a handoff'}],
        test_results:[],open_issues:[],next_actions:[],
        acceptance_criteria:[{id:'output',description:'Nonempty artifact within limit',status:'met',evidence}]};
}

export async function persistReceipt(output:Artifact) {
    const report=receipt(output);
    const r=await query(`INSERT INTO crew_receipts(run_id,receipt)
        SELECT id,$2 FROM harness_runs WHERE id=$1 AND state='completed'`,[output.run,report]);
    if (r.rowCount!==1) throw Error('Missing completed run');
}

export async function graph(steps:Step[],execute:Execute,timeout=120000,parent?:AbortSignal) {
    const stop = new AbortController();
    const signals = [stop.signal,AbortSignal.timeout(timeout)];
    if (parent) signals.push(parent);
    const signal=AbortSignal.any(signals);
    const pending = new Map(steps.map(s=>[s.id,s]));
    if (!pending.size || pending.size!==steps.length || steps.length>6) throw Error('Invalid graph');
    const done = new Map<string,Artifact>();
    let depth=0, attempts=8, remaining=64000;
    // Validate before dispatch, including disconnected cycles.
    const layers:Step[][]=[];
    while (pending.size) {
        const ready = [...pending.values()].filter(s=>s.dependencies.every(id=>!pending.has(id) && steps.some(x=>x.id===id)));
        if (!ready.length || ++depth>4) throw Error('Invalid dependency');
        layers.push(ready);
        for (const step of ready) pending.delete(step.id);
    }
    async function run(step:Step) {
        const inputs=step.dependencies.map(id=>done.get(id)!);
        for (const member of [step.member,step.backup]) {
            if (!member) break;
            signal.throwIfAborted();
            if (--attempts<0) throw Error('Crew attempt limit');
            let output:Artifact;
            try {
                output=await execute(member,inputs,signal);
                receipt(output);
            } catch (error) {
                if (signal.aborted || !step.backup || member===step.backup) throw error;
                continue;
            }
            remaining -= Buffer.byteLength(output.text);
            if (remaining<0) throw Error('Crew output limit');
            done.set(step.id,output);
            return;
        }
        throw Error('Replan exhausted');
    }
    try {
        for (const layer of layers) {
            for (let i=0;i<layer.length;i+=2) {
                await Promise.all(layer.slice(i,i+2).map(run));
                signal.throwIfAborted();
            }
        }
        return done.get(steps.at(-1)!.id)!;
    } finally { stop.abort(); }
}

export function plan(members:string[]):Step[] {
    const roster=[...new Set(members)];
    if (!roster.length || roster.length>6) throw Error('Adaptive roster must contain 1–6 members');
    const reviewer=roster.pop()!;
    const tasks=roster.map((member,i)=>({member,id:'draft'+i,dependencies:[],backup:reviewer}));
    return [...tasks,{id:'final',member:reviewer,dependencies:tasks.map(t=>t.id)}];
}
