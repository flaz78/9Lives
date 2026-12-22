import {readFileSync} from 'node:fs';
import {query} from '../storage/pg/pool.js';

const nativeZone=Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const zones=[...new Set(['UTC',nativeZone,...Intl.supportedValuesOf('timeZone')])];
let selected='auto';

export function automaticZone(){
    try{
        const host=readFileSync('/run/9lives-host-timezone','utf8').trim();
        if(host && /^[A-Za-z0-9_+/-]+$/.test(host))
            return new Intl.DateTimeFormat('en',{timeZone:host}).resolvedOptions().timeZone;
    }catch{ /* Native installations use the system zone. */ }
    return nativeZone;
}
export function zoneInfo(){
    return {selected,zone:Intl.DateTimeFormat().resolvedOptions().timeZone,automatic:automaticZone(),zones};
}
export function useZone(value:string){
    if(value!=='auto'&&!zones.includes(value))throw Error('Invalid time zone');
    selected=value;
    // node-cron 3 and the calendar both use local Date fields. Keep actual instants in UTC.
    process.env.TZ=value==='auto'?automaticZone():value;
}
export async function loadZone(){
    const row=(await query('SELECT zone FROM scheduler_preferences WHERE singleton')).rows[0];
    useZone(row.zone);
}
export async function saveZone(value:string){
    if(value!=='auto'&&!zones.includes(value))throw Error('Invalid time zone');
    await query('UPDATE scheduler_preferences SET zone=$1 WHERE singleton',[value]);
    await loadZone();
    return zoneInfo();
}

// Date pickers persist a calendar date as UTC midnight, including the end day.
export function jobRange(job:{start_date?:Date|string|null,end_date?:Date|string|null}){
    const edge=(raw:Date|string,end:boolean)=>{
        const d=new Date(raw);
        if(!d.getUTCHours()&&!d.getUTCMinutes()&&!d.getUTCSeconds()&&!d.getUTCMilliseconds()){
            return +new Date(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()+(end?1:0))-(end?1:0);
        }
        if(end&&!d.getHours()&&!d.getMinutes()&&!d.getSeconds())d.setHours(23,59,59,999);
        return +d;
    };
    return {low:job.start_date?edge(job.start_date,false):0,high:job.end_date?edge(job.end_date,true):Infinity};
}
export function wallSlot(date:Date){
    return [date.getFullYear(),date.getMonth()+1,date.getDate(),date.getHours(),date.getMinutes(),date.getSeconds()].join('-');
}
