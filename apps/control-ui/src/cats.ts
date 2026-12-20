import { tr } from './i18n.js';
import {html,svg} from 'lit';

export const names=()=>[tr("Assistant"),tr("Researcher"),tr("Developer"),tr("Analyst"),tr("Creative"),tr("Guardian")];
const colors=['#af8cff','#54bbee','#53768c','#ffb24c','#fb807b','#6fc6a0'];
export const accessories=()=>[tr("Star"),tr("Lens"),tr("Headset"),tr("Diamond"),tr("Pen"),tr("Shield")];
export type Look={preset:number,palette:number,accessory:number};
export function fallback(id:string):Look{
 const preset=Array.from(id).reduce((a,c)=>(a*31+c.charCodeAt(0))%6,0);
 return {preset,palette:preset,accessory:preset};
}
let counter=0;
export function cat(id:string,look=fallback(id),size=56,status=''){
 const {preset,palette,accessory}=look;
 const ink='#192237',g='gel'+counter++;
 const marks=[
 svg`<path d="M75 5l4 10 11 2-9 7 2 11-9-6-10 5 3-11-8-8 11-1Z" fill="#ffe384"/>`,
 svg`<circle cx="64" cy="47" r="13" fill="#b9fdff" fill-opacity=".26" stroke="#fff9d6" stroke-width="3"/><path d="M76 51q9 7 4 22" fill="none" stroke="#ffe8af" stroke-width="2"/>`,
 svg`<path d="M10 44C8 2 92 2 90 44" fill="none" stroke="#6ffada" stroke-width="5"/><rect x="4" y="39" width="13" height="23" rx="6" fill="#68fadb"/><rect x="83" y="39" width="13" height="23" rx="6" fill="#68fadb"/>`,
 svg`<path d="M50 13l9 10-9 9-9-9Z" fill="#fff5aa" stroke="white" stroke-width="2"/>`,
 svg`<path d="M70 34l9-27 9 9Z" fill="#ffefc8" stroke="#963a61" stroke-width="2"/><circle cx="79" cy="20" r="2" fill="#592561"/>`,
 svg`<path d="M51 67l13 5q0 14-13 18-13-4-13-18Z" fill="#20585b" stroke="#fff6bb" stroke-width="2"/><path d="M45 77l5 4 7-8" fill="none" stroke="white" stroke-width="3"/>`
 ];
 return html`<svg width=${size} height=${size} viewBox="0 0 100 100" role="img" aria-label=${names()[preset]} style="vertical-align:middle;flex:none">
 <defs><radialGradient id=${g} cx=".38" cy=".27" r=".78"><stop stop-color="#fff" stop-opacity=".64"/><stop offset=".54" stop-color=${colors[palette]}/><stop offset="1" stop-color="#251d51" stop-opacity=".49"/></radialGradient></defs>
 <ellipse cx="50" cy="91" rx="38" ry="6" fill="#020421" opacity=".22"/>
 <g fill=${colors[palette]}><path d="M67 83Q99 85 91 66" stroke=${colors[palette]} stroke-width="9" stroke-linecap="round" fill="none"/>
 <ellipse cx="50" cy="72" rx="29" ry="21"/><ellipse cx="34" cy="88" rx="13" ry="7"/><ellipse cx="66" cy="88" rx="13" ry="7"/>
 ${[colors[palette],'url(#'+g+')'].map(fill=>svg`<path fill=${fill} d="M13 38Q9 -5 26 9L38 19Q50 16 62 19L74 9Q91 -5 87 38C107 88 -7 88 13 38Z"/>`)}
 <path d="M19 30L20 15 31 24M81 30L80 15 69 24" fill="#ffd5ed" opacity=".76"/>
 ${[33,67].map(x=>svg`<ellipse cx=${x} cy="45" rx="5" ry=${6+preset%3} fill=${ink}/><circle cx=${x-1} cy="42" r="2" fill="white"/><ellipse cx=${x} cy="57" rx="7" ry="3" fill="#ff99ab" opacity=".72"/>`)}
 <path d="M47 50h6l-3 3Z M43 54q4 6 7 0 3 6 7 0" fill="none" stroke=${ink} stroke-width="2.4" stroke-linecap="round"/>
 <path d="M29 32l5-3" stroke="white" opacity=".7" stroke-width="4" stroke-linecap="round"/>
 <ellipse cx="24" cy=${status==="waiting approval"?50:72} rx="8" ry="10" stroke="white" stroke-opacity=".4"/><ellipse cx="76" cy="72" rx="8" ry="10" stroke="white" stroke-opacity=".4"/>
 </g>${marks[accessory]}</svg>`;
}
