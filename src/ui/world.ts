// Diplomacy: every other house, the ones that matter most first. Your own people are on the Court screen.

import {
  POSTS, age, allied, enemiesOf, fullName, held, hostile, isRuler, jumps, me, neighbours, pact, realmList, realmPower, ruler, seatOf, serves, type Motive, type Realm, type State,
} from '../dynasty/core.ts';
import { callCoalition, coalitionBlock, coalitionList, coalitionOffer } from '../dynasty/actions.ts';
import { exposed, front } from '../dynasty/fronts.ts';
import { DOCTRINE } from '../dynasty/gen.ts';
import { court, opinion, sum } from '../dynasty/people.ts';
import { warWish } from '../dynasty/politics.ts';
import { nature, natureName, natureText } from '../dynasty/minds.ts';
import { G, acts, btn, esc, fig, link, n0, open, realmDot, signed, tip, tone, many, whyList } from './ctx.ts';
import { LAWS, tier } from '../dynasty/law.ts';
import { dealsOf } from '../dynasty/deals.ts';
import { claimList } from './affairs.ts';
import { frontTag } from './panels.ts';
import { card, ours } from './people.ts';
import { charFace } from './portrait.ts';

const FILTERS = { near: 'Neighbours', tied: 'Pacts and wars', all: 'Everyone' } as const;
const WANTS: Record<Motive, string> = { vengeance: 'revenge', wealth: 'money', glory: 'battles', safety: 'quiet', legacy: 'marriages', crown: 'to rule it all' };

/** What the sworn houses call themselves depends on what brought them together. */
export const leagueName = (s: State) => { const l = s.league!, t = esc(s.realms[l.target].name); return l.why === 'lanes' ? `The coalition to open the lanes of ${t}` : l.why === 'call' && l.leader === s.player ? `Your coalition against ${t}` : `The League against ${t}`; };

function houses(s: State): string {
  const boss = ruler(s, me(s)), close = new Set(neighbours(s, s.player));
  const tied = (r: Realm) => hostile(s, r.id, s.player) || allied(s, r.id, s.player);
  const list = realmList(s).filter(r => r.id !== s.player && (G.near === 'near' ? close.has(r.id) || tied(r) : G.near === 'tied' ? tied(r) : true));
  const rank = (r: Realm) => (serves(s, r.id, s.player) ? -1 : hostile(s, r.id, s.player) ? 0 : close.has(r.id) ? 1 : 2);
  return `<div class="row" style="margin-bottom:10px">${(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map(k => btn(FILTERS[k], 'near', k, { cls: `mini ${G.near === k ? 'on' : ''}` })).join('')}</div>
  ${s.league ? `<div class="alert ${s.league.target === s.player ? 'bad' : 'info'}" data-act="league" style="margin-bottom:8px">${leagueName(s)}: ${s.league.members.length} houses</div>` : ''}
  ${list.sort((a, b) => rank(a) - rank(b) || held(s, b.id).length - held(s, a.id).length).map(r => {
    const b = ruler(s, r), v = opinion(s, b, boss);
    const tag = hostile(s, r.id, s.player) ? '<span class="tag bad">at war</span>' : r.liege === s.player ? '<span class="tag ok">your vassal</span>' : serves(s, r.id, s.player) ? '<span class="tag ok">under your crown</span>' : allied(s, r.id, s.player) ? '<span class="tag ok">pact</span>'
      : s.league?.target === s.player && s.league.members.includes(r.id) ? '<span class="tag warn">League</span>' : close.has(r.id) ? '' : `<small class="dim">${jumps(s, me(s).seat, r.seat)} jumps away</small>`;
    return `<div class="house ${G.realm === r.id ? 'on' : ''}" data-act="realm" data-a="${r.id}">${charFace(s, b, 50)}<div class="grow"><div class="row between"><b>${realmDot(r)}</b><b class="${tone(v)}"${tip('What their ruler thinks of you')}>${signed(v)}</b></div><small>${r.liege && r.liege !== s.player ? `Vassal of ${esc(s.realms[r.liege].name)}` : `${esc(b.name)}, wants ${WANTS[b.motive]}`}</small><div class="row between"><small class="dim">${many(held(s, r.id).length, 'system')}, fleet ${n0(realmPower(s, r.id))}</small>${tag}</div></div></div>`;
  }).join('') || '<small>Nobody here.</small>'}`;
}

function overview(s: State, r: Realm): string {
  const b = ruler(s, r), f = front(s, s.player, r.id), wish = warWish(s, r, me(s));
  const promises = dealsOf(s, r.id).map(d => { const o = s.realms[d.a === r.id ? d.b : d.a]; return `${d.kind === 'trade' ? 'trades with' : d.a === r.id ? 'guards' : 'guarded by'} ${realmDot(o, s.dyns[o.dyn].name)}`; });
  const friends = realmList(s).filter(o => o.id !== r.id && pact(s, o.id, r.id)), sworn = realmList(s).filter(o => o.liege === r.id), mind = nature(s, r), foes = enemiesOf(s, r.id).map(x => s.realms[x]);
  const mood = neighbours(s, r.id).filter(x => x !== s.player).map(x => s.realms[x]).map(o => ({ o, v: opinion(s, b, ruler(s, o)) })).sort((x, y) => x.v - y.v);
  const order = (c: { id: number; dyn: number }) => (c.id === r.ruler ? 0 : r.lords[c.id] ? 1 : c.dyn === r.dyn ? 2 : 3);
  const people = court(s, r.id).filter(c => s.day - c.born >= 14 * 120).sort((x, y) => order(x) - order(y)).slice(0, 18);
  const kv = (k: string, v: string, t = '') => `<div class="kv"${tip(t)}><span>${k}</span><span>${v}</span></div>`;
  const say = wish < -50 ? '<span class="ok">Not while this holds</span>' : wish > 1.6 ? '<b class="bad">They are thinking about it</b>' : wish > 0.6 ? '<span class="warn">If it got easier</span>' : '<span class="ok">Not now</span>';
  return `<h2>${realmDot(r)}</h2><small>${tier(s, r)}${!r.liege && r.law?.level ? `, ${LAWS[r.law.level].name}` : ''}</small>
  <div class="wrap">${kv('Holds', `<b>${many(held(s, r.id).length, 'system')}, ${many(Object.keys(r.lords).length, 'governor')}</b>`)}${kv('Fleet', `<b>${n0(realmPower(s, r.id))}</b> <small>against your ${n0(realmPower(s, s.player))}</small>`)}${kv('Fights as', DOCTRINE[r.doctrine]?.name ?? '')}${kv('War weariness', n0(r.weary))}
  ${r.liege ? kv('Vassal of', realmDot(s.realms[r.liege]), 'A realm of its own that pays tribute and fights beside its liege. Attack one and you face both.') : ''}${sworn.length ? kv('Vassals', sworn.map(o => `<a style="cursor:pointer" data-act="realm" data-a="${o.id}">${realmDot(o, o.name.replace(/^House /, ''))}</a>`).join(' ')) : ''}${promises.length ? kv('Deals', promises.join('<br>')) : ''}${kv('Pacts', friends.map(o => realmDot(o, s.dyns[o.dyn].name)).join(' ') || 'none')}${kv('At war with', foes.map(o => realmDot(o, s.dyns[o.dyn].name)).join(' ') || 'nobody')}</div>
  <h3>${esc(b.name)} at war</h3><div class="kv wrap"><b class="${mind.blind ? 'bad' : mind.care > 0.25 ? 'ok' : ''}">${natureName(mind)}</b><small>${mind.why.join(', ')}</small></div><p class="soft">${natureText(s, r, mind)}</p>
  ${serves(s, r.id, s.player) ? `<div class="row wrap">${btn('Show on the map', 'sys', r.seat)}</div>` : f.sys.length ? `<h3>Your shared border</h3>${kv('Your strength there', `<b>${n0(f.cover)}</b> ${frontTag(f)}`, 'Fleets within three jumps count in full. What is further away counts for little, because it would arrive too late.')}${kv('All of their strength', `<b>${n0(f.threat)}</b>`)}${kv('How much of it is near you', `<b>${n0(100 - exposed(s, r.id, s.player) * 100)}%</b>`)}
  ${kv('Would they attack you?', say, 'They weigh their strength against what they can see on your border, what they think of you, and what they want.')}
  <div class="row wrap">${btn('Show the border', 'sys', f.key)}</div>` : `<div class="row wrap">${btn('Show on the map', 'sys', r.seat)}</div>`}
  ${mood.length ? `<h3>What ${esc(b.name)} thinks of the others</h3>${mood.slice(0, 5).map(({ o, v }) => `<div class="kv"><a style="cursor:pointer" data-act="realm" data-a="${o.id}">${realmDot(o)}</a><b class="${tone(v)}">${signed(v)}</b></div>`).join('')}` : ''}
  ${claimList(s, r)}
  <h3>Their court</h3><div class="gen" style="justify-content:flex-start">${people.map(c => {
    const p = seatOf(r, c.id), what = isRuler(s, c) ? 'ruler' : p ? POSTS[p].name : r.lords[c.id] ? 'governor' : c.heldBy ? 'held' : !c.spouse && c.dyn === r.dyn ? 'single' : '';
    return `<div class="person ${G.them === c.id ? 'on' : ''}" data-act="who" data-a="${c.id}">${charFace(s, c, 50)}<b>${esc(c.name)}</b><small class="dim">${age(s, c)}${what ? `, ${what}` : ''}</small></div>`;
  }).join('')}</div>`;
}

export function worldPage(s: State): string {
  let r = s.realms[G.realm];
  if (!r?.alive || r.reaver || r.id === s.player) {
    const n = neighbours(s, s.player)[0] ?? realmList(s).find(x => x.id !== s.player)?.id;
    if (!n) return '<div class="log">Nobody else is left.</div>';
    r = s.realms[n]; G.realm = n; G.them = r.ruler;
  }
  const c = s.chars[G.them], show = c && !c.died && !ours(s, c) && c.realm === r.id ? c : ruler(s, r);
  return `<div class="court world"><section>${houses(s)}</section><section>${overview(s, r)}</section><section>${card(s, show)}${show.id !== r.ruler ? `<p class="soft wrap">Head of the house: ${link(s, ruler(s, r), fullName(s, ruler(s, r)))}</p>` : ''}</section></div>`;
}
Object.assign(acts, {
  near: (a: string) => { G.near = a as typeof G.near; },
  league: () => { const s = G.s, l = s.league; if (l) open(() => `<h2>${leagueName(s)}</h2><p>${l.why === 'lanes' ? (l.target === s.player ? 'Your gates are shut and their trade is stuck behind them. Open the gates, with or without a toll, and they go home.' : 'Their trade is stuck behind shut gates, and they mean to open them.') : l.why === 'call' ? (l.leader === s.player ? 'They swore to march when you do. Declare war, and all of them join in. After four years without a war they go home.' : 'Sworn to march together.') : l.target === s.player ? 'You have grown so large that the others fear you more than each other. Befriend, marry or pay its members and they drop out one by one.' : 'One realm towers over the rest, and the others have sworn to cut it down.'}</p><div class="row">${l.members.map(m => fig(s, ruler(s, s.realms[m]), s.realms[m].name, 70)).join('')}</div>${l.leader === s.player && l.why === 'call' && !hostile(s, l.target, s.player) ? `<div class="row end">${btn('Declare war together', 'war', l.target, { cls: 'danger' })}</div>` : ''}`); },
  coalition: (a: string) => open(() => {
    const s = G.s, t = s.realms[Number(a)], no = coalitionBlock(s, t), list = coalitionList(s, t).map(r => ({ r, o: coalitionOffer(s, r, t) })).sort((x, y) => Number(y.o.ok) - Number(x.o.ok)), yes = list.filter(x => x.o.ok);
    const force = yes.reduce((n, x) => n + realmPower(s, x.r.id), realmPower(s, s.player)), theirs = realmList(s).filter(r => r.id === t.id || r.liege === t.id).reduce((n, r) => n + realmPower(s, r.id), 0);
    return `<h2>A coalition against ${esc(t.name)}</h2><p>Everybody who agrees marches on the day you declare war, and unhappy vassals of theirs may change sides. They settle their own scores: do not expect thanks.</p><div class="kv"><span>You and those who agree</span><b>${n0(force)}</b></div><div class="kv"><span>${esc(t.name)} and vassals</span><b>${n0(theirs)}</b></div><div class="list">${list.map(({ r, o }) => `<div class="item">${charFace(s, ruler(s, r), 40)}<div class="grow"><b>${realmDot(r)}</b><small>fleet ${n0(realmPower(s, r.id))}</small></div><div style="width:190px"${tip(o.block ? esc(o.block) : whyList(o.reasons))}>${o.ok ? '<span class="ok">Would join</span>' : `<span class="bad">${o.block ? esc(o.block) : `${-sum(o.reasons)} short`}</span>`}</div></div>`).join('') || '<small>Nobody has a reason to care.</small>'}</div><div class="row end wrap">${btn('Leave it', 'close')}${btn(`Swear in ${many(yes.length, 'house')}`, 'coalitionGo', t.id, { cls: 'primary', off: no })}</div>${no ? `<p class="warn wrap">${esc(no)}</p>` : ''}`;
  }, 'wide'),
  coalitionGo: (a: string) => { if (!callCoalition(G.s, G.s.realms[Number(a)])) acts.league('', ''); },
});
