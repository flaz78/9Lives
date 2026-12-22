import { tr, LocalizedElement } from '../i18n.js';
import {surface} from '../surface.js';
import {cat,type Look} from '../cats.js';
import { newUuid } from '../newUuid.js';
// Copyright (c) 2026 Flavio Cerato
import { html, css } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { iconStyles } from '../icons.js';

interface PendingFile {
  name: string;
  type: string;
  size: number;
  dataUrl: string;
}

@customElement('chat-view')
export class ChatView extends LocalizedElement {
  @property({ type: Object }) ws: any;
  @state() private messages: Array<{ role: string, text: string, status?:string, partial?:string, sessionKey?: string, attachments?: PendingFile[] }> = [];
  @state() private userInput = '';
  @state() private lives: any[] = [];
  @property() initialLive='';
  @state() private selectedLiveId = '';

  @state() private loading = false;
  @state() private pendingFiles: PendingFile[] = [];
  private sessionKeys = new Map<string, string>();

  @state() private looks=new Map<string,Look>();
  private async getLooks(){
    try{
      const rows=await this.ws.request('avatar.list',{});
      this.looks=new Map(rows.map((r:any)=>[r.live_id,r]));
    }catch{this.looks=new Map();}
  }
  static styles = [iconStyles, css`
    :host { display: flex; flex-direction: column; height: 100%; gap: 1rem; }

    .interrupted{display:grid;gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid currentColor}
    .workspace{display:flex;flex:1;min-height:0;gap:14px}
    .history{background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:16px;
      padding:10px;width:clamp(258px,24vw,310px);flex:none;overflow:hidden}
    aside.history,dialog.history[open]{display:flex;flex-direction:column}
    dialog.history{margin:0;width:min(90vw,360px);height:100dvh;max-height:100dvh;max-width:100%;
      padding-top:max(12px,env(safe-area-inset-top));padding-bottom:max(12px,env(safe-area-inset-bottom));border-radius:0 16px 16px 0}
    dialog::backdrop{background:#060a18aa}
    .history header,.thread{display:flex;align-items:center;gap:2px}
    .history header{justify-content:space-between;padding-left:9px;margin-bottom:8px}
    .threads{overflow-y:auto;overscroll-behavior:contain;margin-top:8px}
    .thread{border-radius:12px;margin:3px 0}
    .thread.active{background:#818cf833;box-shadow:inset 3px 0 #928aff}
    .history .thread button,.history header button{background:transparent!important;color:var(--ink);border:0;
      border-radius:10px;min-width:44px;padding:0;font-size:18px}
    .history button:hover{background:#8888bc26!important}
    .history .thread button:first-child{flex:1;min-width:0;text-align:left;padding:9px 10px;font-size:14px}
    .thread span,.thread small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .thread small{font-size:11px;margin-top:4px}
    .history .new{width:100%;flex:none}
    .toggle{display:inline-flex;align-items:center;gap:7px}
    .header { flex-wrap:wrap;display: flex; align-items: center; gap: 1rem; }
    select {
      background: #1e1e2e;
      border: 1px solid #2a2a4a;
      border-radius: 6px;
      color: #eee;
      padding: 0.5rem;
      font-size: 0.9rem;
      outline: none;
    }

    .chat-container {
      flex: 1;
      display: flex;
      flex-direction: column;
      background: #1a1a2e;
      border: 1px solid #2a2a4a;
      border-radius: 12px;
      overflow: hidden;
    }

    .messages {
      flex: 1;
      overflow-y: auto;
      padding: 1.5rem;
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }

    .message {
      max-width: 80%;
      padding: 0.75rem 1rem;
      border-radius: 12px;
      font-size: 0.95rem;
      line-height: 1.5;
      white-space: pre-wrap;
    }

    .user {
      align-self: flex-end;
      background: #6366f1;
      color: #fff;
      border-bottom-right-radius: 2px;
    }

    .assistant {
      align-self: flex-start;
      background: #2a2a4a;
      color: #eee;
      border-bottom-left-radius: 2px;
    }

    .msg-attachments {
      display: flex;
      gap: 0.5rem;
      margin-top: 0.5rem;
      flex-wrap: wrap;
    }
    .msg-attachments img {
      max-width: 200px;
      max-height: 150px;
      border-radius: 8px;
      border: 1px solid rgba(255,255,255,0.15);
    }
    .msg-attachment-file {
      display: flex;
      align-items: center;
      gap: 0.3rem;
      background: rgba(255,255,255,0.1);
      border-radius: 6px;
      padding: 0.3rem 0.6rem;
      font-size: 0.8rem;
      color: #ccc;
    }

    .input-area {
      padding: 1rem;
      background: #13132a;
      border-top: 1px solid #2a2a4a;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }

    .input-row {
      display: flex;
      gap: 0.75rem;
      align-items: center;
    }

    input[type="text"] {
      flex: 1;
      background: #0d0d17;
      border: 1px solid #333;
      border-radius: 8px;
      color: #fff;
      padding: 0.75rem 1rem;
      font-size: 0.95rem;
      outline: none;
    }
    input[type="text"]:focus { border-color: #6366f1; }

    input[type="file"] { display: none; }

    .btn-attach {
      background: #2a2a4a;
      border: 1px solid #3a3a5a;
      border-radius: 8px;
      color: #ccc;
      padding: 0.65rem 0.75rem;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 0.3rem;
      font-size: 0.85rem;
      transition: background 0.2s;
    }
    .btn-attach:hover { background: #3a3a5a; color: #fff; }

    .btn-send {
      background: #6366f1;
      border: none;
      border-radius: 8px;
      color: #fff;
      padding: 0.75rem 1.25rem;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-send:disabled { opacity: 0.5; }

    button.secondary {
      background: #2a2a4a;
      border: 1px solid #3a3a5a;
      border-radius: 8px;
      color: #fff;
      padding: 0.75rem 1.25rem;
      font-weight: 600;
      cursor: pointer;
    }

    .pending-files {
      display: flex;
      gap: 0.5rem;
      flex-wrap: wrap;
      padding: 0 0.25rem;
    }
    .pending-file {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      background: #2a2a4a;
      border: 1px solid #3a3a5a;
      border-radius: 8px;
      padding: 0.3rem 0.5rem 0.3rem 0.3rem;
      font-size: 0.8rem;
      color: #ccc;
    }
    .pending-file img {
      width: 32px;
      height: 32px;
      border-radius: 4px;
      object-fit: cover;
    }
    .pending-file .file-icon {
      width: 32px;
      height: 32px;
      border-radius: 4px;
      background: #3a3a5a;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 0.7rem;
      color: #999;
    }
    .pending-file .remove-file {
      cursor: pointer;
      color: #f87171;
      font-size: 1rem;
      line-height: 1;
      padding: 0 0.2rem;
    }
    .pending-file .remove-file:hover { color: #ff4444; }
    .chat-container{background:linear-gradient(155deg,#171c30,#101421);border-radius:20px;min-height:0}
    .header{flex-wrap:wrap;gap:8px}.header select{flex:1;min-width:100px;max-width:100%}
    .message{overflow-wrap:anywhere;line-height:1.55;border-radius:17px}
    .message.user{background:#5043ad}
    .input-area{background:#151928}
    .input-row input{min-width:0}
    .input-row button{min-height:44px}
    .input-row .btn-send{background:#b4aaff;color:#171731}
    .empty{margin:auto;text-align:center;color:#b8c5de}
    .empty b{display:block;color:white;font-size:24px;margin:12px}
    @media(max-width:600px){.messages,.input-area{padding:10px}.header label{display:none}.message{max-width:94%}}
  `,surface];

  async firstUpdated() {
    void this.getLooks();
    await this.loadLives();
    void this.ws.request('crew.list').then((rows:any[])=>this.crews=rows).catch(()=>{});
    if(this.isConnected)this.ws.on('run.started',this.started);

    if(!this.isConnected)return;
    this.ws.on('chat.delta', this.onDelta);

    this.ws.on('memory.changed',this.memoryChanged);
    this.ws.on('chat.final',this.onFinal);
    this.ws.on('chat.error',this.onError);
    if (this.selectedLiveId) {
      await this.loadHistory(this.selectedLiveId);
    }
  }

  private onDelta=(data:any)=>{if(data.sessionKey===this.sessionKeys.get(this.selectedLiveId))this.handleDelta(data);};
  @state() private run='';
  @state() private crews:{id:string,name:string}[]=[];
  @state() private operations:string[]=[];
  private async inspect(){
    try{
      const id=this.run;
      const result=await this.ws.request('observatory.read',{id});
      if(this.run===id)this.operations=result.events.map((e:any)=>[e.seq,e.state,e.phase,e.tool].filter(Boolean).join(' · '));
    }catch{this.operations=[tr("Run details unavailable")];}
  }
  private ticket='';
  private requestId='';
  private started=(data:any)=>{if(data.requestId===this.requestId)this.run=data.id;};
  private async stop(){
    try{
      const r=await this.ws.request('run.cancel',{id:this.run,ticket:this.ticket});
      if(!r.accepted)this.run='';
    }catch{this.run='';}
  }
  private memoryChanged=({liveId}:{liveId:string})=>{
    if(liveId!==this.selectedLiveId)return;
    if(this.loading)void this.refreshSessions();
    else void this.loadHistory(liveId);
  };
  private onFinal=(data:any)=>{
    if(data.sessionKey!==this.sessionKeys.get(this.selectedLiveId)){
      void this.refreshSessions();
      return;
    }
    this.loading=false;
    this.recovering=false;
    void this.loadHistory(this.selectedLiveId);
  };
  private onError=(data:any)=>{
    if(data.sessionKey!==this.sessionKeys.get(this.selectedLiveId)){void this.refreshSessions();return;}
    this.loading=false;
    this.recovering=false;
    void this.loadHistory(this.selectedLiveId);
  };
  disconnectedCallback(){
    clearTimeout(this.poll);
    this.narrow.removeEventListener('change',this.resizeHistory);
    super.disconnectedCallback();
    this.ws.off('run.started',this.started);
    this.ws.off('chat.delta',this.onDelta);
    this.ws.off('memory.changed',this.memoryChanged);
    this.ws.off('chat.final',this.onFinal);
    this.ws.off('chat.error',this.onError);
  }

  async loadLives() {
    try {
      this.lives = await this.ws.request('live.list');
      if (this.lives.length > 0) {
        this.selectedLiveId = this.lives.find(l=>l.id===(this.initialLive||localStorage.getItem('9lives:last-live')))?.id || this.lives[0].id;
      }
    } catch (e) {
      console.error(e);
    }
  }

  private getSessionKey(liveId: string) {
    let sessionKey = this.sessionKeys.get(liveId);
    if (!sessionKey) {
      const storageKey = `9lives:chat-session:${liveId}`;
      sessionKey = localStorage.getItem(storageKey) || `ui:${liveId}:${newUuid()}`;
      localStorage.setItem(storageKey, sessionKey);
      this.sessionKeys.set(liveId, sessionKey);
    }
    return sessionKey;
  }

  @state() private sessions:{sessionKey:string,title:string,updated:string,status?:string}[]=[];
  private narrow=matchMedia('(max-width:980px)');
  @state() private mobile=this.narrow.matches;
  @state() private historyOpen=!this.mobile && localStorage.getItem('9lives:sidebar')!=='closed';
  private resizeHistory=()=>{
    this.shadowRoot?.querySelector('dialog')?.close();
    this.mobile=this.narrow.matches;
    this.historyOpen=!this.mobile && localStorage.getItem('9lives:sidebar')!=='closed';
  };
  connectedCallback(){
    super.connectedCallback();
    this.narrow.addEventListener('change',this.resizeHistory);
  }
  private toggleHistory(){
    this.historyOpen=!this.historyOpen;
    if(this.historyOpen)void this.refreshSessions();
    if(!this.mobile){
      localStorage.setItem('9lives:sidebar',this.historyOpen?'open':'closed');
      return;
    }
    const drawer=this.shadowRoot?.querySelector('dialog');
    if(this.historyOpen)drawer?.showModal();
    else drawer?.close();
  }
  @state() private historyError='';
  private revision=0;
  private async refreshSessions(){
    const liveId=this.selectedLiveId,revision=++this.revision;
    this.historyError='';
    try{
      const rows=await this.ws.request('chat.sessions',{liveId});
      if(revision===this.revision)this.sessions=rows;
    }catch{if(revision===this.revision)this.historyError='Storico non disponibile';}
  }
  private selectSession(key=''){
    if(this.loading)return;
    const id=this.selectedLiveId;
    key=key||`ui:${id}:${newUuid()}`;
    localStorage.setItem('9lives:chat-session:'+id,key);
    this.sessionKeys.set(id,key);
    this.messages=[];this.pendingFiles=[];this.userInput='';this.run='';this.operations=[];
    if(this.mobile&&this.historyOpen)this.toggleHistory();
    void this.loadHistory(id);
  }
  private async manage(key:string,old:string,remove=false){
    const liveId=this.selectedLiveId;
    if(this.loading)return;
    const title=remove?'':prompt('Titolo della chat',old)?.trim();
    if(remove?!confirm('Eliminare definitivamente «'+old+'»?'):!title)return;
    if(title&&title.length>100){alert('Massimo 100 caratteri');return;}
    try{
      if(!await this.ws.request(remove?'chat.clear':'chat.rename',{liveId,sessionKey:key,title}))throw Error();
      if(liveId!==this.selectedLiveId)return;
      if(remove&&key===this.sessionKeys.get(liveId))this.selectSession();
      else await this.refreshSessions();
    }catch{this.historyError='Operazione non riuscita';}
  }
  private poll=0;
  @state() private recovering=false;
  @state() private historyCursor='';
  private async loadHistory(liveId: string, before='') {
    clearTimeout(this.poll);
    if(!before)this.historyCursor='';
    localStorage.setItem('9lives:last-live',liveId);
    void this.refreshSessions();
    const sessionKey = this.getSessionKey(liveId);
    try {
      if(!before){
        const busy=await this.ws.request('chat.active',{liveId,sessionKey});
        if(!this.isConnected||this.selectedLiveId!==liveId||this.sessionKeys.get(liveId)!==sessionKey||this.loading)return;
        this.recovering=busy;
        if(busy)this.poll=window.setTimeout(()=>this.loadHistory(liveId),3000);
      }
      const history = await this.ws.request('chat.history', {
        before:before||undefined,
        liveId,
        sessionKey,
        limit: 50
      });
      if(this.selectedLiveId!==liveId || this.sessionKeys.get(liveId)!==sessionKey || this.loading)return;
      this.historyCursor=history.length===50?history[0].id:'';
      const page = (history || []).map((item: any) => ({
        role: item.role,
        text: item.content,status:item.status,partial:item.partial,
        sessionKey: item.sessionKey
      }));
      this.messages=before?[...page,...this.messages]:page;
    } catch (e) {
      console.error(e);
      if(this.selectedLiveId===liveId && this.sessionKeys.get(liveId)===sessionKey)this.historyError='Impossibile caricare i messaggi';
    }
  }

  private async onLiveChange(e: Event) {
    const target = e.target as HTMLSelectElement;
    this.selectedLiveId = target.value;this.sessions=[];this.userInput='';
    this.run='';this.operations=[];this.pendingFiles=[];this.messages=[];
    this.loading = false;
    await this.loadHistory(this.selectedLiveId);
  }

  handleDelta(data: any) {
    const { sessionKey, delta } = data;
    const lastMsg = this.messages[this.messages.length - 1];

    if (lastMsg && lastMsg.role === 'assistant' && lastMsg.sessionKey === sessionKey) {
      lastMsg.text += delta;
      this.requestUpdate();
    } else {
      this.messages = [...this.messages, { role: 'assistant', text: delta, sessionKey }];
    }

    // Auto-scroll
    setTimeout(() => {
      const el = this.shadowRoot?.querySelector('.messages');
      if (el) el.scrollTop = el.scrollHeight;
    }, 0);
  }

  private onFileSelect(e: Event) {
    const input = e.target as HTMLInputElement;
    const files = input.files;
    if (!files || files.length === 0) return;

    if(this.pendingFiles.length+files.length>5){alert(tr("Max 5 allegati"));input.value='';return;}
    for (const file of Array.from(files)) {
      // Max 10MB per file
      if (file.size > 10 * 1024 * 1024) {
        alert(`File "${file.name}" exceeds the 10MB limit`);
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        this.pendingFiles = [...this.pendingFiles, {
          name: file.name,
          type: file.type,
          size: file.size,
          dataUrl: reader.result as string
        }];
      };
      reader.readAsDataURL(file);
    }
    // Reset input
    input.value = '';
  }

  private removePendingFile(index: number) {
    this.pendingFiles = this.pendingFiles.filter((_, i) => i !== index);
  }

  private triggerFileInput() {
    const input = this.shadowRoot?.querySelector('#file-input') as HTMLInputElement;
    if (input) input.click();
  }

  private formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)}KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
  }

  private codeActions(text:string){
    const blocks=Array.from(text.matchAll(/^```(html|python|py)[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/gim));
    if(!blocks.length && /^\s*<(?:!doctype html|html\b)/i.test(text))return this.actions('html',text);
    return blocks.map(([,lang,code])=>this.actions(lang.toLowerCase(),code));
  }
  private actions(lang:string,code:string){
    const page=lang==='html';
    const name=page?'index.html':'main.py';
    const save=()=>{
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([code],{type:'application/octet-stream'}));
      a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    };
    const run=async(e:Event)=>{
      const button=e.currentTarget as HTMLButtonElement;
      const result=button.nextElementSibling!;
      button.disabled=true;result.textContent='Esecuzione…';
      try{result.textContent=await this.ws.request('coding.python',{code});}
      catch{result.textContent='Sandbox occupata o non disponibile. Verifica il servizio coding e il limite di 64 KiB.';}
      finally{button.disabled=false;}
    };
    return html`<div><button class="secondary" @click=${save}>Scarica ${name}</button>
      ${page?'':html`<button class="secondary" @click=${run}>Esegui in Python</button><pre style="white-space:pre-wrap" role="status"></pre>`}</div>`;
  }

  private historyPanel(){
    return html`<header><strong>Conversazioni</strong>
      <button class="secondary" aria-label="Chiudi storico" @click=${this.toggleHistory}>×</button></header>
      <button class="secondary new" ?disabled=${this.loading||!this.selectedLiveId} @click=${()=>this.selectSession()}>＋ Nuova chat</button>
      <div class="threads">
        ${!this.sessions.length?'Nessuna conversazione salvata':''}
        ${this.sessions.map(s=>html`<div class="thread ${s.sessionKey===this.sessionKeys.get(this.selectedLiveId)?'active':''}">
          <button class="secondary" ?disabled=${this.loading} title=${s.title} aria-current=${s.sessionKey===this.sessionKeys.get(this.selectedLiveId)} @click=${()=>this.selectSession(s.sessionKey)}><span>${s.title}</span>
          <small>${s.status==='pending'?'In corso…':s.status==='timeout'?'Tempo scaduto':s.status?'Interrotta':new Date(s.updated).toLocaleDateString()}</small></button>
          <button class="secondary" ?disabled=${this.loading} aria-label="Rinomina" @click=${()=>this.manage(s.sessionKey,s.title)}>✎</button>
          <button class="secondary" ?disabled=${this.loading} aria-label="Elimina" @click=${()=>this.manage(s.sessionKey,s.title,true)}>🗑</button>
        </div>`)}
      </div>`;
  }

  render() {
    return html`
      <div class="header">
        <button class="secondary toggle" aria-controls="history" aria-expanded=${this.historyOpen} @click=${this.toggleHistory}>
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="3" width="16" height="14" rx="3"/><path d="M8 3v14"/></svg>Storico</button>
        ${cat(this.selectedLiveId,this.looks.get(this.selectedLiveId),44)}
        <select aria-label="Live" ?disabled=${this.loading} .value=${this.selectedLiveId} @change=${(e: Event) => this.onLiveChange(e)}>
          ${this.lives.map(l => html`<option ?selected=${l.id===this.selectedLiveId} value=${l.id}>${l.name}</option>`)}
        </select>
        ${this.crews.length?html`<select aria-label="${tr("Chat with Crew")}" ?disabled=${this.loading} @change=${(e:Event)=>{
          const id=(e.target as HTMLSelectElement).value;
          if(id)this.dispatchEvent(new CustomEvent('navigate',{bubbles:true,composed:true,detail:{view:'crews',id}}));
        }}><option value="">${tr("Crew…")}</option>${this.crews.map(c=>html`<option value=${c.id}>${c.name}</option>`)}</select>`:''}
        ${!this.historyOpen?html`<button class="secondary" ?disabled=${this.loading||!this.selectedLiveId} @click=${()=>this.selectSession()}>＋ Nuova chat</button>`:''}
        <button class="secondary" @click=${() => this.clearMemory()} ?disabled=${this.loading || !this.selectedLiveId}>
          ${tr("Clear Memory")}
        </button>
      </div>

      ${this.historyError?html`<small role="alert">${this.historyError}</small>`:''}
      <div class="workspace">
      ${this.mobile?html`<dialog class="history" id="history" aria-label="Storico chat"
        @cancel=${()=>this.historyOpen=false}
        @click=${(e:MouseEvent)=>{if(e.target===e.currentTarget&&e.clientX>=(e.currentTarget as HTMLElement).getBoundingClientRect().right)this.toggleHistory();}}>
        ${this.historyOpen?this.historyPanel():''}</dialog>`:
        this.historyOpen?html`<aside class="history" id="history" aria-label="Storico chat">${this.historyPanel()}</aside>`:''}
      <div class="chat-container">
        <div class="messages" role="log">
          ${this.historyCursor&&!this.loading&&!this.recovering?html`<button class="secondary" @click=${()=>{const cursor=this.historyCursor;this.historyCursor='';void this.loadHistory(this.selectedLiveId,cursor);}}>Carica precedenti</button>`:''}
          ${this.recovering?html`<p role="status">Risposta in corso…</p>`:''}
          ${!this.messages.length?html`<div class="empty">✦<b>${this.lives.find(l=>l.id===this.selectedLiveId)?.name||tr("Choose a Live")}</b>${tr("Send a message or attach a file to begin.")}</div>`:''}
          ${this.messages.map(m => html`
            <div class="message ${m.role}">
              ${m.text}${m.role==='assistant'&&!this.loading?this.codeActions(m.text):''}
              ${m.status&&m.status!=='pending'?html`<div class="interrupted">
                <strong>${m.status==='timeout'?'Tempo scaduto dopo 15 minuti':'Risposta interrotta'}</strong>
                ${m.partial?html`<p>Risposta parziale</p><pre style="white-space:pre-wrap">${m.partial}</pre>`:''}
                <button class="secondary" ?disabled=${this.loading||this.recovering||!!this.userInput}
                  @click=${()=>{this.userInput=m.text;this.shadowRoot?.querySelector<HTMLInputElement>('input[type=text]')?.focus();}}>Riprendi domanda</button>
              </div>`:''}
              ${m.attachments && m.attachments.length > 0 ? html`
                <div class="msg-attachments">
                  ${m.attachments.map(a =>
                    a.type.startsWith('image/')
                      ? html`<img src="${a.dataUrl}" alt="${a.name}" />`
                      : html`<span class="msg-attachment-file">${a.name} (${this.formatFileSize(a.size)})</span>`
                  )}
                </div>
              ` : ''}
            </div>
          `)}
        </div>

        <div class="input-area">
          ${this.run?html`<details style="max-height:18vh;overflow:auto" @toggle=${(e:Event)=>{if((e.target as HTMLDetailsElement).open)void this.inspect();}}>
          <summary>${tr("Run details")}</summary>${this.operations.map(op=>html`<div>${op}</div>`)}</details>`:''}
          ${this.loading?html`<small role="status">${tr("Working · waiting for a response or approval…")}</small>${this.run?html`<button class="secondary" @click=${this.stop}>${tr("Stop")}</button>`:''}`:''}
          ${this.pendingFiles.length > 0 ? html`
            <div class="pending-files">
              ${this.pendingFiles.map((f, i) => html`
                <div class="pending-file">
                  ${f.type.startsWith('image/')
                    ? html`<img src="${f.dataUrl}" />`
                    : html`<div class="file-icon">${f.name.split('.').pop()?.toUpperCase() || tr("FILE")}</div>`
                  }
                  <span>${f.name} (${this.formatFileSize(f.size)})</span>
                  <span class="remove-file" @click=${() => this.removePendingFile(i)}>&times;</span>
                </div>
              `)}
            </div>
          ` : ''}

          <div class="input-row">
            <input type="file" id="file-input" multiple accept="image/*,.pdf,.txt,.csv,.json,.md,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.tsv,.markdown,.xml,.log" @change=${(e: Event) => this.onFileSelect(e)} />
            <button class="btn-attach" @click=${() => this.triggerFileInput()} ?disabled=${this.loading} title="${tr("Attach file")}">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48"/>
              </svg>
            </button>
            <input
              type="text"
              placeholder="${tr("Type a message...")}"
              .value=${this.userInput}
              @input=${(e: any) => this.userInput = e.target.value}
              @keydown=${(e: any) => e.key === 'Enter' && this.sendMessage()}
              ?disabled=${this.loading}
            />
            <button class="btn-send" @click=${() => this.sendMessage()} ?disabled=${this.recovering||this.loading || !this.selectedLiveId}>
              ${this.loading ? '...' : tr("Send")}
            </button>
          </div>
        </div>
      </div>
      </div>
    `;
  }

  async sendMessage() {
    const hasText = this.userInput.trim().length > 0;
    const hasFiles = this.pendingFiles.length > 0;
    if (this.loading||this.recovering||(!hasText && !hasFiles) || !this.selectedLiveId) return;

    const text = this.userInput;
    const files = [...this.pendingFiles];

    // Add user message to UI (with attachment previews)
    this.messages = [...this.messages, { role: 'user', text: text || `[${files.length} files attached]`, attachments: files.length > 0 ? files : undefined }];
    this.userInput = '';
    this.pendingFiles = [];
    this.loading = true;

    try {
      const sessionKey = this.getSessionKey(this.selectedLiveId);

      // Build attachments array for the gateway
      const attachments = files.map(f => ({
        fileName: f.name,
        mimeType: f.type,
        dataUrl: f.dataUrl,
        fileSize: f.size
      }));

      this.run='';
      this.operations=[];
      this.ticket=newUuid();
      this.requestId=newUuid();
      await this.ws.request('chat.send', {
        replayTicket:this.ticket,
        message: text,
        liveId: this.selectedLiveId,
        sessionKey,
        ...(attachments.length > 0 ? { attachments } : {})
      },this.requestId);
      void this.refreshSessions();
    } catch (err: any) {
      this.messages = [...this.messages, { role: 'assistant', text: `Error: ${err.message || err}` }];
      this.loading = false;
    }
  }

  async clearMemory() {
    if (!this.selectedLiveId || this.loading) return;
    if(!confirm('Eliminare tutti i messaggi di questa chat?'))return;

    try {
      const sessionKey = this.getSessionKey(this.selectedLiveId);
      await this.ws.request('chat.clear', {
        liveId: this.selectedLiveId,
        sessionKey
      });
      this.selectSession();
    } catch (err: any) {
      this.messages = [...this.messages, { role: 'assistant', text: `Error: ${err.message || err}` }];
    }
  }
}
