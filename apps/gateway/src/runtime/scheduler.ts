import { authenticated } from '../ws/authenticated.js';
// Copyright (c) 2026 Flavio Cerato
import cron from 'node-cron';
import { scheduled, recover, ScheduleError } from './runStore.js';
import { query } from '../storage/pg/pool.js';
import {jobContext,redactBot} from './documents.js';
import {jobRange,loadZone} from './schedulerZone.js';
import {deliverTelegram,telegramPin} from './scheduledTelegram.js';
import {grant} from './scheduledReports.js';
import { runLive } from './orchestrator.js';
import { runCrew } from './crewOrchestrator.js';
import { logger } from '../util/logger.js';
import type { WebSocketServer, WebSocket } from 'ws';

const scheduledTasks = new Map<string, cron.ScheduledTask>();
let activeWss: WebSocketServer | null = null;

export async function startScheduler(wss: WebSocketServer) {
    activeWss = wss;
    await loadZone();
    await recover();
    setInterval(() => void recover().catch(() => logger.warn('Recovery unavailable')), 30000).unref();
    await reloadJobs(wss);
    logger.info('Cron scheduler started');
}

let reloadVersion=0;
export async function reloadJobs(wss: WebSocketServer) {
    const version=++reloadVersion;
    const jobs=(await query('SELECT * FROM jobs WHERE enabled=true')).rows;
    if(version!==reloadVersion)return;
    activeWss = wss;

    for (const [id, task] of scheduledTasks) {
        task.stop();
        scheduledTasks.delete(id);
    }

    for (const job of jobs) {
        if (!cron.validate(job.cron_expr)) {
            logger.warn(`Invalid cron expression for job ${job.id}: ${job.cron_expr}`);
            continue;
        }

        const task = cron.schedule(job.cron_expr, async (tick) => {
            const now = tick instanceof Date ? tick.getTime() : Date.now();
            const {low,high}=jobRange(job);
            if(now<low||now>high)return;
            const unit=job.cron_expr.trim().split(/\s+/).length===5?60000:1000;
            const instant=new Date(Math.floor(now/unit)*unit);
            try{
                const ran=await scheduled(job.id,instant,async(causeId,signal)=>{
                    const sessionKey=job.crew_id?`cron:crew:${job.id}`:`cron:${job.id}:${now}`;
                    broadcast(wss,'job.run',{jobId:job.id,liveId:job.live_id,crewId:job.crew_id,sessionKey,status:'started'});
                    const text=await executeScheduledJob(job,sessionKey,causeId,signal,
                        delta=>broadcast(wss,'chat.delta',{sessionKey,delta}));
                    broadcast(wss,'chat.final',{sessionKey,text});
                });
                if(ran)await query('UPDATE jobs SET last_run_at=now() WHERE id=$1',[job.id]);
                broadcast(wss,'job.run',{jobId:job.id,status:ran?'done':'skipped'});
            }catch(error){
                const reason=error instanceof ScheduleError?error.code:'execution';
                logger.warn(`Scheduled job ${job.id} failed (${reason})`);
                broadcast(wss,'job.run',{jobId:job.id,status:'error',message:reason});
            }
        });

        scheduledTasks.set(job.id, task);
        logger.info(
            `Scheduled job ${job.id} [${job.cron_expr}] -> ${job.crew_id ? `crew:${job.crew_id}` : `live:${job.live_id}`} (Range: ${job.start_date || 'Any'} to ${job.end_date || 'Any'})`
        );
    }
}

export async function executeScheduledJob(job:any,sessionKey:string,causeId:string,signal:AbortSignal,onDelta:(s:string)=>void){
    let report=false;
    try{report=!!grant(job);}catch{throw new ScheduleError('authorization');}
    if(!job.enabled||(!job.live_id&&!job.crew_id))throw new ScheduleError('configuration');
    if(job.telegram_pin&&(report||job.crew_id||await telegramPin(job)!==job.telegram_pin))
        throw new ScheduleError('authorization');
    const research=/\b(?:web|searxng|browser|reddit|internet|online|bandi|ricerca|search)\b/i.test(job.prompt)||/searxng[._]|browser[._]/i.test(job.prompt);
    let issue:ScheduleError|undefined;
    let runId='';
    const options={
        causeId,signal,sessionKey,onDelta,
        onRun:(id:string)=>{runId=id;},
        channelContext:await jobContext(job.id),
        scheduledTask:{research,telegram:!!job.telegram_pin,fail:(reason:'research'|'blocked'|'empty')=>{issue=new ScheduleError(reason);}},
        userMessage:redactBot(job.prompt||'Execute your scheduled task.')
    };
    let text:string;
    try{
        text=job.crew_id?await runCrew({...options,crewId:job.crew_id})
            :await runLive({...options,liveId:job.live_id,reportJob:report?job.id:undefined});
    }catch(error){
        if(issue)throw issue;
        if(error instanceof Error&&error.message==='aborted')throw new ScheduleError('timeout');
        if(report)throw new ScheduleError('report');
        throw error;
    }
    if(!text.trim())throw new ScheduleError('empty');
    if(job.telegram_pin)await deliverTelegram(job,causeId,runId,text,signal);
    return text;
}

export async function reloadJobsUsingActiveServer() {
    if (!activeWss) {
        throw new Error('Scheduler not initialized');
    }
    await reloadJobs(activeWss);
}

function broadcast(wss: WebSocketServer, event: string, payload: any) {
    const frame = JSON.stringify({ type: 'event', event, payload });
    wss.clients.forEach((client: WebSocket) => {
        if (authenticated.has(client) && client.readyState === 1) client.send(frame);
    });
}
