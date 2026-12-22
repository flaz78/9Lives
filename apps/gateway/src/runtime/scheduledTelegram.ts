import {query} from '../storage/pg/pool.js';
import {decrypt} from '../util/crypto.js';
import {digest,ScheduleError} from './runStore.js';

type Target={id:string,live_id:string,prompt:string};
export function resolveRecipient(job:Target,bots:any[],botId:string|undefined){
    const matches=bots.filter(bot=>bot.id===botId&&botId&&bot.token);
    if(matches.length!==1)throw new ScheduleError('configuration');
    const bot=matches[0];
    const ids=[...new Set<string>(String(bot.whitelist||'').split(/[,\s]+/).filter(Boolean))];
    if(ids.length!==1||!/^\d+$/.test(ids[0]))throw new ScheduleError('configuration');
    const chat=ids[0];
    const pin=digest(JSON.stringify([job.id,job.live_id,job.prompt,bot.id,chat]));
    return {pin,chat,token:bot.token as string};
}
async function target(job:Target){
    const result=await query("SELECT ciphertext FROM secrets WHERE key='telegram.bots'");
    if(!result.rows.length)throw new ScheduleError('configuration');
    return resolveRecipient(job,JSON.parse(decrypt(result.rows[0].ciphertext)),process.env.TELEGRAM_AUTO_RESEARCH_BOT);
}
export async function telegramPin(job:Target){return (await target(job)).pin;}

export async function deliverTelegram(job:Target&{telegram_pin:string},cause:string,run:string,text:string,signal:AbortSignal){
    const {pin,chat,token}=await target(job);
    if(pin!==job.telegram_pin)throw new ScheduleError('authorization');
    signal.throwIfAborted();
    const claim=await query(`INSERT INTO scheduled_delivery(occurrence_id,run_id)
        SELECT o.id,r.id FROM harness_occurrences o JOIN jobs j ON j.id=o.job_id JOIN harness_runs r ON r.cause_id=o.id
        WHERE j.id=$1 AND j.telegram_pin=$2 AND j.enabled AND j.prompt=$3 AND j.live_id=$4
        AND o.id=$5 AND o.state='active' AND o.lease_until>now() AND r.id=$6 AND r.state='completed'
        ON CONFLICT DO NOTHING`,[job.id,pin,job.prompt,job.live_id,cause,run]);
    if(!claim.rowCount)throw new ScheduleError('changed');
    // Never retry a send after an uncertain network response.
    try{
        const receipts:string[]=[];
        for(const chunk of text.match(/[\s\S]{1,2000}/gu)??[]){
            const response=await fetch('https://api.telegram.org/bot'+token+'/sendMessage',{
                method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
                body:JSON.stringify({chat_id:chat,text:chunk,disable_web_page_preview:true}),
                signal:AbortSignal.any([signal,AbortSignal.timeout(25000)])});
            const data=await response.json() as any;
            if(!response.ok||!data.ok||!data.result?.message_id)throw Error();
            receipts.push(String(data.result.message_id));
        }
        if(!receipts.length)throw Error();
        await query('UPDATE scheduled_delivery SET accepted_at=now(),message_id=$2 WHERE occurrence_id=$1',[cause,receipts.join(',')]);
    }catch{throw new ScheduleError('delivery');}
}
