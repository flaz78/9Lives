type MemoryParams = {liveId:string, source?:string, search?:string, before?:string};
type Read = (sql:string, params:any[])=>Promise<{rows:any[]}>;

// Classify on the server. Only normal web chats and manual Live runs expose text.
const sources = `WITH classified AS (
    SELECT id, answer_to, session_key, created_at, role, content, partial_answer, turn_state, chat_title,
        CASE
          WHEN parent_crew IS NOT NULL OR session_key ~* ':run-' THEN 'private'
          WHEN starts_with(session_key,'ui:'||live_id||':')
            OR starts_with(session_key,'ws:'||live_id||':') THEN 'chat'
          WHEN starts_with(session_key,'ws-trigger:'||live_id||':') THEN 'manual'
          WHEN starts_with(session_key,'cron:') THEN 'cron'
          WHEN starts_with(session_key,'telegram:') THEN 'telegram'
          WHEN starts_with(session_key,'whatsapp:') THEN 'whatsapp'
          ELSE 'private'
        END AS source
    FROM chat_history WHERE live_id=$1
)`;

export async function readMemory(read:Read, params:MemoryParams, active:(key:string)=>boolean){
    const {liveId,source='',search='',before}=params;
    if(typeof liveId!=='string'||!liveId||typeof search!=='string'||search.length>200||
        !['','chat','manual','cron','telegram','whatsapp','private'].includes(source)||
        (before!==undefined&&(typeof before!=='string'||!/^[1-9][0-9]{0,18}$/.test(before))))
        throw Error('Invalid memory filter');
    const summary=await read(sources+`
        SELECT source,count(*)::int AS messages,count(DISTINCT session_key)::int AS sessions,
               max(created_at) AS latest
        FROM classified GROUP BY source ORDER BY latest DESC`,[liveId]);
    const restricted=source!=='' && source!=='chat' && source!=='manual';
    // Reserved channels only expose aggregate activity per day, never message text or identifiers.
    const result=restricted ? await read(sources+`
        SELECT max(id) AS id,source,max(created_at) AS "createdAt",count(*)::int AS messages
        FROM classified WHERE source=$2
        GROUP BY source,(created_at AT TIME ZONE 'UTC')::date
        HAVING ($3::bigint IS NULL OR max(id)<$3)
        ORDER BY max(id) DESC LIMIT 31`,[liveId,source,before??null])
      : await read(sources+`, visible AS (
        SELECT id,session_key,source,role,content,
               (answer_to IS NOT NULL OR EXISTS (SELECT 1 FROM chat_history a WHERE a.answer_to=classified.id)) AS paired,partial_answer AS partial,turn_state AS status,
               created_at AS "createdAt",max(chat_title) OVER (PARTITION BY session_key) AS title
        FROM classified WHERE source IN ('chat','manual') AND ($2='' OR source=$2)
      )
      SELECT * FROM visible WHERE ($3::bigint IS NULL OR id<$3)
        AND ($4='' OR strpos(lower(concat_ws(' ',title,content,partial)),lower($4))>0)
      ORDER BY id DESC LIMIT 31`,[liveId,source,before??null,search.trim()]);
    const rows=result.rows.slice(0,30).map(({session_key,...row})=>{
        if(row.status==='pending'&&!active(session_key))row.status='interrupted';
        return row;
    });
    return {summary:summary.rows,rows,next:result.rows.length>30?String(rows[29].id):''};
}

type DeleteRequest={liveId:string,mode:'selected'|'pair'|'all',ids:string[]};
export type MemoryPlan={request:DeleteRequest,versions:string[],restricted:number};

export async function planDeletion(read:Read,request:DeleteRequest,active:(key:string)=>boolean,lock=false):Promise<MemoryPlan>{
    const {liveId,mode,ids}=request;
    if(!liveId||typeof liveId!=='string'||!['selected','pair','all'].includes(mode)||
       !Array.isArray(ids)||ids.length>500||ids.some(id=>typeof id!=='string'||!/^[1-9][0-9]{0,18}$/.test(id))||
       new Set(ids).size!==ids.length||(mode==='all'?ids.length!==0:mode==='pair'?ids.length!==1:!ids.length))
        throw Error('Invalid selection');
    // Recheck the same set under row locks at confirmation time. Pair links never rely on display order.
    const {rows}=await read(sources+`
        SELECT h.id,h.xmin::text AS version,h.session_key,c.source,
            EXISTS(SELECT 1 FROM harness_runs r WHERE r.state IN ('queued','running')
                AND r.session_hash=encode(sha256(convert_to(h.session_key,'UTF8')),'hex')) AS busy
        FROM chat_history h JOIN classified c ON c.id=h.id
        WHERE h.live_id=$1 AND ($2='all' OR h.id=ANY($3::bigint[])
           OR ($2='pair' AND (h.answer_to=ANY($3::bigint[]) OR h.id IN
              (SELECT answer_to FROM classified WHERE id=ANY($3::bigint[])))))
        ORDER BY h.id ${lock?'FOR UPDATE OF h':''}`,[liveId,mode,ids]);
    const restricted=rows.filter(r=>!['chat','manual'].includes(r.source)).length;
    if(!rows.length||(mode!=='all'&&(restricted||rows.length!==(mode==='pair'?2:ids.length)))||
       (mode==='pair'&&rows[0].session_key!==rows[1].session_key))throw Error('Invalid selection');
    if(rows.some(r=>r.busy||active(r.session_key)))throw Error('Active session');
    return {request,versions:rows.map(r=>r.id+':'+r.version),restricted};
}

// Caller supplies a single transaction. Failure must roll back both title moves and deletions.
export async function applyDeletion(read:Read,plan:MemoryPlan,active:(key:string)=>boolean){
    const checked=await planDeletion(read,plan.request,active,true);
    if(checked.versions.join(',')!==plan.versions.join(','))throw Error('Selection changed');
    const ids=checked.versions.map(v=>v.split(':')[0]);
    const {liveId}=plan.request;
    const {rows}=await read(`DELETE FROM chat_history WHERE live_id=$1 AND id=ANY($2::bigint[])
        RETURNING session_key,chat_title`,[liveId,ids]);
    if(rows.length!==ids.length)throw Error('Selection changed');
    if(plan.request.mode!=='all'){
        for(const row of rows)if(row.chat_title)await read(`UPDATE chat_history SET chat_title=$3 WHERE id=(
            SELECT min(id) FROM chat_history WHERE live_id=$1 AND session_key=$2)`,
            [liveId,row.session_key,row.chat_title]);
    }
    return [...new Set<string>(rows.map(r=>r.session_key))];
}
