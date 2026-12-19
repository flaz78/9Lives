import type { SkillDefinition } from './skillLoader.js';

type Row = {id:string,role:string,content:string};
const important = /\b(goal|must|constraint|decision|prefer\w*|pending|todo|source|fact|obiettivo|vincolo|decisione|fonte|ricorda|da fare)\b/iu;

// Upper estimate for byte-based tokenizers. No external tokenizer or provider calls.
export function estimate(value:unknown) {
    return Buffer.byteLength(JSON.stringify(value),'utf8')+16;
}

export function selectHistory(rows:Row[], budget:number, threshold=0.8) {
    if (!Number.isSafeInteger(budget) || budget<0 || !(threshold>0 && threshold<=1))
        throw Error('Context budget exhausted');
    const history = rows.filter(r=>r.role==='user' || r.role==='assistant');
    const compact = estimate(history)>budget*threshold || history.length>20;
    const available = compact ? Math.floor(budget*threshold) : budget;
    const ranking = history.map((row,index)=>({row,index,
        rank:index===0 ? 4 : important.test(row.content) ? 3 : index>=history.length-4 ? 2 : 1
    })).sort((a,b)=>b.rank-a.rank || b.index-a.index);
    let used = 0;
    const selected = [];
    for (const item of ranking) {
        const {role,content} = item.row;
        const cost = estimate({role,content})+8;
        if (used+cost>available) continue;
        used += cost;
        selected.push(item);
    }
    selected.sort((a,b)=>a.index-b.index);
    return {version:1,compact,used,ids:selected.map(x=>x.row.id),
        messages:selected.map(({row:{role,content}})=>({role,content}))};
}

export function disclose(skills:SkillDefinition[],message:string,enabled:boolean) {
    const tags = new Set(Array.from(message.matchAll(/(?:^|\s)@skill:([\w-]+)/g),m=>m[1]));
    const hits = enabled ? skills.filter(skill=>tags.has(skill.name)) : [];
    if (!hits.length) return {active:skills,catalog:''};
    return {active:hits,catalog:skills.map(s=>s.name+'@'+s.version).join(', ')};
}

export function contextLimit() {
    const capacity = Number(process.env.CONTEXT_TOKENS ?? 131072);
    const reserve = Number(process.env.OUTPUT_RESERVE ?? 4096);
    if (!Number.isSafeInteger(reserve) || reserve<=0 || !Number.isSafeInteger(capacity) || capacity<=reserve)
        throw Error('Invalid context configuration');
    return capacity-reserve;
}

export function fitRequest(system:unknown,history:Row[],turn:any[],tools:unknown[],limit:number) {
    let imageReserve = 0;
    const costed = turn.map(message => {
        if (message.role !== 'user' || !Array.isArray(message.content)) return message;
        return {...message,content:message.content.map((part:any)=>{
            if (part.type !== 'image_url') return part;
            imageReserve += 16384;
            return {type:'image_url'};
        })};
    });
    const base = estimate([system,...costed])+estimate(tools)+imageReserve+256;
    const window = selectHistory(history,limit-base,Number(process.env.COMPACT_AT ?? 0.8));
    return {...window,estimated:base+window.used,input:[system,...window.messages,...turn]};
}
