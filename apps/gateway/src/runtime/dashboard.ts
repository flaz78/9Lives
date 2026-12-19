import { cpus, totalmem, freemem } from 'node:os';
import { readFile, statfs } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { digest } from './runStore.js';
import { query } from '../storage/pg/pool.js';

// Match the installed node-cron 3 scheduler, including its weekday semantics.
// Preview one local day at a time, never create scheduled tasks.
const Matcher = createRequire(import.meta.url)('node-cron/src/time-matcher') as
  new (pattern:string)=>{expressions:string[]};

export function preview(job:{cron_expr:string,start_date?:Date,end_date?:Date}, start:Date) {
    const fields = new Matcher(job.cron_expr).expressions.map(field=>new Set(field.split(',').map(Number)));
    const end = job.end_date ? new Date(job.end_date) : null;
    if (end && !end.getHours() && !end.getMinutes() && !end.getSeconds()) end.setHours(23,59,59,999);
    const days:number[]=[];
    for (let i=0;i<14;i++) {
        const d=new Date(start);
        d.setDate(start.getDate()+i);
        if (!fields[3].has(d.getDate()) || !fields[4].has(d.getMonth()+1) || !fields[5].has(d.getDay())) continue;
        const low=Math.max(start.getTime(),job.start_date ? new Date(job.start_date).getTime() : 0);
        const high=end?.getTime() ?? Infinity;
        if (new Date(d).setHours(23,59,59,999)<low || d.setHours(0,0,0,0)>high) continue;
        // Walk minutes in epoch order to account for skipped/repeated hours.
        const until=new Date(d).setDate(d.getDate()+1);
        for (let t=Math.max(d.getTime(),Math.floor(low/60000)*60000);t<until && t<=high;t+=60000) {
            const minute=new Date(t);
            if (!fields[2].has(minute.getHours()) || !fields[1].has(minute.getMinutes())) continue;
            const instant=[...fields[0]].map(s=>t+s*1000).filter(v=>v>=low && v<=high);
            if (instant.length) { days.push(Math.min(...instant)); break; }
        }
    }
    return days;
}

function cpu(){
    return cpus().reduce((a,c)=>({idle:a.idle+c.times.idle,total:a.total+Object.values(c.times).reduce((x,y)=>x+y,0)}),{idle:0,total:0});
}
let sampling:Promise<unknown>|undefined;
async function sample(){
    const a=cpu();
    const disk=await statfs(process.env.WORKSPACE_DIR || '/app/workspace').catch(()=>null);
    const temp=await readFile('/sys/class/thermal/thermal_zone0/temp','utf8').then(Number).catch(()=>NaN);
    await new Promise(resolve=>setTimeout(resolve,300));
    const b=cpu();
    return {cpu:b.total>a.total?Math.round(100*(1-(b.idle-a.idle)/(b.total-a.total))):null,
        ram:totalmem()-freemem(),total:totalmem(),temp:Number.isFinite(temp)?temp/1000:null,
        disk:disk?disk.bavail*disk.bsize:null,capacity:disk?disk.blocks*disk.bsize:null};
}
export function sampleSystem(){
    return sampling ??= sample().finally(()=>{sampling=undefined;});
}

export async function dashboard(calendar:boolean){
    const now=new Date();
    const lives=(await query('SELECT id,name,model_name,model_provider FROM lives ORDER BY name')).rows;
    const jobs=(await query('SELECT id,name,enabled,live_id,crew_id,cron_expr,start_date,end_date FROM jobs ORDER BY name')).rows;
    return {zone:Intl.DateTimeFormat().resolvedOptions().timeZone,now,
        lives:lives.map(l=>({...l,ref:digest(l.id).slice(0,12)})),
        jobs:jobs.map(j=>{
            try {return {...j,days:calendar && j.enabled?preview(j,now):[]};}
            catch {return {...j,days:[],invalid:true};}
        })};
}
