import type OpenAI from 'openai';

export async function streamed(chunks:AsyncIterable<OpenAI.Chat.Completions.ChatCompletionChunk>,
    delta?:(text:string)=>void) {
    const calls = new Map<number,{id:string,type:'function',function:{name:string,arguments:string}}>();
    let content='', ended=false, tokens:number|undefined;
    for await (const chunk of chunks) {
        if (chunk.usage) tokens=chunk.usage.total_tokens;
        const choice=chunk.choices[0];
        if (!choice) continue;
        if (ended || choice.index!==0) throw Error('Unexpected stream sequence');
        const part=choice.delta;
        if (part.content) { content+=part.content; delta?.(part.content); }
        for (const fragment of part.tool_calls ?? []) {
            const item = calls.get(fragment.index) ?? {id:'',type:'function',function:{name:'',arguments:''}};
            item.id+=fragment.id ?? '';
            item.function.name+=fragment.function?.name ?? '';
            item.function.arguments+=fragment.function?.arguments ?? '';
            calls.set(fragment.index,item);
        }
        if (choice.finish_reason) {
            if (choice.finish_reason !== (calls.size ? 'tool_calls':'stop')) throw Error('Incomplete generation');
            ended=true;
        }
    }
    if (!ended || [...calls.values()].some(c=>!c.id || !c.function.name)) throw Error('Incomplete stream');
    return {tokens,message:{role:'assistant' as const,content:content || null,
        tool_calls:calls.size ? [...calls.values()] : undefined}};
}
