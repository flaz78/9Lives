import { tr, LocalizedElement, locale } from '../i18n.js';
import {surface} from '../surface.js';
import { html, css } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { WsClient } from '../wsClient.js';

type Run = {
  successor?:string; id:string; turn_id:string; runtime_engine:string; provider:string; live_ref:string; crew_ref?:string;
  created_at:string; state:string; phase:string; failures:string; ms:string; calls:number;
  pending:number; measured_tokens:number|null; estimated:number; budget:number; requests:number;
};
type Details = {
  events:Array<{seq:string,recorded_at:string,state:string,phase:string,tool?:string}>;
  approvals:Array<{tool:string,status:string,requested_at:string}>;
  receipt?:string;
};
const clock = (at:string)=>new Date(at).toLocaleTimeString(locale());

@customElement('observatory-view')
export class Observatory extends LocalizedElement {
  @property({attribute:false}) ws!:WsClient;
  @state() private runs:Run[]=[];
  @state() private current='';
  @state() private detail?:Details;
  @state() private filter='';
  @state() private engine='';
  @state() private error='';
  @state() private loading=false;
  private generation=0;
  @state() private archived=false;
  @state() private busy=false;
  @state() private notice='';

  private async manage(run:Run,action:string){
    if(this.busy) return;
    const original=this.ws.originals.get(run.id);
    const question:Record<string,string>={
      resume:tr("Riprendere nella stessa chat? Il modello elaborerà di nuovo la richiesta."),
      retry:tr("Avviare una nuova esecuzione nella stessa chat? Potrebbero esserci nuovi costi."),
      cancel:tr("Chiudere definitivamente questa esecuzione sospesa?")
    };
    if(question[action] && !confirm(question[action])) return;
    this.busy=true;
    this.notice='';
    try{
      const result=await this.ws.request('observatory.manage',{id:run.id,action,
        original:['resume','retry'].includes(action)?original:undefined});
      if(!result.accepted) throw Error();
      if(result.next && original){
        this.ws.remember(result.next,original);
        this.current=result.next;
        this.filter='';
        this.engine='';
      }
      this.notice=result.next?tr("Esecuzione avviata. Troverai la risposta nella chat originale."):tr("Operazione completata.");
      await this.load();
    }catch{this.notice=tr("Operazione non confermata. Aggiorna la lista prima di riprovare.");}
    finally{this.busy=false;}
  }

  private actions(r:Run){
    const paused=r.state==='paused';
    const ambiguous=r.phase==='ambiguous';
    const safe=!r.successor && !r.calls && !r.pending && r.runtime_engine==='native' && !r.crew_ref &&
      this.ws.originals.has(r.id) && Date.now()-Date.parse(r.created_at)<30*86400000;
    const button=(action:string,label:string,enabled=true)=>html`<button ?disabled=${this.busy||!enabled}
      @click=${()=>this.manage(r,action)}>${label}</button>`;
    if(ambiguous) return html`<p>${tr("Un’azione esterna potrebbe essere già avvenuta. Verifica l’esito prima di ripeterla. La sessione resta protetta.")}</p>`;
    if(['queued','running'].includes(r.state)) return;
    return html`
      ${paused?html`<p>${tr("Il gateway ha perso il segnale di attività. Può succedere durante un riavvio o un blocco del processo.")}</p>`:''}
      ${r.successor?html`<p>${tr("Esecuzione successiva")} <code>${r.successor}</code></p>`:''}
      ${!safe && !r.successor && (paused||r.state==='failed')?html`<p>${tr("Ripresa disponibile solo per richieste web di testo in questa scheda, senza azioni già avviate, entro 30 giorni.")}</p>`:''}
      <div class="controls">
        ${this.archived?button('restore',tr("Ripristina")):html`
          ${paused&&!r.successor?button('resume',tr("Riprendi"),safe):''}
          ${(paused||r.state==='failed')&&!r.successor?button('retry',tr("Riprova"),safe):''}
          ${paused&&!r.successor?button('cancel',tr("Annulla")):''}
          ${button('archive',tr("Archivia"))}`}
      </div>`;
  }

  static styles=[css`
    :host{display:block;color:#edeef8;max-width:1220px;margin:auto;font:14px/1.5 system-ui}
    *{box-sizing:border-box}
    header,.controls,.line{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
    h1{font-size:clamp(23px,3vw,32px);letter-spacing:-.04em;margin:0}
    h2{margin:0 0 10px;font-size:17px}
    h3{margin:20px 0 8px;font-size:13px;color:#c1c6dc}
    button,input,select{font:inherit;background:#191c30;color:inherit;border:1px solid #383e58;border-radius:9px;padding:10px 14px;min-height:44px;min-width:0;max-width:100%}
    button{cursor:pointer}button:hover,button[aria-pressed=true]{background:#252441;border-color:#a199ff}
    :focus-visible{outline:3px solid #93f4d0;outline-offset:2px}
    .controls{justify-content:flex-start;margin:22px 0}
    input{flex:1}
    .layout{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:20px;align-items:start}
    .runs{display:grid;gap:8px;max-height:68vh;overflow:auto;padding:4px}
    .runs button{text-align:left;display:grid;gap:7px;width:100%}
    .runs button[aria-pressed=true]{box-shadow:inset 4px 0 #afa3ff}
    small,time,code{font-size:12px;color:#b8bed7;overflow-wrap:anywhere}
    .badge{color:#d2caff;font-size:13px;font-weight:600}
    [data-state=completed]{color:#79e3bc}[data-state=failed],[role=alert]{color:#ffacb0}
    [data-state=paused]{color:#ffda8b}
    article{border:1px solid #333952;background:#15182a;border-radius:14px;padding:20px;overflow-wrap:anywhere}
    dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(98px,1fr));gap:12px}
    dt{color:#b8bed7;font-size:12px}dd{margin:3px 0;font-weight:600}
    ol{list-style:none;margin:0;padding:0 0 0 6px}
    li{border-left:1px solid #4d5473;padding:0 0 14px 18px;position:relative}
    li:before{content:'';position:absolute;left:-5px;top:6px;border-radius:50%;width:9px;height:9px;background:#a79aff}
    li:last-child{border-color:transparent;padding-bottom:0}
    @media(max-width:760px){.layout{grid-template-columns:minmax(0,1fr)}.runs{max-height:32vh}input{flex-basis:100%}article{padding:14px}}
  `,surface];

  firstUpdated(){void this.load();}
  private async load(id?:string) {
    const generation=++this.generation;
    this.loading=true;
    this.error='';
    try {
      if (!id) {
        const rows=await this.ws.request('observatory.read',{archived:this.archived});
        if (generation!==this.generation) return;
        this.runs=rows;
        id=this.visible.find(x=>x.id===this.current)?.id ?? this.visible[0]?.id;
      }
      this.current=id ?? '';
      this.detail=undefined;
      if (id) {
        const data=await this.ws.request('observatory.read',{id});
        if (generation===this.generation) this.detail=data;
      }
    } catch {
      if (generation===this.generation) this.error=tr("Unable to load runs. Check the connection and private gateway token.");
    } finally { if (generation===this.generation) this.loading=false; }
  }

  private get visible(){
    return this.runs.filter(r=>(!this.engine || r.provider===this.engine) &&
      [r.id,r.live_ref,r.crew_ref,r.state,r.provider,r.failures,r.phase].join(' ').toLowerCase().includes(this.filter.toLowerCase()));
  }

  render(){
    const rows=this.visible;
    const run=rows.find(x=>x.id===this.current);
    const d=this.detail;
    return html`
      <header><div><h1>${tr("Observatory")}</h1><small>${tr("Recent runs · latest 100")}</small></div>
        <button @click=${()=>this.load()} ?disabled=${this.loading}>${tr("Refresh")}</button></header>
      <div class="controls">
        <button ?disabled=${this.busy} @click=${()=>{this.archived=!this.archived;this.notice='';this.load();}}>${this.archived?tr("Torna alle esecuzioni"):tr("Archivio")}</button>
        <input .value=${this.filter} type="search" aria-label="${tr("Filter runs")}" placeholder="${tr("State, provider, run or Live ID")}" @input=${(e:Event)=>this.filter=(e.target as HTMLInputElement).value}>
        <select .value=${this.engine} aria-label="${tr("Provider")}" @change=${(e:Event)=>this.engine=(e.target as HTMLSelectElement).value}>
          <option value="">${tr("Tutti i provider")}</option>${[...new Set(this.runs.map(r=>r.provider).filter(Boolean))].map(p=>html`<option value=${p}>${p}</option>`)}
        </select><small role="status">${this.loading?tr("Loading…"):rows.length+" " + tr("runs")}</small>
      </div>
      <div role="status">${this.notice}</div>
      ${this.error?html`<p role="alert">${this.error}</p>`:''}
      <div class="bars" style="display:flex;gap:4px;margin:12px 0;align-items:end;height:50px" aria-label="${tr("Filtered run durations")}">
        ${rows.slice(0,40).reverse().map(r=>html`<button data-state=${r.state} title=${tr(r.state)+' · '+r.ms+' ms'} aria-label=${tr("Inspect") + " "+r.id} @click=${()=>this.load(r.id)}
          style=${'min-height:6px;padding:0;flex:1;max-width:32px;border:none;background:'+(r.state==='completed'?'#69dcb9':r.state==='failed'?'#fa969c':'#a79efc')+';height:'+Math.max(10,100*Number(r.ms)/Math.max(1,...rows.map(x=>Number(x.ms))))+'%'}></button>`)}
      </div>
      <div class="layout"><div class="runs">
        ${rows.map(r=>html`<button aria-pressed=${r.id===this.current} @click=${()=>this.load(r.id)}>
          <div class="line"><strong>9Lives · ${r.provider ?? tr("N/A")}</strong>
          <span class="badge" data-state=${r.state}>${r.pending?tr("Awaiting approval"):tr(r.state)}</span></div>
          <div class="line"><code>${r.id.slice(0,8)} · Live ${r.live_ref ?? tr("N/A")}</code>
          <time>${clock(r.created_at)} · ${r.ms} ms</time></div>
        </button>`)}
        ${!rows.length && !this.loading && !this.error ? tr("No matching runs.") : ''}
      </div>
      ${run && d ? html`<article>
        <header><h2>${tr("Run details")}</h2><button @click=${()=>this.load(run.id)}>${tr("Replay events")}</button></header>
        <code>${run.id}</code><br><small>${tr("Turn")} ${run.turn_id}</small>
        ${run.crew_ref?html`<p>${tr("Crew")} ${run.crew_ref}</p>`:''}
        <dl>${[[tr("Latency"),run.ms+' ms'],[tr("Tokens"),run.measured_tokens ?? tr("N/A")],[tr("Cost"),tr("N/A")],[tr("Requests"),run.requests],[tr("Tool calls"),run.calls],
          [tr("Reserved / budget"),run.budget?run.estimated+' / '+run.budget:tr("N/A")]].map(([key,val])=>html`<div><dt>${key}</dt><dd>${val}</dd></div>`)}</dl>
        ${run.failures?html`<p role="alert">${tr("Stopped ·")} ${run.failures}</p>`:''}
        ${this.actions(run)}
        <h3>${tr("Timeline")}</h3><ol>${d.events.map(e=>html`<li><div class="line"><span>${e.seq} · ${tr(e.state)} / ${e.phase}</span>
          <time>${clock(e.recorded_at)}</time></div>${e.tool??''}</li>`)}</ol>
        <h3>${tr("Approvals")}</h3>${d.approvals.length?d.approvals.map(a=>html`<div class="line">${a.tool} · ${a.status}<time>${clock(a.requested_at)}</time></div>`):tr("None")}
        <h3>${tr("Artifacts")}</h3>${d.receipt?tr("ACP receipt ·") + " "+d.receipt:tr("None recorded")}
      </article>`:rows.length && !this.loading?tr("Select a run."):''}
      </div>`;
  }
}
