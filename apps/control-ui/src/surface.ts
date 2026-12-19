import {css} from 'lit';
export const surface=css`
 :host{max-width:1220px;margin:auto;color:var(--ink);overflow-wrap:anywhere}
 *,*:before,*:after{box-sizing:border-box;min-width:0}
 .grid:not(.metrics),.skills-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr));gap:var(--gap)}
 .card,.skill-card,.modal,.panel,.section,article,.config-card,.connector-card,.chat-container{
   background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);box-shadow:0 6px 20px #0000000a;color:var(--ink)}
 .hint,.card-title,.modal-title,h1,h2,h3,label,.skill-header{color:var(--ink)}
 .card-prompt,.card-desc,.card-meta,.version,.card-model,small{color:var(--muted)}
 .header,.card-footer,.modal-actions,.skill-header{flex-wrap:wrap}
 .modal-overlay{padding:10px;overflow:auto;z-index:8}
 .modal{max-width:100%;max-height:92dvh;overflow:auto;overscroll-behavior:contain}
 input:not([type=checkbox]),select,textarea,button{max-width:100%;min-height:44px}
 input:not([type=checkbox]),select,textarea,.skill-toggle,.toggle{color:var(--ink);background:var(--field);border:1px solid var(--line);border-radius:10px}
 button:not(.secondary):not(.btn-icon):not(.btn-secondary):not(.btn-attach):not(.btn-send):not(.primary):not([aria-pressed]):not([aria-label]){background-color:#433e85;color:white}
 .skill-toggle.selected,.toggle.selected,.btn-primary{background:#5546bb;color:white}
 button.btn-icon{min-width:44px;min-height:44px;color:var(--ink)}
 button,summary,.skill-toggle,.toggle{cursor:pointer}
 :focus-visible{outline:3px solid var(--focus)!important;outline-offset:2px}
 :host-context([data-theme=light]) :is(div,span,p,h1,h2,h3,h4,label,small,time,code,strong,button,summary,header,article,footer,section,select,input,textarea,td,th,li,dt,dd,details){
   color:#24253c!important;border-color:#bcc4d5!important;background-color:transparent!important;background-image:none!important}
 :host-context([data-theme=light]) :is(.modal,.card,.panel,article,.skill-card,.chat-container,.input-area,.runs button,button,input,textarea,select,.toggle,.skill-toggle,.section){background-color:#fff!important}
 :host-context([data-theme=light]) :is(.selected,.user,[aria-pressed=true],.btn-primary,.primary,.btn-send){background-color:#ddd9ff!important}
 :host-context([data-theme=light]) .modal-overlay{background:#27304faa!important}
 :host-context([data-theme=light]) .bars :is(span,button){background-color:#5747c2!important}
 :host-context([data-theme=light]) .bars :is(span,button)[data-state=completed]{background-color:#168169!important}
 :host-context([data-theme=light]) .bars :is(span,button)[data-state=failed]{background-color:#bf334c!important}
 :host-context([data-theme=light]) [data-state=failed]{color:#ae1631!important}
 :host-context([data-theme=light]) [data-state=completed]{color:#086345!important}
 @media(max-width:680px){
  .modal,.card{padding:14px}.modal-actions{gap:6px}
  .modal div[style*="flex"],.modal div[style*="grid"]{flex-wrap:wrap;grid-template-columns:1fr!important}
  .modal div[style*="flex:1"]{flex-basis:100%!important}
  .grid:not(.metrics),.skills-grid{grid-template-columns:1fr}
  table{display:block;overflow:auto}
 }
 @media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

export function modalFocus(root:ShadowRoot){
 let previous:HTMLElement|null=null;
 return ()=>{
  const modal=root.querySelector<HTMLElement>('.modal');
  if(!modal){previous?.focus();previous=null;return;}
  if(modal.hasAttribute('role'))return;
  previous=root.activeElement as HTMLElement|null;
  modal.setAttribute('role','dialog');
  modal.setAttribute('aria-modal','true');
  modal.setAttribute('aria-label',modal.querySelector('.modal-title,h2,h3')?.textContent||'Configuration');
  const controls=()=>Array.from(modal.querySelectorAll<HTMLElement>('button,input,textarea,select,[tabindex="0"]')).filter(c=>!c.matches(':disabled')&&c.getClientRects().length);
  controls()[0]?.focus();
  modal.addEventListener('keydown',e=>{
   const items=controls();
   if(e.key==='Escape')items.find(el=>['Cancel','Close'].includes(el.textContent?.trim()||''))?.click();
   if(e.key!=='Tab')return;
   if(root.activeElement===(e.shiftKey?items[0]:items.at(-1))){
     e.preventDefault();(e.shiftKey?items.at(-1):items[0])?.focus();
   }
  });
 };
}
