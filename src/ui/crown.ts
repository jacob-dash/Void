// Your realm as a whole: what it is called, and the vassals who live under its crown.

import { YEAR, held, me, realmPower, ruler, sameCrown, vassals, type Realm, type State } from '../dynasty/core.ts';
import { CHARTER_YEARS, blocName, blocRatio, charter, crowded, crownReach, grantCharter, mergeBlock, mergeCost, mergeRate, overReach, splitBloc, splitCost, standing, startMerge } from '../dynasty/compact.ts';
import { LAWS, found, foundBlock, foundCost, growth, level } from '../dynasty/law.ts';
import { callOff, ownWars } from '../dynasty/pacts.ts';
import { goalText } from '../dynasty/war.ts';
import { urgeBox } from './affairs.ts';
import { TRIBUTE, WISH, holdMax, patrons, place, fealty, letGo, oathReasons, setOath, shipsOffer, vassalWish } from '../dynasty/vassals.ts';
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
  return `<div class="item ${G.realm === v.id && G.screen === 'world' ? 'on' : ''}" data-act="realm" data-a="${v.id}">${charFace(s, c, 38)}<div class="grow"><b>${realmDot(v)}</b><small>${esc(c.name)} · ${lands.map(y => y.name).slice(0, 3).join(', ')}${lands.length > 3 ? '...' : ''} · fleet ${n0(realmPower(s, v.id))}</small>${v.oath!.merge >= 0 ? `<small>Being integrated, ${n0(v.oath!.merge)}%</small>` : s.realms[v.liege].bloc?.members.includes(v.id) ? '<small class="warn">In the compact</small>' : ''}${v.oath!.plot > 5 ? meter(v.oath!.plot, 100, v.oath!.plot > 45 ? 'low' : 'mid') : ''}</div><b class="${tone(q)}"${tip('Loyalty. Below zero they start looking for a way out.')}>${signed(q)}</b></div>`;
}
/** Your vassals with their own vassals under them. */
export const vassalList = (s: State) => vassals(s, s.player).sort((a, b) => fealty(s, a) - fealty(s, b)).map(v => vassalRow(s, v) + vassals(s, v.id).map(x => `<div class="sub">${vassalRow(s, x)}</div>`).join('')).join('');

/** The institutions of the realm: where they stand, what they give, and what moves them. */
export function lawBox(s: State): string {
  const r = me(s), n = level(r), g = growth(s, r), sum = g.reduce((a, x) => a + x.v, 0), no = foundBlock(s, r), next = LAWS[n + 1];
  if (r.liege) return '';
  return `<h3${tip('What makes your realm more than a heap of promises to you in person. Every step makes all vassals, theirs included, 7 more loyal, brings in 5% more tribute, slows plots, and softens the shock when you die. Broken oaths set it back.')}>Institutions</h3>
  <div class="pips">${LAWS.slice(1).map((_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div>
  <div class="kv wrap"><b>${LAWS[n].name}</b><small>${LAWS[n].text}</small></div>
  ${next ? `<div class="kv"${tip(whyRows(g))}><span>Towards the ${next.name}</span><b>${n0(r.law?.grow ?? 0)}% <small class="${sum < 0 ? 'bad' : ''}">${sum ? `${signed(sum, 1)} a month` : ''}</small></b></div>${meter(r.law?.grow ?? 0, 100, 'neutral')}
  <div class="row wrap">${btn(`Found the ${next.name} (${foundCost(r)} cr)`, 'foundLaw', '', { off: no, cls: no ? 'mini' : 'primary', tip: next.text })}</div>` : ''}`;
}
const whyRows = (g: { v: number; text: string }[]) => g.map(x => `<div class="why"><span>${esc(x.text)}</span><b class="${tone(x.v)}">${signed(x.v, 1)}</b></div>`).join('') || 'Grows only while you have vassals.';

/** How many oaths the crown can keep, and what the vassals are doing about it together. */
export function crownState(s: State): string {
  const r = me(s), n = vassals(s, r.id).length, cap = crownReach(s, r), over = overReach(s, r), b = r.bloc, left = charter(s, r.id);
  if (!n) return lawBox(s);
  let h = `<div class="kv"${tip('Each oath past this makes every vassal 12 less loyal and lets a tenth of all tribute slip away. It grows with your ruler\'s charm, an envoy on the council, and one more for every 5 systems of your own realm. Integrate a vassal to free a place and grow that number.')}><span>Oaths you can keep</span><b class="${over ? 'bad' : ''}">${n} of ${cap}</b></div>`;
  if (left > 0) h += `<div class="kv"${tip('Nobody can be integrated until it runs out.')}><span>Charter</span><b>${Math.ceil(left / YEAR)} more years</b></div>`;
  if (b) {
    const cost = splitCost(s, r), lead = s.realms[b.leader];
    h += `<div class="alert bad" style="cursor:default"><b>${esc(blocName(s, r))}</b><br>${b.members.map(m => realmDot(s.realms[m], s.dyns[s.realms[m].dyn].name)).join(' ')}<br><small>Led by ${esc(ruler(s, lead).name)}. Together ${blocRatio(s, r) >= 1.5 ? `${n0(blocRatio(s, r))} times` : `${n0(100 * blocRatio(s, r))}% of`} the strength you could count on.</small>
    <div${tip('Grows while they are above 40% of your strength, faster when you are at war. At 100 they demand a charter, or all leave at once.')}>${meter(b.heat, 100, b.heat > 60 ? 'low' : 'mid')}</div>
    <div class="row wrap">${btn(`Buy ${esc(ruler(s, lead).name)} off (${cost} cr)`, 'blocSplit', '', { cls: 'mini', off: r.credits < cost ? `Needs ${cost} credits` : '', tip: 'The leader walks out, and the others never forgive it.' })}${btn('Sign a charter', 'blocCharter', '', { cls: 'mini', tip: `Light tribute, help only when you are attacked, wars of their own, and no integration for ${CHARTER_YEARS} years.` })}</div></div>`;
  }
  return h + lawBox(s);
}
function drawIn(s: State, v: Realm): string {
  const o = v.oath!, cost = mergeCost(s, v), rate = mergeRate(s, v), n = held(s, v.id).length, no = mergeBlock(s, v);
  const why = tip('Their worlds become part of your own realm under them as a governor, and their best fleet joins yours. Your own joined-up land is worth more per world, and it frees an oath. The other vassals will not like watching it.');
  const time = rate > 0 ? `about ${(100 / rate / 4).toFixed(1)} years at ${cost * 4} credits a year` : 'stands still while their loyalty is below zero';
  if (o.merge >= 0) return `<h3${why}>Integration <b>${n0(o.merge)}%</b></h3>${meter(o.merge, 100, 'neutral')}<p class="soft wrap">${rate > 0 ? `About ${((100 - o.merge) / rate / 4).toFixed(1)} more years at ${cost * 4} credits a year. Half as fast while they are at war.` : 'Standing still: their loyalty is below zero.'}</p><div class="row">${btn('Call it off', 'mergeStop', v.id, { cls: 'mini' })}</div>`;
  return `<h3${why}>Integration</h3><p class="soft wrap">Make ${n === 1 ? 'this world' : `these ${n} worlds`} part of your own realm: ${time}. A better steward, family ties and loyalty make it faster.${crowded(s, me(s)) > 1 ? ` <span class="warn">You govern more worlds than you can keep an eye on, so it takes ${n0(crowded(s, me(s)) * 100 - 100)}% longer. They may be worth more as a vassal.</span>` : ''}</p><div class="row wrap">${btn('Begin to integrate', 'mergeGo', v.id, { cls: 'primary', off: no })}${no ? `<small class="warn">${esc(no)}</small>` : ''}</div>`;
}

/** The oath, its terms, and what you can ask, on the card of a vassal's ruler. */
export function subCard(s: State, v: Realm): string {
  const top = s.realms[v.liege], q = fealty(s, v);
  return `<div class="alert info" style="cursor:default">Sworn to ${realmDot(top)}, who is sworn to you. They pay ${esc(top.name)}, who passes part of it on. ${esc(ruler(s, v).name)} may hold no vassals: that ends here.</div><h3>Loyalty to ${esc(top.name)} <b class="${tone(q)}">${signed(q)}</b></h3>${whyList(oathReasons(s, v))}`;
}
export function oathCard(s: State, v: Realm): string {
  const o = v.oath!, q = fealty(s, v), c = ruler(s, v), strong = standing(s, v), full = TRIBUTE[o.tax];
  const pick = (k: 'tax' | 'duty' | 'wars', now: number, names: string[], tips: string[]) => `<div class="seg wrap">${names.map((n, i) => btn(n, 'oath', `${v.id}:${k}`, { b: i, cls: `mini ${now === i ? 'on' : ''}`, tip: tips[i] })).join('')}</div>`;
  return `<div class="alert info" style="cursor:default">Vassal of ${the(me(s).name)}. ${esc(c.name)} rules these worlds alone: builds, orders the fleet, and has a court and a mind of ${c.fem ? 'her' : 'his'} own.${vassals(s, v.id).length ? ` Sworn to them: ${vassals(s, v.id).map(x => esc(x.name)).join(', ')}.` : ''} They may hold ${holdMax(s, v)} vassal${holdMax(s, v) === 1 ? '' : 's'} of their own${level(me(s)) < 4 ? ', more as your institutions grow' : ''}.</div>
  <h3>Loyalty <b class="${tone(q)}">${signed(q)}</b></h3>${whyList(oathReasons(s, v))}
  <div class="kv wrap"${tip('Fills while loyalty is below zero. At 100 they come to you with a demand, or leave.')}><span>Thinking of leaving</span><b class="${o.plot > 45 ? 'bad' : ''}">${n0(o.plot)}</b></div>${meter(o.plot, 100, o.plot > 45 ? 'low' : 'neutral')}
  <h3>The oath</h3>
  <div class="term"><small>Tribute</small>${pick('tax', o.tax, ['Light', 'Fair', 'Heavy'], TRIBUTE.map(t => `${Math.round(t * 100)}% of everything they make, in credits`))}
  ${o.dues < full - 0.005 ? `<small class="warn"${tip('Above 35% of your strength a vassal starts to hold tribute back. That is why they arm.')}>${strong > 0.35 ? `They are ${n0(strong * 100)}% as strong as you` : 'You have more oaths than you can keep'}, so only ${n0(o.dues * 100)}% arrives.</small>` : ''}
  </div><div class="term"><small>Fights for you</small>${pick('duty', o.duty, ['Never', 'When attacked', 'Always'], ['They stay home when you are at war.', 'They come when somebody attacks you.', 'They come to every war of yours, also the ones you start.'])}
  </div><div class="term"><small>Wars of their own</small>${pick('wars', Number(o.wars), ['Forbidden', 'Allowed'], ['They ask you first, and the answer is no.', 'They may attack others and keep what they win. You are not dragged in. They never attack a house you have a pact with, one you guarantee, or one you marked as off limits.'])}</div>
  ${ownWars(s, v).map(w => `<div class="alert bad" style="cursor:default">At war with ${w.def.map(d => esc(s.realms[d].name)).join(', ')}, ${esc(goalText(s, w))}.<div class="row">${btn('Call them off', 'callOff', v.id, { cls: 'mini', tip: 'The war ends as if nothing had happened. They will hold it against you for some years (-14).' })}</div></div>`).join('')}
  <p class="soft wrap">What would help most: ${WISH[vassalWish(s, v)]}. Asking for more than before costs you some goodwill.</p>
  ${urgeBox(s, v)}
  ${patrons(s, v).length ? `<h3${tip('They answer to that vassal from now on, who answers to you. It frees an oath, and part of their tribute still reaches you. The one who gets them is pleased, the one handed over is not.')}>Put them under another vassal</h3><div class="row wrap">${patrons(s, v).map(x => btn(esc(x.name), 'putUnder', v.id, { b: x.id, cls: 'mini' })).join('')}</div>` : ''}
  ${drawIn(s, v)}
  <h3>Ask of them</h3>${ask('Send me ships', 'askShips', v.id, shipsOffer(s, v))}
  <div class="row wrap">${btn('Give them a world', 'cedeList', v.id, { tip: 'One of the worlds you rule yourself. They will remember it.' })}${btn('Release them', 'letGo', v.id, { cls: 'danger', tip: 'They become a free realm and think well of you for it.' })}</div>`;
}
/** Vassals serve you; neighbours under your crown are not a border. */
export const own = (s: State, id: number) => id === s.player || sameCrown(s, id, s.player);

Object.assign(acts, {
  callOff: (a: string) => { const v = G.s.realms[Number(a)]; if (v?.liege === G.s.player && callOff(G.s, v)) toast(`${v.name} breaks off its war.`); },
  oath: (a: string, b: string) => { const [id, k] = a.split(':'), v = G.s.realms[Number(id)]; if (v?.liege === G.s.player) setOath(G.s, v, k as 'tax' | 'duty' | 'wars', Number(b)); },
  mergeGo: (a: string) => { const v = G.s.realms[Number(a)]; if (v?.liege === G.s.player) { const no = startMerge(G.s, v); toast(no || `${ruler(G.s, v).name} will be drawn into your realm.`, no ? 'no' : ''); } },
  mergeStop: (a: string) => { const v = G.s.realms[Number(a)]; if (v?.liege === G.s.player && v.oath) v.oath.merge = -1; },
  blocSplit: () => { const r = me(G.s); if (r.bloc && r.credits >= splitCost(G.s, r)) splitBloc(G.s, r); },
  blocCharter: () => { const r = me(G.s); if (r.bloc) open(() => `<h2>Sign the charter?</h2><p>The members pay light tribute, come only when you are attacked, and may wage their own wars. None of your vassals can be integrated for ${CHARTER_YEARS} years, and they will not band together again in that time.</p><div class="row end">${btn('Not yet', 'close')}${btn('Sign', 'blocSign', '', { cls: 'primary' })}</div>`, 'small'); },
  blocSign: () => { const r = me(G.s); if (r.bloc) grantCharter(G.s, r); close(); },
  putUnder: (a: string, b: string) => { const s = G.s, v = s.realms[Number(a)], x = s.realms[Number(b)]; if (v?.liege === s.player && patrons(s, v).includes(x)) { place(s, v, x); toast(`${v.name} answers to ${x.name} now.`); } },
  foundLaw: () => { const no = found(G.s, me(G.s)); toast(no || `${me(G.s).name} founds its ${LAWS[level(me(G.s))].name}.`, no ? 'no' : ''); },
  letGo: (a: string) => { const v = G.s.realms[Number(a)]; if (v) open(() => `<h2>Release ${esc(v.name)}?</h2><p>They become a free realm: no tribute, no ships, and no say of yours in what they do. ${esc(ruler(G.s, v).name)} will think better of you (+25).</p><div class="row end">${btn('Keep them', 'close')}${btn('Release them', 'letGoYes', a, { cls: 'danger' })}</div>`, 'small'); },
  letGoYes: (a: string) => { const v = G.s.realms[Number(a)]; if (v?.liege === G.s.player) letGo(G.s, v); close(); },
});
