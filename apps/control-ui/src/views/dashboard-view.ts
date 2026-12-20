import { tr, LocalizedElement, locale } from '../i18n.js';
import {surface} from '../surface.js';
import {cat,type Look} from '../cats.js';
import {html,css} from 'lit';
import {customElement,state,property} from 'lit/decorators.js';
import type {WsClient} from '../wsClient.js';

type Live={id:string,name:string,ref:string,model_name:string,model_provider:string};
type Job={id:string,name:string,days:number[],enabled:boolean,invalid?:boolean,cron_expr:string,live_id:string,crew_id:string};
type Run={pending:number,live_ref:string,state:string,ms:string};
type Stats={cpu:number|null,temp:number|null,total:number,ram:number,disk:number|null,capacity:number|null};
type Snapshot={lives:Live[],jobs:Job[],zone:string,now:string};
const gib=(n:number|null)=>n===null?tr("Unavailable"):(n/1073741824).toFixed(1)+' GiB';

@customElement('dashboard-view')
export class Dashboard extends LocalizedElement {
 @property({attribute:false}) ws!:WsClient;
 @property() page='';
 @state() private data?:Snapshot;
 @state() private stats?:Stats;
 @state() private runs:Run[]=[];
 @state() private history:{createdAt:string,role:string,content:string}[]=[];
 @state() private selected='';
 @state() private filter='';
 @state() private day='';
 @state() private error='';
 @state() private busy=false;
 private version=0;

  @state() private looks=new Map<string,Look>();
  private async getLooks(){
    try{
      const rows=await this.ws.request('avatar.list',{});
      this.looks=new Map(rows.map((r:any)=>[r.live_id,r]));
    }catch{this.looks=new Map();}
  }
  static styles=[css`
 :host{display:block;max-width:1220px;margin:auto;font:14px/1.5 system-ui;color:#f2f4ff;overflow-wrap:anywhere}
 *{box-sizing:border-box}
 header,.row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
 header{margin:0 0 26px}
 h1,h2,p{margin:0}h1{font-size:clamp(28px,4vw,36px);letter-spacing:-1.4px}h2{font-size:18px;letter-spacing:-.4px}
 small,p,time{color:#a7b3cd;font-size:13px}
 label{font-size:11px;letter-spacing:2px;color:#aca3ff;font-weight:700}
 button,select,input{font:inherit;background:#1a2032;border:1px solid #343c55;border-radius:11px;color:inherit;padding:10px 15px;min-height:44px;max-width:100%;min-width:0}
 button{cursor:pointer}button:hover,button[aria-pressed=true]{border-color:#afa2ff;background:#272848}
 :focus-visible{outline:3px solid #80f4cf}
 .primary{background:#afa4ff;color:#11152b;font-weight:650}
 .grid,.week{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(245px,100%),1fr));gap:15px;margin:18px 0 30px}
 .metrics{grid-template-columns:repeat(4,minmax(0,1fr))}
 article,.panel{background:#151a29;border:1px solid #282f43;border-radius:17px;padding:20px;min-width:0}
 article b{display:block;font-size:26px;margin-top:8px;letter-spacing:-.8px}
 .panel{margin:18px 0 28px;background:linear-gradient(115deg,#191e35,#121826)}
 .avatar{display:grid;place-items:center;width:44px;height:44px;background:hsl(var(--h) 54% 26%);border:1px solid hsl(var(--h) 70% 59%);border-radius:15px;color:hsl(var(--h) 90% 85%);font-size:23px}
 strong{font-size:16px;flex:1}
 .card{display:grid;gap:18px}
 .bars{height:88px;display:flex;gap:4px;align-items:end;margin:18px 0 8px}
 .bars span{flex:1;max-width:32px;background:#a49afb;border-radius:5px 5px 1px 1px}
 [data-state=completed]{color:#73e3c1}[data-state=failed],[role=alert]{color:#ffa6ac}
 .bars [data-state=completed]{background:#68dabb}.bars [data-state=failed]{background:#fb9098}
 .week{grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}
 .week button{padding:9px 2px}
 .item{border-bottom:1px solid #30364b;padding:15px 0;white-space:pre-wrap}
 meter{width:100%;height:13px;margin-top:14px}
 @media(max-width:740px){.metrics{grid-template-columns:1fr 1fr}.grid{gap:9px}article,.panel{padding:14px}article b{font-size:21px}.week small{font-size:11px}}
 `,surface];

 protected updated(changes:Map<string,unknown>){
   if(changes.has('page')){this.data=undefined;this.stats=undefined;this.day=this.selected=this.filter='';void this.load();}
 }
 private async load(){
   const v=++this.version;
   this.busy=true;this.error='';this.history=[];
   try{
     if(this.page==='monitor'){
       const stats=await this.ws.request('system.read',{});
       if(v===this.version)this.stats=stats;
       return;
     }
     const data=await this.ws.request('dashboard.read',{calendar:this.page==='calendar'});
     if(v!==this.version)return;
     this.data=data;
     if(this.page==='home'){
       await this.getLooks();
       const rows=await this.ws.request('observatory.read',{});
       if(v===this.version)this.runs=rows;
     }
     if(this.page==='memory' && this.selected){
       const sessionKey=localStorage.getItem('9lives:chat-session:'+this.selected);
       if(!sessionKey)return;
       const rows=await this.ws.request('chat.history',{sessionKey,liveId:this.selected,limit:100});
       if(v===this.version)this.history=rows;
     }
   }catch{if(v===this.version)this.error=tr("Unavailable. Check your connection and private gateway token.");}
   finally{if(v===this.version)this.busy=false;}
 }
 private go(view:string,id=''){
   this.dispatchEvent(new CustomEvent('navigate',{detail:{view,id},bubbles:true,composed:true}));
 }
 private home(d:Snapshot){
   const rows=this.runs.slice(0,36).reverse();
   const peak=Math.max(0,...rows.map(r=>Number(r.ms)));
   return html`<div class="grid metrics">
     ${[['Lives',d.lives.length],[tr("Active jobs"),d.jobs.filter(j=>j.enabled).length],[tr("Recent runs"),this.runs.length],[tr("Completed"),this.runs.filter(r=>r.state==='completed').length]].map(([key,value])=>html`<article><small>${key}</small><b>${value}</b></article>`)}
   </div>
   <div class="panel"><div class="row"><div><h2>${tr("Run duration")}</h2><p>${this.runs.filter(r=>r.state==='running').length} ${tr("running ·")} ${this.runs.filter(r=>r.pending).length} ${tr("awaiting approval · last")} ${rows.length} ${tr("durations")}</p></div><button @click=${()=>this.go('observatory')}>${tr("Observatory ↗")}</button></div>
   ${rows.length?html`<div class="bars">${rows.map(r=>html`<span data-state=${r.state} title=${tr(r.state)+' · '+r.ms+' ms'} style=${'height:'+Math.max(4,100*Number(r.ms)/Math.max(1,peak))+'%'}></span>`)}</div>
   <div class="row"><small><span data-state="completed">● ${tr("Completed")}</span>　<span data-state="failed">● ${tr("Failed")}</span>　● ${tr("Other")}</small><small>${tr("Peak")} ${peak} ms</small></div>`:html`<p>${tr("No runs recorded yet.")}</p>`}</div>
   <div class="row"><h2>${tr("Your Lives")}</h2><button class="primary" @click=${()=>this.go('lives')}>${tr("Manage Lives ↗")}</button></div>
   <div class="grid">${d.lives.map(l=>{
     const recent=this.runs.find(r=>r.live_ref===l.ref && (r.pending||r.state==='running'||r.state==='queued'))??this.runs.find(r=>r.live_ref===l.ref);
     const state=recent?.pending?"waiting approval":recent?.state;
     return html`<article class="card"><div class="row">${cat(l.id,this.looks.get(l.id),72,state)}<strong>${l.name}</strong></div>
     <p>${l.model_provider} · ${l.model_name}</p><div class="row"><small data-state=${state||''}>${state?tr("Last ·") + " "+tr(state):tr("No recent runs")}</small><button @click=${()=>this.go('chat',l.id)}>${tr("Chat →")}</button></div></article>`;
   })}</div>`;
 }
 private calendar(d:Snapshot){
   const fmt=(at:number)=>new Date(at).toLocaleDateString(locale(),{timeZone:d.zone,day:'numeric',month:'short'});
   const parts=new Intl.DateTimeFormat('en-GB',{timeZone:d.zone}).formatToParts(new Date(d.now));
   const part=(type:string)=>Number(parts.find(p=>p.type===type)?.value);
   const date=new Date(Date.UTC(part('year'),part('month')-1,part('day')));
   return html`<p>${tr("First scheduled time per day ·")} ${d.zone} · ${tr("select a date to filter")}</p>
   <div class="week">${Array.from({length:14},(_,i)=>{
      const day=new Date(+date+i*86400000).toLocaleDateString(locale(),{timeZone:'UTC',day:'numeric',month:'short'});
      return html`<button aria-pressed=${this.day===day} @click=${()=>this.day=this.day===day?'':day}><small>${day}</small><br>${d.jobs.filter(j=>j.days.some(t=>fmt(t)===day)).length}</button>`;
   })}</div><div class="row"><h2>${this.day||tr("All jobs")}</h2><button @click=${()=>this.day=''}>${tr("All dates")}</button></div>
   ${d.jobs.filter(j=>!this.day||j.days.some(t=>fmt(t)===this.day)).map(j=>{
     const t=j.days.find(t=>!this.day||fmt(t)===this.day);
     return html`<div class="row item"><div><strong>${j.name||j.id}</strong><p>${d.lives.find(l=>l.id===j.live_id)?.name||j.crew_id} · ${j.cron_expr}</p></div>
     <time>${!j.enabled?tr("Paused"):j.invalid?tr("Invalid schedule"):t?fmt(t)+' · '+new Date(t).toLocaleTimeString(locale(),{timeZone:d.zone}):tr("No occurrence in 14 days")}</time></div>`;
   })}`;
 }
 render(){
   const d=this.data,s=this.stats;
   return html`<header><div><label>${tr("9LIVES / WORKSPACE")}</label><h1>${({home:tr("Overview"),calendar:tr("Job calendar"),memory:tr("Memory explorer"),monitor:tr("System monitor")} as Record<string,string>)[this.page]}</h1></div>
   <button @click=${()=>this.load()} ?disabled=${this.busy}>${this.busy?tr("Loading…"):tr("↻ Refresh")}</button></header>
   ${this.error?html`<p role="alert">${this.error}</p>`:this.page==='monitor'?s?html`<p>${tr("Gateway environment · system counters visible inside the container")}</p><div class="grid">
   ${[['CPU',s.cpu===null?tr("Unavailable"):s.cpu+'%',s.cpu],[tr("Memory used"),gib(s.ram)+' / '+gib(s.total),100*s.ram/s.total],[tr("Thermal zone 0"),s.temp===null?tr("Unavailable"):s.temp+' °C',null],[tr("Workspace free"),gib(s.disk),s.capacity&&s.disk!==null?100*s.disk/s.capacity:null]].map(([name,value,n])=>html`<article><small>${name}</small><b>${value}</b>${typeof n==='number'?html`<meter aria-label=${name} max="100" value=${n}></meter>`:''}</article>`)}</div>`:'':!d?'':this.page==='home'?this.home(d):this.page==='calendar'?this.calendar(d):html`
   <p>${tr("Current browser session · up to 100 messages · read only")}</p><div class="row panel">
   <select aria-label="${tr("Choose Live")}" @change=${(e:Event)=>{this.selected=(e.target as HTMLSelectElement).value;this.filter='';void this.load();}}><option value="">${tr("Choose Live")}</option>${d.lives.map(l=>html`<option value=${l.id}>${l.name}</option>`)}</select>
   <input type="search" placeholder="${tr("Search messages")}" .value=${this.filter} @input=${(e:Event)=>this.filter=(e.target as HTMLInputElement).value}></div>
   ${this.selected&&!this.busy&&!this.history.length?tr("No messages in this session."):''}
   ${this.history.filter(m=>m.content.toLowerCase().includes(this.filter.toLowerCase())).map(m=>html`<div class="item"><small>${m.role} · ${new Date(m.createdAt).toLocaleString(locale())}</small><div>${m.content}</div></div>`)}`}`;
 }
}
