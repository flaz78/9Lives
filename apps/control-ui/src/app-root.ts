import { tr, LocalizedElement } from './i18n.js';
import './views/dashboard-view.js';
import './views/observatory-view.js';
// Copyright (c) 2026 Flavio Cerato
import { html, css } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { iconStyles, iconChat, iconBolt, iconGroup, iconBuild, iconHub, iconSettings } from './icons.js';
import { WsClient } from './wsClient.js';
import './views/chat-view.js';
import './views/lives-view.js';
import './views/crews-view.js';
import './views/skills-view.js';
import './views/connectors-view.js';
import './views/settings-view.js';

const TOKEN_KEY = '9lives_token';

@customElement('app-root')
export class AppRoot extends LocalizedElement {
  @state() private currentView = localStorage.getItem('9lives:last-view')==='chat'?'chat':'home';
  @state() private menu=false;
  @state() private jobWarning=false;
  @state() private theme=localStorage.getItem('9lives-theme')||'dark';
  @state() private compact=localStorage.getItem('9lives-compact')==='1';
  private media=matchMedia('(prefers-color-scheme: light)');
  private sync=()=>{
    this.dataset.theme=this.theme==='system'?(this.media.matches?'light':'dark'):this.theme;
    this.toggleAttribute('compact',this.compact);
  };
  disconnectedCallback(){
    clearTimeout(this.retry);
    document.removeEventListener('visibilitychange',this.wake);
    window.removeEventListener('online',this.wake);
    window.removeEventListener('pageshow',this.wake);
    this.media.removeEventListener('change',this.sync);
    super.disconnectedCallback();
  }
  private live='';
  private navigate(view:string,live=''){
    this.live=live;
    if(view==='calendar')this.jobWarning=false;
    this.currentView=view;
    localStorage.setItem('9lives:last-view',view);
    this.menu=false;
    void this.updateComplete.then(()=>{
      const main=this.shadowRoot?.querySelector('main');
      main?.scrollTo(0,0);
      main?.focus();
    });
  }
  @state() private connected = false;
  @state() private connecting = false;
  @state() private connError = '';
  @state() private tokenInput = '';
  private ws!: WsClient;

  @state() private approvals: Array<{nonce:string,scope:string,tool:string,fingerprint:string}> = [];
  @state() private decisionError = '';

  private async decide(nonce:string,scope:string,approve:boolean) {
    try {
      const result = await this.ws.request('approval.decide',{nonce,scope,approve});
      this.decisionError = result.accepted ? '' : tr("Request expired or unavailable");
      this.approvals = this.approvals.filter(item=>item.nonce!==nonce);
    } catch { this.decisionError = tr("Unable to confirm. Check connection."); }
  }

  static styles = [iconStyles, css`
    :host { display: flex; flex-direction: column; height: 100vh; background: #0d0d17; color: #eee; font-family: 'Inter', system-ui, sans-serif; }

    .login-wrap { flex: 1; display: flex; align-items: center; justify-content: center; }
    .login-card { background: #1a1a2e; border: 1px solid #2a2a4a; border-radius: 16px; padding: 2.5rem; width: 100%; max-width: 380px; display: flex; flex-direction: column; gap: 1.25rem; }
    .login-title { font-size: 1.6rem; font-weight: 700; text-align: center; }
    .login-title span { color: #6366f1; }
    .login-sub { color: #888; font-size: 0.85rem; text-align: center; }
    .input-group { display: flex; flex-direction: column; gap: 0.4rem; }
    label { font-size: 0.82rem; color: #aaa; }
    input {
      background: #111;
      border: 1px solid #333;
      border-radius: 8px;
      color: #fff;
      padding: 0.65rem 0.85rem;
      font-size: 0.95rem;
      outline: none;
      transition: border-color 0.2s;
    }
    input:focus { border-color: #6366f1; }
    .btn-connect {
      background: linear-gradient(135deg, #6366f1, #818cf8);
      border: none;
      border-radius: 8px;
      color: #fff;
      padding: 0.75rem;
      font-size: 1rem;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-connect:disabled { opacity: 0.5; cursor: default; }
    .err { color: #f87171; font-size: 0.82rem; text-align: center; }

    section[role=group] { padding:12px 20px; background:#262342; display:flex; flex-wrap:wrap; align-items:center; gap:10px; }
    section[role=group] button { padding:10px 18px; color:white; background:#514399; border:1px solid #bcadff; border-radius:8px; cursor:pointer; }
    nav {
      overflow-x: auto;
      flex-shrink: 0;
      background: #13132a;
      padding: 0 1.5rem;
      display: flex;
      align-items: center;
      gap: 0.25rem;
      border-bottom: 1px solid #2a2a4a;
      min-height: 56px;
    }
    .logo { display: flex; align-items: center; gap: 0.5rem; font-weight: 700; color: #6366f1; margin-right: 1.5rem; font-size: 1.1rem; }
    .logo img { height: 44px; width: auto; object-fit: contain; }
    nav button {
      min-height:44px;
      flex-shrink:0;
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      background: transparent;
      border: none;
      color: #acafc9;
      cursor: pointer;
      font-size: 0.9rem;
      padding: 0.4rem 0.85rem;
      border-radius: 6px;
    }
    nav button:hover { color: #fff; background: #1e1e3a; }
    nav button.active { color: #b7adff; background: #1a1a4a; font-weight: 600; }
    .spacer { flex: 1; }
    .conn-dot { width: 8px; height: 8px; border-radius: 50%; background: #34d399; }
    main { flex: 1; overflow: auto; padding: 1.5rem; }
    :host{height:100dvh;background:#0b0e18;color:#edf0fa;--rail:210px}
    nav{position:fixed;inset:0 auto 0 0;width:var(--rail);box-sizing:border-box;flex-direction:column;align-items:stretch;background:#111522;padding:18px 14px;overflow:auto;z-index:4;border-right:1px solid #252a3d}
    .logo{margin:0 0 24px;color:white;font-size:21px;letter-spacing:-.7px}
    nav button{gap:13px;border-radius:11px;font-size:14px}
    nav button.active{background:#28274b;color:#c5bfff;box-shadow:inset 3px 0 #9c92ff}
    .conn-dot{display:inline-block;margin-right:8px}
    footer{padding:14px;color:#b1bbd1;font-size:12px}
    main,section[role=group],span[role=alert]{margin-left:var(--rail);outline:none}
    main{padding:clamp(16px,3vw,44px);min-height:0}
    .mobile,.veil,.close{display:none}
    button{cursor:pointer}
    button:focus-visible{outline:2px solid #7af7da;outline-offset:2px}
    .mobile button,section button{background:#252943;border:1px solid #555b80;color:white;border-radius:10px;padding:10px 16px;min-height:44px}
    section{overflow-wrap:anywhere;overflow:auto;max-height:28vh}
    @media(max-width:980px){
      :host{--rail:0px}
      .mobile{display:flex;align-items:center;justify-content:space-between;padding:8px 16px;background:#111522}
      nav{display:none;width:min(280px,86vw)}
      nav.open,.close{display:flex}
      .veil{display:block;position:fixed;inset:0;background:#030511bb;z-index:3;border:0}
      .logo{margin-bottom:6px}
      main{padding:14px}
    }
    :host{--ink:#edf0fa;--muted:#b3bed7;--field:#101422;--panel:#161b2a;--line:#343c55;--gap:16px;--radius:16px;--focus:#80efd5}
    :host([compact]){--gap:8px;--radius:9px}
    :host([compact]) main{padding:12px}
    :host([data-theme=light]){background:#f4f5fb;color:#24253c;--ink:#21263e;--muted:#434661;--field:#fff;--line:#c8ccda;--panel:white;--focus:#5445ad}
    :host([data-theme=light]) .login-card,:host([data-theme=light]) section{color:white}
    nav select{background:#1b2234;color:white;border:1px solid #444d68;min-height:44px;border-radius:10px;padding:8px}
    @media(min-width:981px){
      :host([compact]){--rail:104px}
      :host([compact]) nav{padding:8px}
      :host([compact]) nav button{flex-direction:column;justify-content:center;gap:3px;font-size:12px}
      :host([compact]) .logo{font-size:0}
      :host([compact]) footer{display:none}
    }
    @media(max-width:980px){main{padding-bottom:max(14px,env(safe-area-inset-bottom))}}
  `];

  connectedCallback() {
    super.connectedCallback();
    this.sync();this.media.addEventListener('change',this.sync);
    document.addEventListener('visibilitychange',this.wake);
    window.addEventListener('online',this.wake);
    window.addEventListener('pageshow',this.wake);
    const saved = localStorage.getItem(TOKEN_KEY);
    this.restoring=!!saved;
    if (saved) {
      this.tokenInput = saved;
      this.doConnect(saved);
    }
  }

  private retry=0;
  private delay=1000;
  @state() private restoring=false;
  private reconnect=()=>{
    clearTimeout(this.retry);
    this.restoring=true;
    this.retry=window.setTimeout(()=>this.doConnect(this.tokenInput),this.delay);
    this.delay=Math.min(15000,this.delay*2);
  };
  private wake=()=>{
    if(document.hidden||this.connecting)return;
    if(this.restoring){void this.doConnect(this.tokenInput);return;}
    if(!this.connected)return;
    const client=this.ws;
    const timer=setTimeout(()=>client.close(),5000);
    client.request('connection.ping').catch(()=>client.close()).finally(()=>clearTimeout(timer));
  };
  async doConnect(token: string) {
    if(this.connecting||this.connected)return;
    clearTimeout(this.retry);
    const sanitizedToken = token.trim();
    if (!sanitizedToken) {
      this.connError = tr("Empty token.");
      return;
    }

    this.connecting = true;
    this.connError = '';
    const wsProto = location.protocol === 'https:' ? 'wss' : 'ws';
    const wsUrl = `${wsProto}://${location.host}`;
    this.ws = new WsClient(wsUrl);
    try {
      await this.ws.connect(sanitizedToken, 'Browser UI');
      localStorage.setItem(TOKEN_KEY, sanitizedToken);
      this.ws.on('approval.request', (notice:any) => {
        this.approvals = [...this.approvals, notice];
        setTimeout(()=>{ this.approvals = this.approvals.filter(a=>a !== notice); },120000);
      });
      this.ws.on('job.run',({status}:any)=>{
        if(this.currentView!=='calendar'&&(status==='error'||status==='skipped'))this.jobWarning=true;
      });
      const client=this.ws;
      client.on('connection.closed',()=>{
        if(this.ws!==client)return;
        this.live='';
        this.connected=false;
        this.approvals=[];
        this.reconnect();
      });
      this.delay=1000;this.restoring=false;this.connected = true;
    } catch (e: any) {
      const msg = typeof e === 'string' ? e : tr("Connection failed. Check token/network.");
      this.connError = `${msg} (WS: ${wsUrl})`;
      this.connected = false;
      if(msg.startsWith('Auth failed:')){
        localStorage.removeItem(TOKEN_KEY);
        this.restoring=false;
      }else if(this.restoring)this.reconnect();
    } finally {
      this.connecting = false;
    }
  }

  render() {
    if(this.restoring)return html`<div class="login"><p role="status">Riconnessione a 9Lives…</p></div>`;
    if (!this.connected) return this.renderLogin();
    return this.renderShell();
  }

  renderLogin() {
    return html`
      <div class="login-wrap">
        <div class="login-card">
          <img src="logo.png" alt="9Lives Logo" style="height: 64px; margin: 0 auto; display: block;" />
          <div class="login-title">9<span>Lives</span>.ai</div>
          <div class="login-sub">${tr("Enter the gateway access token")}</div>
          <div class="input-group">
            <label>${tr("Gateway Token")}</label>
            <input
              type="password"
              placeholder="change_me"
              .value=${this.tokenInput}
              @input=${(e: any) => this.tokenInput = e.target.value}
              @keydown=${(e: any) => e.key === 'Enter' && this.doConnect(this.tokenInput)}
            />
          </div>
          ${this.connError ? html`<div class="err">${this.connError}</div>` : ''}
          <button class="btn-connect" @click=${() => this.doConnect(this.tokenInput)} ?disabled=${this.connecting}>
            ${this.connecting ? tr("Connecting...") : tr("Connect")}
          </button>
        </div>
      </div>
    `;
  }

  renderShell() {
    const tabs = [
      {id:'home',label:tr("Home"),icon:()=>html`<span aria-hidden="true">⌂</span>`},
      { id: 'chat',       label: tr("Chat"),       icon: iconChat },
      { id: 'lives',      label: 'Lives',      icon: iconBolt },
      { id: 'crews',      label: tr("Crews"),      icon: iconGroup },
      { id: 'skills',     label: tr("Skills"),     icon: iconBuild },
      { id: 'connectors', label: tr("Connectors"), icon: iconHub },
      { id: 'observatory',label: tr("Observatory"),icon: iconBolt },
      {id:'calendar',label:tr("Job calendar"),icon:()=>html`▦`},
      {id:'memory',label:tr("Memory"),icon:()=>html`◎`},
      {id:'approvals',label:tr("Approvals") + " "+(this.approvals.length||''),icon:()=>html`◇`},
      {id:'monitor',label:tr("System"),icon:()=>html`◴`},
      { id: 'settings',   label: tr("Settings"),   icon: iconSettings },
    ];
    return html`
      <div class="mobile"><button aria-expanded=${this.menu} @click=${()=>{this.menu=!this.menu;if(this.menu)void this.updateComplete.then(()=>this.shadowRoot?.querySelector<HTMLButtonElement>('.close')?.focus());}}>☰ ${tr("Menu")}</button><b>9Lives</b><i class="conn-dot"></i></div>
      ${this.menu?html`<button class="veil" aria-label="${tr("Dismiss")}" @click=${()=>this.menu=false}></button>`:''}
      <nav class=${this.menu?'open':''} @keydown=${(e:KeyboardEvent)=>{if(e.key==='Escape'){this.menu=false;this.shadowRoot?.querySelector<HTMLButtonElement>(".mobile button")?.focus();}}}>
        <button class="close" @click=${()=>this.menu=false}>${tr("× Close")}</button>
        <span class="logo"><img src="logo.png" alt="Logo"/>9Lives</span>
        ${tabs.map(t => html`
          <button class="${this.currentView === t.id ? 'active' : ''}" aria-current=${this.currentView===t.id?'page':'false'} @click=${() => this.navigate(t.id)}>
            ${t.icon()} ${t.label}${t.id==='calendar'&&this.jobWarning?html`<strong role="alert" title=${tr('Check configuration')}> ⚠</strong>`:''}
          </button>
        `)}
        <div class="spacer"></div>
        <button aria-pressed=${this.compact} @click=${()=>{this.compact=!this.compact;localStorage.setItem('9lives-compact',this.compact?'1':'0');this.sync();}}>${this.compact?tr("Expand"):tr("Compact")}</button>
        <select aria-label="${tr("Theme")}" @change=${(e:Event)=>{this.theme=(e.target as HTMLSelectElement).value;localStorage.setItem('9lives-theme',this.theme);this.sync();}}>
          ${['dark','light','system'].map(t=>html`<option value=${t} ?selected=${this.theme===t}>${t}</option>`)}
        </select>
        <footer><i class="conn-dot"></i>${tr("Gateway connected")}</footer>
      </nav>
      ${this.approvals.map(a=>html`
        <section role="group" aria-label="${tr("Tool approval")}">
          <strong>${tr("Allow")} ${a.tool} ${tr("once?")}</strong> ${tr("Request")} ${a.fingerprint}
          <button @click=${()=>this.decide(a.nonce,a.scope,false)}>${tr("Deny")}</button>
          <button @click=${()=>this.decide(a.nonce,a.scope,true)}>${tr("Approve")}</button>
        </section>`)}
      <span role="alert">${this.decisionError}</span>
      <main tabindex="-1" @navigate=${(e:CustomEvent)=>this.navigate(e.detail.view,e.detail.id)}>${this.renderView()}</main>
    `;
  }

  renderView() {
      switch (this.currentView) {
        case 'observatory': return html`<observatory-view .ws=${this.ws}></observatory-view>`;
        case 'approvals': return html`<h1>${tr("Approval center")}</h1><p>${this.approvals.length} ${tr("pending on this connection · Requests expire after two minutes.")}</p><p>${tr("Use the banners above to allow once or deny. Review past decisions in Observatory.")}</p>`;
        case 'home': case 'monitor': case 'memory': case 'calendar':
          return html`<dashboard-view .page=${this.currentView} .ws=${this.ws}></dashboard-view>`;
        case 'chat': return html`<chat-view .initialLive=${this.live}       .ws=${this.ws}></chat-view>`;
        case 'lives': return html`<lives-view      .ws=${this.ws}></lives-view>`;
        case 'crews': return html`<crews-view .initialCrew=${this.live} .ws=${this.ws}></crews-view>`;
        case 'skills': return html`<skills-view     .ws=${this.ws}></skills-view>`;
        case 'connectors': return html`<connectors-view .ws=${this.ws}></connectors-view>`;
        case 'settings': return html`<settings-view   .ws=${this.ws}></settings-view>`;
      default: return html``;
    }
  }
}
