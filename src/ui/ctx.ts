// Shared interface state and the few HTML helpers every screen uses.

import { CLS_NAME, WING_COST, WING_SIZE, clamp, fullName, ruler, type Char, type Realm, type State } from '../dynasty/core.ts';
import { sum, type Reason } from '../dynasty/people.ts';
import type { Offer } from '../dynasty/actions.ts';
import { charFace } from './portrait.ts';

export type Screen = 'map' | 'planet' | 'ground' | 'worlds' | 'court' | 'world' | 'log';
export type Tab = 'worlds' | 'stations' | 'market' | 'people' | 'ships' | 'army';
export interface Modal { html: () => string; cls?: string; /** Escape and outside clicks close it. */ free?: boolean }
export const G = {
  s: null as unknown as State,
  playing: false,
  screen: 'map' as Screen,
  speed: 0,
  last: 1,
  sys: -1,
  /** System the map should bring into view (-1 = none). */
  look: -1,
  fleet: 0,
  res: 0,
  who: 0,
  /** Diplomacy: the house and the person being looked at. */
  realm: 0,
  them: 0,
  near: 'near' as 'near' | 'tied' | 'all',
  tab: 'worlds' as Tab,
  mine: true,
  modal: null as Modal | null,
  /** Resource totals per day, for the rolling rates in the top bar. */
  past: [] as { day: number; v: Record<string, number> }[],
};
/** Click handlers by data-act name; `a` and `b` are the button's arguments. */
export const acts: Record<string, (a: string, b: string) => void> = {};
export const open = (html: () => string, cls = '', free = true) => { G.modal = { html, cls, free }; };
export const close = () => { G.modal = null; };
export const go = (screen: Screen) => { G.screen = screen; };

const toasts = () => document.getElementById('toasts')!;
/** `to` = a system: the message stays longer and a click goes there. */
export function toast(text: string, cls = '', to = -1): void {
  if (!text) return;
  const el = document.createElement('div');
  el.className = `toast ${cls} ${to >= 0 ? 'go' : ''}`; el.textContent = text;
  if (to >= 0) { el.dataset.act = 'sys'; el.dataset.a = String(to); }
  toasts().append(el);
  while (toasts().children.length > 4) (toasts().querySelector('.toast:not(.go)') ?? toasts().firstChild as Element).remove();
  setTimeout(() => el.remove(), to >= 0 ? 12000 : 5200);
}

export const esc = (t: string) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** A realm's name inside a sentence: "the Eastern Empire", but "House Aurelin". */
export const the = (name: string) => (/^the /i.test(name) || !/( (Empire|Nation|Republic|Dominion|Kingdom|Realm|League|Union|Federation))$|^(Kingdom|Duchy|Empire|Republic|Free Worlds) /i.test(name) ? '' : 'the ') + esc(name);
export const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
export const tip = (html: string) => (html ? ` data-tip="${esc(html)}"` : '');
export const n0 = (v: number) => String(Math.round(v));
export const signed = (v: number, d = 0) => `${v >= 0 ? '+' : ''}${v.toFixed(d)}`;
export const tone = (v: number) => (v > 0 ? 'ok' : v < 0 ? 'bad' : 'dim');

export function btn(label: string, act: string, a: string | number = '', o: { b?: string | number; off?: string; cls?: string; tip?: string } = {}): string {
  return `<button class="${o.cls ?? ''}" data-act="${act}" data-a="${a}"${o.b === undefined ? '' : ` data-b="${o.b}"`}${o.off ? ' aria-disabled="true" disabled' : ''}${tip(o.off || o.tip || '')}>${label}</button>`;
}
export function meter(v: number, max = 100, cls = ''): string {
  const p = clamp((100 * v) / max, 0, 100);
  return `<div class="bar"><i class="${cls || (p < 25 ? 'low' : p < 50 ? 'mid' : '')}" style="width:${p}%"></i></div>`;
}
export const whyList = (r: Reason[]) => r.filter(x => x.v).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).map(x => `<div class="why"><span>${esc(x.text)}</span><b class="${tone(x.v)}">${signed(x.v)}</b></div>`).join('');
/** A request with its answer and the reasons for it in a tooltip. */
export function ask(label: string, act: string, a: string | number, o: Offer, b?: string | number): string {
  const v = sum(o.reasons);
  const said = o.block ? '' : o.ok ? '<span class="ok">would agree</span>' : `<span class="bad">${-v} short</span>`;
  const t = o.block ? esc(o.block) : `${whyList(o.reasons)}<div class="why"><b>${o.ok ? 'Would agree' : 'Would refuse'}</b><b class="${tone(v)}">${signed(v)}</b></div>`;
  return `<div class="offer"${tip(t)}>${btn(label, act, a, { b, off: o.ok ? '' : ' ' })}<span class="v">${said}</span></div>`;
}
export const realmDot = (r: Realm | undefined, name = r?.name ?? 'Nobody') => `<span class="dot" style="--c:${r?.color ?? '#6d685f'}"></span>${esc(name)}`;
export const link = (s: State, c: Char | undefined, name = c ? fullName(s, c) : 'Nobody') => (c ? `<a class="lnk" style="cursor:pointer;text-decoration:underline dotted" data-act="who" data-a="${c.id}">${esc(name)}</a>` : name);
export const fig = (s: State, c: Char, note = '', size = 84) => `<div class="fig">${charFace(s, c, size)}<b>${esc(c.name)}</b><br>${esc(note)}</div>`;
export const head = (s: State, r: Realm) => ruler(s, r);

/** "2 cruiser wings, 1 carrier" for a list of ships per class. */
export const fleetList = (ships: number[]) => ships.map((n, c) => (n >= 0.5 ? `<div class="kv"><span>${CLS_NAME[c]}</span><span class="num">${Math.round(n)}</span></div>` : '')).join('');
export const wingTip = (c: number) => `${WING_SIZE[c]} ships, ${WING_COST[c]} strength`;
