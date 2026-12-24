// Your realm as a whole: what it is called, and the vassals who live under its crown.

import { held, me, realmPower, ruler, sameCrown, vassals, type Realm, type State } from '../dynasty/core.ts';
import { TRIBUTE, WISH, fealty, foldIn, foldOffer, letGo, oathReasons, setOath, shipsOffer, vassalWish } from '../dynasty/vassals.ts';
import { G, acts, ask, btn, close, esc, meter, n0, open, realmDot, signed, tip, toast, tone, whyList, the } from './ctx.ts';
import { charFace } from './portrait.ts';

// ---- The name ---------------------------------------------------------------------------------------

const KINDS = ['House #', 'Kingdom of #', '# Empire', '# Nation', '# Republic', 'Duchy of #', '# Dominion', 'Free Worlds of #'];
const field = () => document.getElementById('realmName') as HTMLInputElement | null;
Object.assign(acts, {
  rename: () => {
    const s = G.s, r = me(s), d = s.dyns[r.dyn].name, was = r.name;
    // The text stays the same while the dialog is open, so typing is not interrupted.
    open(() => `<h2>What is your realm called?</h2><p>This is the name on the map and in every treaty. Your vassals keep their own names under it.</p><input type="text" id="realmName" maxlength="28" value="${esc(was)}" aria-label="Realm name">
    <div class="row wrap">${KINDS.map((k, i) => btn(esc(k.replace('#', d)), 'nameKind', i, { cls: 'mini' })).join('')}</div>
    <div class="row end wrap">${btn('Cancel', 'close')}${btn('Take the name', 'nameSet', '', { cls: 'primary' })}</div>`, 'small');
  },
  nameKind: (a: string) => { const el = field(); if (el) el.value = KINDS[Number(a)].replace('#', G.s.dyns[me(G.s).dyn].name).slice(0, 28); },
  nameSet: () => {
    const v = (field()?.value ?? '').replace(/[<>&"]/g, '').replace(/\s+/g, ' ').trim();
    if (v) { me(G.s).name = v; G.s.goals.named = true; toast(`From today this is ${the(v)}.`); }
    close();
  },
});

// ---- Vassals ---------------------------------------------------------------------------------------------

/** One vassal as a row: who, where, how strong, how loyal. */
export function vassalRow(s: State, v: Realm): string {
  const c = ruler(s, v), q = fealty(s, v), lands = held(s, v.id);
  return `<div class="item ${G.realm === v.id && G.screen === 'world' ? 'on' : ''}" data-act="realm" data-a="${v.id}">${charFace(s, c, 38)}<div class="grow"><b>${realmDot(v)}</b><small>${esc(c.name)} · ${lands.map(y => y.name).slice(0, 3).join(', ')}${lands.length > 3 ? '...' : ''} · fleet ${n0(realmPower(s, v.id))}</small>${v.oath!.plot > 5 ? meter(v.oath!.plot, 100, v.oath!.plot > 45 ? 'low' : 'mid') : ''}</div><b class="${tone(q)}"${tip('Loyalty. Below zero they start looking for a way out.')}>${signed(q)}</b></div>`;
}
export const vassalList = (s: State) => vassals(s, s.player).sort((a, b) => fealty(s, a) - fealty(s, b)).map(v => vassalRow(s, v)).join('');

/** The oath, its terms, and what you can ask, on the card of a vassal's ruler. */
export function oathCard(s: State, v: Realm): string {
  const o = v.oath!, q = fealty(s, v), c = ruler(s, v);
  const pick = (k: 'tax' | 'duty' | 'wars', now: number, names: string[], tips: string[]) => `<div class="seg wrap">${names.map((n, i) => btn(n, 'oath', `${v.id}:${k}`, { b: i, cls: `mini ${now === i ? 'on' : ''}`, tip: tips[i] })).join('')}</div>`;
  return `<div class="alert info" style="cursor:default">Vassal of ${the(me(s).name)}. ${esc(c.name)} rules these worlds alone: builds, orders the fleet, and has a court and a mind of ${c.fem ? 'her' : 'his'} own.</div>
  <h3>Loyalty <b class="${tone(q)}">${signed(q)}</b></h3>${whyList(oathReasons(s, v))}
  <div class="kv wrap"${tip('Fills while loyalty is below zero. At 100 they come to you with a demand, or leave.')}><span>Thinking of leaving</span><b class="${o.plot > 45 ? 'bad' : ''}">${n0(o.plot)}</b></div>${meter(o.plot, 100, o.plot > 45 ? 'low' : 'neutral')}
  <h3>The oath</h3>
  <div class="term"><small>Tribute</small>${pick('tax', o.tax, ['Light', 'Fair', 'Heavy'], TRIBUTE.map(t => `${Math.round(t * 100)}% of everything they make, in credits`))}
  </div><div class="term"><small>Fights for you</small>${pick('duty', o.duty, ['Never', 'When attacked', 'Always'], ['They stay home when you are at war.', 'They come when somebody attacks you.', 'They come to every war of yours, also the ones you start.'])}
  </div><div class="term"><small>Wars of their own</small>${pick('wars', Number(o.wars), ['Forbidden', 'Allowed'], ['They ask you first, and the answer is no.', 'They may attack others and keep what they win. You are not dragged in.'])}</div>
  <p class="soft wrap">What would help most: ${WISH[vassalWish(s, v)]}. Asking for more than before costs you some goodwill.</p>
  <h3>Ask of them</h3>${ask('Send me ships', 'askShips', v.id, shipsOffer(s, v))}${ask('Become a lord in my own realm', 'fold', v.id, foldOffer(s, v))}
  <div class="row wrap">${btn('Give them a world', 'cedeList', v.id, { tip: 'One of the worlds you rule yourself. They will remember it.' })}${btn('Release them', 'letGo', v.id, { cls: 'danger', tip: 'They become a free realm and think well of you for it.' })}</div>`;
}
/** Vassals serve you; neighbours under your crown are not a border. */
export const own = (s: State, id: number) => id === s.player || sameCrown(s, id, s.player);

Object.assign(acts, {
  oath: (a: string, b: string) => { const [id, k] = a.split(':'), v = G.s.realms[Number(id)]; if (v?.liege === G.s.player) setOath(G.s, v, k as 'tax' | 'duty' | 'wars', Number(b)); },
  fold: (a: string) => { const s = G.s, v = s.realms[Number(a)]; if (v?.liege === s.player && foldOffer(s, v).ok) { const c = ruler(s, v); foldIn(s, v); acts.who(String(c.id), ''); toast(`${c.name} gives up the crown and joins your court as a lord.`); } },
  letGo: (a: string) => { const v = G.s.realms[Number(a)]; if (v) open(() => `<h2>Release ${esc(v.name)}?</h2><p>They become a free realm: no tribute, no ships, and no say of yours in what they do. ${esc(ruler(G.s, v).name)} will think better of you (+25).</p><div class="row end">${btn('Keep them', 'close')}${btn('Release them', 'letGoYes', a, { cls: 'danger' })}</div>`, 'small'); },
  letGoYes: (a: string) => { const v = G.s.realms[Number(a)]; if (v?.liege === G.s.player) letGo(G.s, v); close(); },
});
