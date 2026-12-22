import type { SkillDefinition } from './skillLoader.js';

export type HistoryRow = {id:string,role:string,content:string,answer_to?:string|null};

export const turnPolicy = [
    'Answer all and only the requests in the current user message.',
    'Earlier turns are reference material. Use relevant facts, preferences and prior answers to resolve follow-ups.',
    'When the topic changes, leave unrelated material out. Never resume or repeat a previous task or tool action unless the current message asks for it.',
    'If a follow-up is ambiguous, ask for clarification instead of answering several past questions.'
].join(' ');

const past = '[Past question — reference only] ';

const important = /\b(goal|must|constraint|decision|prefer\w*|pending|todo|source|fact|obiettivo|vincolo|decisione|fonte|ricorda|da fare)\b/iu;

// Upper estimate for byte-based tokenizers. No external tokenizer or provider calls.
export function estimate(value:unknown) {
    return Buffer.byteLength(JSON.stringify(value),'utf8')+16;
}

export function selectHistory(rows:HistoryRow[], budget:number, threshold=0.8) {
    if (!Number.isSafeInteger(budget) || budget<0 || !(threshold>0 && threshold<=1))
        throw Error('Context budget exhausted');
    const history = rows.filter(r=>r.role==='user' || r.role==='assistant');
    const compact = estimate(history)>budget*threshold || history.length>20;
    const available = compact ? Math.floor(budget*threshold) : budget;
    // Live answers have a permanent link. Crew history is written in adjacent pairs.
    // Allocate each pair as a unit so compaction never reopens an old question.
    const groups = [];
    for(let i=0;i<history.length;i++){
        const row=history[i], next=history[i+1];
        const paired=row.role==='user' && next?.role==='assistant' &&
            (next.answer_to===undefined || next.answer_to===row.id);
        if(!paired && row.answer_to!==undefined)continue;
        const items=[{row,index:i}];
        if(paired)items.push({row:next,index:++i});
        const rank=i>=history.length-4 ? 4 : items.some(x=>important.test(x.row.content)) ? 3 : i<=1 ? 2 : 1;
        groups.push({items,rank,index:i});
    }
    groups.sort((a,b)=>b.rank-a.rank || b.index-a.index);
    let used = 0;
    const selected = [];
    for (const {items} of groups) {
        const cost=items.reduce((total,{row:{role,content}})=>total+estimate({
            role,content:role==='user'?past+content:content
        })+8,0);
        if (used+cost>available) continue;
        used += cost;
        selected.push(...items);
    }
    selected.sort((a,b)=>a.index-b.index);
    return {version:1,compact,used,ids:selected.map(x=>x.row.id),
        messages:selected.map(({row:{role,content}})=>({role,content:role==='user'?past+content:content}))};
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

export function fitRequest(system:unknown,history:HistoryRow[],turn:any[],tools:unknown[],limit:number) {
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
