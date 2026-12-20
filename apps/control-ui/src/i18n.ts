import { LitElement } from 'lit';
import { messages } from './translations.js';

export const languages = [
  ['en', 'English'], ['it', 'Italiano'], ['es', 'Español'],
  ['de', 'Deutsch'], ['fr', 'Français'], ['zh', '简体中文']
] as const;
const key = '9lives-language';
function resolve(value: string | null) {
  const code = value?.toLowerCase().split('-')[0];
  return languages.findIndex(([id]) => id === code);
}
function initial() {
  let index = -1;
  try { index = resolve(localStorage.getItem(key)); } catch { /* Storage disabled */ }
  return index < 0 ? Math.max(0, resolve(navigator.language)) : index;
}
let index = initial();
export const language = () => languages[index][0];
export const locale = () => language() === 'zh' ? 'zh-CN' : language();
export function tr(source: string): string {
  return Object.hasOwn(messages, source) ? messages[source][index] : source;
}
document.documentElement.lang = locale();
function apply(next: number) {
  if (next < 0 || next === index) return;
  index = next;
  document.documentElement.lang = locale();
  window.dispatchEvent(new Event(key));
}
export function setLanguage(code: string) {
  const next = resolve(code);
  if (next < 0) return;
  try { localStorage.setItem(key, languages[next][0]); } catch { /* Session only */ }
  apply(next);
}
window.addEventListener('storage', event => {
  if (event.key === key || event.key === null) apply(initial());
});

export class LocalizedElement extends LitElement {
  private onLanguageChange = () => this.requestUpdate();
  override connectedCallback() {
    super.connectedCallback();
    window.addEventListener(key, this.onLanguageChange);
  }
  override disconnectedCallback() {
    window.removeEventListener(key, this.onLanguageChange);
    super.disconnectedCallback();
  }
}
