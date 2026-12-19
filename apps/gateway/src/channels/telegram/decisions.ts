import type TelegramBot from 'node-telegram-bot-api';
import {decide, type Notice} from '../../runtime/approvals.js';

type Pending={chat:string,message:number,tool:string};
export const privateOwner=(msg:TelegramBot.Message, user:TelegramBot.User|undefined, ids:string[]) =>
    msg.chat.type==='private' && !!user && !user.is_bot && user.id===msg.chat.id &&
    ids.includes(String(user.id)) && !msg.forward_date && !('forward_origin' in msg) && !msg.sender_chat;

export function decisions(bot:TelegramBot,botId:string,authorized:(chat:string)=>Promise<boolean>,record=decide){
    const pending=new Map<string,Pending>();
    const scope=(chat:string)=>JSON.stringify(['telegram',botId,chat]);

    async function notify(chat:string,n:Notice){
        const sent=await bot.sendMessage(chat,
            `Autorizzare una volta ${n.tool}?\nRichiesta ${n.fingerprint} · scade entro 2 minuti.\n/approve ${n.nonce}\n/deny ${n.nonce}`,
            {reply_markup:{inline_keyboard:[[
                {text:'✅ Approva',callback_data:'9l:y:'+n.nonce},
                {text:'❌ Rifiuta',callback_data:'9l:n:'+n.nonce}
            ]]}});
        pending.set(n.nonce,{chat,message:sent.message_id,tool:n.tool});
        setTimeout(()=>pending.delete(n.nonce),120000).unref();
    }

    async function resolve(chat:string,nonce:string,approve:boolean,onlyPending:boolean,message?:number){
        const item=pending.get(nonce);
        const invalid='Richiesta scaduta, già gestita o non valida.';
        if(!item||item.chat!==chat||(message!==undefined&&message!==item.message))return invalid;
        if(!await authorized(chat))return 'Utente non autorizzato.';
        if(!await record(scope(chat),scope(chat),nonce,approve,onlyPending))
            return onlyPending?'Richiesta scaduta o ambigua. Usa il pulsante specifico.':invalid;
        pending.delete(nonce);
        const result=(approve?'Approvazione registrata per ':'Rifiuto registrato per ')+item.tool;
        await bot.editMessageText(result,{chat_id:chat,message_id:item.message,reply_markup:{inline_keyboard:[]}}).catch(()=>{});
        return result;
    }

    async function callback(q:TelegramBot.CallbackQuery){
        const match=/^9l:([yn]):([a-f0-9-]{36})$/.exec(q.data||'');
        if(!match)return;
        let text='Richiesta non valida.';
        try{
            if(q.message && privateOwner(q.message,q.from,[String(q.message.chat.id)]))
                text=await resolve(String(q.message.chat.id),match[2],match[1]==='y',false,q.message.message_id);
        }catch{text='Verifica non riuscita. Controlla lo stato prima di riprovare.';}
        await bot.answerCallbackQuery(q.id,{text}).catch(()=>{});
    }

    async function command(msg:TelegramBot.Message,canApprove:boolean){
        const text=msg.text?.trim()||'';
        if(!/^\/(approve|deny)(?:\s|@|$)/i.test(text))return false;
        const chat=String(msg.chat.id);
        const match=/^\/(approve|deny)(?:\s+([a-f0-9-]{36}))?$/.exec(text);
        let result='Usa i pulsanti del messaggio originale nella chat privata.';
        if(match && canApprove && privateOwner(msg,msg.from,[chat])){
            const choices=[...pending].filter(([,p])=>p.chat===chat);
            const nonce=match[2]||(choices.length===1?choices[0][0]:undefined);
            if(!nonce)result=choices.length?'Più richieste in attesa. Usa il pulsante specifico.':'Nessuna richiesta attiva.';
            else if(msg.message_id>(pending.get(nonce)?.message??Infinity))
                result=await resolve(chat,nonce,match[1]==='approve',!match[2],msg.reply_to_message?.message_id);
        }
        await bot.sendMessage(chat,result);
        return true;
    }
    return {notify,callback,command};
}
