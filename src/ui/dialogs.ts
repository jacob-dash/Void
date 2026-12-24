// Dialogs: decisions, war, the peace table, and what comes before and after a battle.

import {
  TITAN, alive, alloyCost, screened, enemiesOf, fullName, me, pact, type Char, place, vassals, near, realmPower, ruler, type Goal, type Pending, type Side, type State, type War,
} from '../dynasty/core.ts';
import { claims, warBlock } from '../dynasty/actions.ts';
import { choose, viewEvent } from '../dynasty/events.ts';
import { opinion, sum } from '../dynasty/people.ts';
import { pretenders } from '../dynasty/houses.ts';
import { declare, pickTerms, warGoal } from '../dynasty/politics.ts';
import { canKneel, spoils, turns, crossfire, favour, goalText, makePeace, noTerms, peaceReasons, sideOf, sideShips, termCost, wardFrom, withdraw, type Report, type Terms } from '../dynasty/war.ts';
import { PROMISE, candidate, claimOn, hosted, promiseOffer, throneCost } from '../dynasty/claims.ts';
import { fearful, pactsOf, raids, torn } from '../dynasty/pacts.ts';
import { wouldTurn } from './affairs.ts';
import { sidePower } from '../battle/setup.ts';
import type { SideInfo } from '../battle/ui/hud.ts';
import { G, acts, btn, close, esc, fig, fleetList, many, meter, n0, tip, open, realmDot, signed, toast, tone, whyList } from './ctx.ts';
import { charFace, face, resFace } from './portrait.ts';

// ---- Decisions ---------------------------------------------------------------------------

export function eventModal(s: State): string {
  const e = s.events[0], v = viewEvent(s, e);
  if (!v) return '';
  return `<div class="modal"><div class="faces">${v.faces.filter(id => s.chars[id]).slice(0, 4).map(id => { const c = s.chars[id]; return fig(s, c, c.id === me(s).ruler ? 'you' : s.dyns[c.dyn]?.name ?? '', 92); }).join('')}${(v.folk ?? []).map(id => s.station.people.find(p => p.id === id)).map(p => (p ? `<div class="fig">${resFace(s, p, 92)}<b>${esc(p.name)}</b><br>${p.knack}</div>` : '')).join('')}</div>
  <h2>${esc(v.title)}</h2><p>${esc(v.text)}</p>${v.opts.map((o, i) => `<button class="opt" data-act="opt" data-a="${i}" data-b="${e.id}" ${o.off ? 'disabled' : ''}><b>${esc(o.label)}</b>${o.off || o.hint ? `<small>${esc(o.off || o.hint || '')}</small>` : ''}</button>`).join('')}</div>`;
}
acts.opt = (a, b) => {
  const s = G.s, e = s.events[0];
  if (!e || e.id !== Number(b)) return;
  const v = viewEvent(s, e), from = s.log.length;
  choose(s, e, Number(a));
  if (v?.screen?.startsWith('peace:') && a === '0') { acts.peace(v.screen.slice(6), ''); return; }
  const to = v?.opts[Number(a)]?.screen;
  if (to?.startsWith('map:')) acts.sys(to.slice(4), '');
  const l = s.log[s.log.length - 1];
  if (s.log.length > from && l) toast(l.text, l.kind);
};

// ---- War ------------------------------------------------------------------------------------

let goal: Goal | null = null;
acts.claimWar = (a, b) => acts.war(a, b);
acts.war = (a, b) => {
  const s = G.s, r = s.realms[Number(a)];
  if (warBlock(s, r)) return;
  const sworn_ = () => !!s.league && s.league.target === r.id && s.league.members.includes(s.player);
  const press = (c: Char): Goal => ({ kind: 'throne', who: c.id, oath: 0 }), hosts = hosted(s, s.player).filter(x => x.realm.id === r.id), named = hosts.find(x => x.c.id === Number(b));
  goal = sworn_() ? { kind: 'league' } : named ? press(named.c) : warGoal(s, s.player, r.id);
  open(() => {
    if (!r.alive) return '';
    const list = claims(s, r).slice(0, 6), both = pactsOf(s, r.id).map(x => s.realms[x]).filter(o => pact(s, o.id, s.player)), friends = pactsOf(s, r.id).filter(x => x !== s.player).map(x => s.realms[x]).filter(o => !both.includes(o) || torn(s, o, me(s), r)), next = raids(s, me(s)) + 1, scared = next > 1 ? fearful(s, me(s), r).filter(o => !pactsOf(s, r.id).includes(o.id)) : [];
    const sworn = [...vassals(s, r.id), ...(r.liege && r.liege !== s.player ? [s.realms[r.liege], ...vassals(s, r.liege).filter(v => v.id !== r.id)] : [])];
    friends.push(...sworn);
    const mine = realmPower(s, s.player), theirs = realmPower(s, r.id) + friends.reduce((n, f) => n + realmPower(s, f.id), 0);
    const row = (on: boolean, act: string, b: string | number, t: string, sub: string) => `<div class="check ${on ? 'on' : ''}" data-act="${act}" data-a="${b}"><i></i><div class="grow">${t} <small>${sub}</small></div></div>`;
    return `<div class="head">${charFace(s, ruler(s, r), 72)}<div class="grow"><h2>War on ${esc(r.name)}</h2><small>Your strength ${n0(mine)}, theirs ${n0(theirs)}${friends.length ? ` with ${friends.map(f => esc(f.name)).join(', ')}` : ''}</small></div></div>
    <h3>What for?</h3>${sworn_() ? '' : hosts.map(({ c, strong }) => {
      const on = goal?.kind === 'throne' && goal.who === c.id, n = strong ? wouldTurn(s, r) : 0;
      return row(on, 'aim', `throne:${c.id}`, `Put ${esc(c.name)} on their throne`, `${strong ? `strong claim${n ? `, ${n} of their vassals would change sides` : ''}` : 'weak claim'}`)
        + (on ? `<div class="promise">${PROMISE.map((p, i) => { const o = promiseOffer(s, c, me(s), i); return `<div class="check ${goal?.kind === 'throne' && goal.oath === i ? 'on' : ''} ${o.ok ? '' : 'off'}" ${o.ok ? `data-act="promise" data-a="${i}"` : ''}${tip(whyList(o.reasons))}><i></i><div class="grow">${esc(c.name)} ${o.ok ? 'swears' : 'will not swear'}: <b>${p.name}</b><small style="display:block">${p.text}</small></div></div>`; }).join('')}</div>` : '');
    }).join('')}${sworn_() ? row(true, 'none', '', 'March with the coalition', `${s.league!.members.filter(m => m !== s.player).map(m => esc(s.realms[m].name)).join(', ')} join in on the first day`) : list.map(id => { const y = s.systems[id]; return row(goal?.kind === 'claim' && goal.sys === id, 'aim', id, y.name, `${y.kind}, richness ${y.rich}${near(s, id).some(n => s.systems[n].owner === s.player) ? ', on your border' : ''}`); }).join('')}
    ${sworn_() ? '' : row(goal?.kind === 'fealty', 'aim', 'fealty', 'Make them kneel', 'They keep their lands and become your vassal')}
    <p>${sworn_() ? 'Win clearly and their strongest governor breaks loose as well. Unhappy vassals of theirs may change sides at once.' : 'The system you name is cheap to ask for at the peace table. Everything else costs more.'} ${r.liege === s.player ? '<span class="bad">They are your vassal. Your other vassals will not forget it.</span>' : ''}${pact(s, r.id, s.player) ? '<span class="bad">You have a pact with them. Everyone will hear that you broke it.</span>' : ''}${both.map(o => ` <span class="bad">${esc(o.name)} is sworn to you both, and will ${friends.includes(o) ? 'fight for them' : 'stay out of it'}.</span>`).join('')}${next > 1 && !sworn_() ? ` <span class="warn">This would be war number ${next} that you began in eight years. Their neighbours and your friends are counting.${scared.length ? ` ${scared.map(o => esc(o.name)).join(' and ')} may come to their help, for fear of being next.` : ''}</span>` : ''}</p>
    <div class="row end">${btn('Not now', 'close')}${btn('Declare war', 'warYes', r.id, { cls: 'primary', off: goal ? '' : 'Choose a reason' })}</div>`;
  });
};
acts.aim = a => { goal = a === 'fealty' ? { kind: 'fealty' } : a.startsWith('throne:') ? { kind: 'throne', who: Number(a.slice(7)), oath: 0 } : { kind: 'claim', sys: Number(a) }; };
acts.promise = a => { if (goal?.kind === 'throne') goal = { ...goal, oath: Number(a) }; };
acts.warYes = a => { const r = G.s.realms[Number(a)]; if (goal && declare(G.s, G.s.player, r.id, goal)) { close(); G.screen = 'map'; toast(`You are at war with ${r.name}.`, 'war'); } };

// ---- Peace ------------------------------------------------------------------------------------

let terms: Terms = noTerms();
/** Choosing who takes the beaten ruler's chair. */
let crown = false;
function crownList(a: string): string {
  const s = G.s, w = s.wars.find(x => x.id === Number(a));
  if (!w) return '';
  const foe = s.realms[foeOf(s, w)], boss = ruler(s, me(s));
  const right = (c: Char) => { const x = claimOn(c, foe.id); return x ? `<span class="${x.strong ? 'ok' : ''}">${x.strong ? 'strong' : 'weak'} claim</span>` : c.dyn === foe.dyn ? 'their own blood' : c.dyn === me(s).dyn ? 'your family' : 'your court'; };
  return `<h2>Who takes the chair of ${esc(foe.name)}?</h2><p>${esc(ruler(s, foe).name)} is led away to your cells. Whoever you choose rules in their place as your vassal: tribute, and ships in your wars. Their governors will not like a stranger, and a vassal who stops liking you may leave. One of their own blood sits more safely, and somebody with a claim costs you far less to ask for.</p><div class="list">${pretenders(s, foe).map(c => `<div class="item ${terms.install === c.id ? 'on' : ''}" data-act="crownPick" data-a="${c.id}">${charFace(s, c, 46)}<div class="grow"><b>${esc(fullName(s, c))}</b><small>${right(c)} · ${c.traits.join(', ')}</small></div><small style="text-align:right">Costs ${throneCost(s, w.goal, foe.id, c.id)}<br>Charm ${c.skills.charm}, thinks ${signed(opinion(s, c, boss))} of you</small></div>`).join('') || '<small>Nobody fit is free. Someone of age without lands, from your court or from theirs if they like you.</small>'}</div><div class="row end">${btn('Back', 'crownPick', 0)}</div>`;
}
acts.crown = () => { if (terms.install) terms.install = 0; else crown = true; };
acts.crownPick = a => { terms.install = Number(a); if (terms.install) terms.kneel = false; crown = false; };
const foeOf = (s: State, w: War) => (sideOf(w, s.player) === 1 ? w.def[0] : w.att[0]);
acts.peace = a => {
  terms = noTerms(); crown = false;
  const at = G.s.wars.find(x => x.id === Number(a)), king = at && at.att[0] === G.s.player ? candidate(G.s, at.goal) : undefined;
  if (king && at && favour(at, G.s.player) > 0) terms.install = king.id;
  open(() => {
    if (crown) return crownList(a);
    const s = G.s, w = s.wars.find(x => x.id === Number(a));
    if (!w) return '';
    const foe = s.realms[foeOf(s, w)], lead = (sideOf(w, s.player) === 1 ? w.att : w.def)[0], b = ruler(s, foe), v = favour(w, s.player);
    if (lead !== s.player) return `<h2>${esc(s.realms[lead].name)} leads this war</h2><p>You joined to help them. They will make the peace, and you will be part of it. The war stands at <b class="${tone(v)}">${signed(v)}</b>.</p><div class="row end">${btn('Close', 'close')}</div>`;
    const why = peaceReasons(s, w, s.player, foe.id, terms), t = sum(why), ok = t >= 0;
    const row = (on: boolean, act: string, x: string | number, text: string, cost: number, off = '') => `<div class="check ${on ? 'on' : ''} ${off ? 'off' : ''}" ${off ? '' : `data-act="${act}" data-a="${x}"`}><i></i><div class="grow">${text}${off ? ` <small>${off}</small>` : ''}</div><b class="num">${cost}</b></div>`;
    const cost = (k: Partial<Terms>) => termCost(s, w, { ...noTerms(), ...k }, foe.id), best = terms.install || pretenders(s, foe).map(c => ({ id: c.id, n: throneCost(s, w.goal, foe.id, c.id) })).sort((p, q) => p.n - q.n)[0]?.id || 0;
    const lands = spoils(s, w, foe.id).sort((p, q) => cost({ systems: [p.id] }) - cost({ systems: [q.id] }));
    const ward = wardFrom(s, foe), theirs = v < 0 ? pickTerms(s, w, foe.id, s.player) : null;
    const wants = theirs ? [...theirs.systems.map(id => s.systems[id].name), theirs.gold ? 'credits' : '', theirs.tribute ? 'five years of tribute' : '', theirs.ward ? 'a ward from your family' : ''].filter(Boolean).join(', ') || 'nothing, just an end to it' : '';
    return `<div class="head">${charFace(s, b, 76)}<div class="grow"><h2>Peace with ${esc(foe.name)}</h2><small>${esc(fullName(s, b))}. This war is ${esc(goalText(s, w))} and stands at <b class="${tone(v)}">${signed(v)}</b>.</small></div></div>
    <div class="versus"><div><h3>You ask for</h3><div class="list">${terms.kneel ? '' : lands.map(y => row(terms.systems.includes(y.id), 'askSys', y.id, `${y.name} <small>${turns(s, y.id) ? `${esc(turns(s, y.id)!.name)} becomes your vassal` : y.owner !== foe.id ? `held by ${esc(s.realms[y.owner].name)}` : y.kind}${y.occ ? ', occupied' : ''}</small>`, cost({ systems: [y.id] }))).join('')}
      ${row(terms.gold, 'askFor', 'gold', 'Reparations', 10)}${row(terms.tribute, 'askFor', 'tribute', 'Tribute for five years', 12)}${row(terms.ward, 'askFor', 'ward', ward ? `${esc(ward.name)} as a ward` : 'A ward', 14, ward ? '' : 'nobody to send')}
      ${row(!!terms.install, 'crown', '', terms.install ? `${esc(fullName(s, s.chars[terms.install]))} takes their chair` : 'Put your own candidate in their chair', throneCost(s, w.goal, foe.id, best), w.goal.kind === 'league' ? 'not in a League war' : '')}
      ${row(terms.kneel, 'askFor', 'kneel', 'Become your vassal', 45, canKneel(s, s.player, foe.id) ? '' : 'still too strong')}</div><small>A ward is a hostage. While you hold one, they will not attack you.</small></div>
    <div><h3>Will ${esc(b.name)} sign?</h3>${whyList(why)}<div class="kv" style="border-top:1px solid var(--line);margin-top:6px;padding-top:6px"><b>${ok ? 'Yes' : 'No'}</b><b class="${tone(t)}">${signed(t)}</b></div>${ok && v > 30 && termCost(s, w, terms, foe.id) < v * 0.4 ? '<small class="ok">Asking for so little will be remembered as mercy.</small>' : ''}</div></div>
    ${theirs ? `<div class="alert bad wrap" data-act="yield" data-a="${w.id}">They would stop now for: ${esc(wants)}. Click to accept.</div>` : ''}
    <div class="row end wrap">${btn('Keep fighting', 'close')}${btn('Sign', 'sign', w.id, { cls: 'primary', off: ok ? '' : 'They would refuse' })}</div>`;
  }, 'wide');
};
acts.askSys = a => { const id = Number(a); terms.systems = terms.systems.includes(id) ? terms.systems.filter(x => x !== id) : [...terms.systems, id]; };
acts.askFor = a => { const k = a as 'gold' | 'tribute' | 'ward' | 'kneel'; terms[k] = !terms[k]; if (k === 'kneel' && terms.kneel) terms = { ...noTerms(), kneel: true }; else if (k !== 'kneel') terms.kneel = false; };
const settle = (w: War, win: number, lose: number, t: Terms) => { makePeace(G.s, w, win, lose, t); close(); G.s.goals.deal = true; toast(G.s.log[G.s.log.length - 1].text); };
acts.sign = a => {
  const s = G.s, w = s.wars.find(x => x.id === Number(a));
  if (w && sum(peaceReasons(s, w, s.player, foeOf(s, w), terms)) >= 0) settle(w, s.player, foeOf(s, w), terms);
};
acts.yield = a => {
  const s = G.s, w = s.wars.find(x => x.id === Number(a)), t = w && pickTerms(s, w, foeOf(s, w), s.player);
  if (w && t) settle(w, foeOf(s, w), s.player, t);
};

// ---- Before a battle -----------------------------------------------------------------------------

const reaver = { genes: [0.55, 0.2, 0.5, 0.4, 0.8, 0.9, 0.7, 0.9, 0.5, 0.5, 0.9, 0.1], fem: false, years: 45, color: '#8a847a', scar: true, worker: true };
export function sideInfo(s: State, d: Side, size = 52): SideInfo {
  const r = s.realms[d.realm], c = s.chars[d.cmd], ok = alive(c);
  return { house: r.name, color: r.color, name: ok ? fullName(s, c) : r.reaver ? 'A nameless captain' : 'No commander', note: ok ? `command ${c.skills.command}` : '', face: ok ? charFace(s, c, size) : r.reaver ? face(reaver, size) : '' };
}
export function odds(p: Pending): string {
  const q = p.a.power / Math.max(1, p.b.power);
  return q > 1.8 ? 'You should win this easily.' : q > 1.2 ? 'The odds are with you.' : q > 0.85 ? 'This could go either way.' : q > 0.6 ? 'The odds are against you. Good command could still win it.' : 'You will probably lose. Slip away, unless you must hold here.';
}
export function battleModal(s: State, p: Pending): string {
  const side = (d: Side) => {
    const i = sideInfo(s, d, 72), k = sidePower(s, d);
    return `<div><div class="head">${i.face}<div class="grow"><b>${realmDot(s.realms[d.realm])}</b><br><small>${esc(i.name)}${i.note ? `, ${i.note}` : ''}</small></div></div>${fleetList(sideShips(s, d))}${d.help.map(h => { const f = s.fleets.find(x => x.id === h.id); return f ? `<small class="ok" style="display:block">${esc(f.name)} comes in from ${s.systems[h.sys].name}</small>` : ''; }).join('')}${d.help.length ? `<small style="display:block">Crossfire +${n0(crossfire(d) * 100)}%</small>` : ''}<div class="kv" style="border-top:1px solid var(--line);margin-top:4px;padding-top:4px"><span>Fighting strength</span><b>${n0(d.power)}</b></div><small class="${k < 0.8 ? 'bad' : ''}">${signed((k - 1) * 100)}% from commander, crews, supply and position</small></div>`;
  };
  const mine = p.a.realm === s.player ? p.a : p.b, big = sideShips(s, mine), alone = screened(big), n = Math.round(big[TITAN]);
  const risk = n || alone < 0.97 ? `<div class="alert ${alone < 0.97 ? 'bad' : ''}" style="cursor:default">${n ? `${n} titan${n > 1 ? 's' : ''} at stake. Each one lost is ${alloyCost(TITAN)} alloy, up to 12 war score, and a blow the whole realm feels.` : ''} ${alone < 0.97 ? `Too few small ships around the great ones: left to the captains, they fight at ${n0(alone * 100)}%.` : ''}</div>` : '';
  return `<div class="modal wide"><h2>Battle ${place(s, p)}</h2>${risk}<p>${odds(p)}${p.lane ? ' You ran into each other out on the lane: no walls and no garrison, for anyone.' : ''}</p><div class="versus">${side(p.a)}${side(p.b)}</div>
  <button class="opt" data-act="fight"><b>Command the battle</b><small>You take the fleet yourself. Two or three minutes, less at higher speed.</small></button>
  <button class="opt" data-act="leave"><b>Leave it to ${alive(s.chars[p.a.cmd]) ? esc(s.chars[p.a.cmd].name) : 'the captains'}</b><small>The same battle, fought without you.</small></button>
  <button class="opt" data-act="slip"><b>Slip away</b><small>Lose about 7% of the ships and fall back. Costs a little war score.</small></button></div>`;
}
acts.slip = () => { if (G.s.battle) withdraw(G.s, G.s.battle); };

export interface After { r: Report; lost: string[]; war: number }
/** The report counts titans as winner and loser; the player reads them as ours and theirs. */
const titanLine = (r: Report) => {
  if (!r.titans?.some(n => n > 0)) return '';
  const [ours, theirs] = r.won ? r.titans : [r.titans[1], r.titans[0]];
  const text = [ours ? `You lost ${many(ours, 'titan')}. Everybody will hear about it.` : '', theirs ? `They lost ${many(theirs, 'titan')}. The whole galaxy talks about it.` : ''];
  return `<div class="alert ${ours ? 'bad' : 'info'}" style="cursor:default">${text.filter(Boolean).join(' ')}</div>`;
};
export function reportModal(s: State, a: After): void {
  const { r } = a, foe = s.realms[r.won ? r.loser : r.winner];
  const w = s.wars.find(x => x.id === a.war), v = w ? favour(w, s.player) : 0;
  open(() => `<h2>${r.won ? 'Victory' : 'Defeat'} ${place(s, r)}</h2>
    <div class="versus wrap">${[0, 1].map(k => `<div><b>${realmDot(k ? foe : me(s))}</b><div class="kv wrap"><span>${r.after[k]} of ${r.before[k]} ships left</span></div>${meter(r.after[k], Math.max(1, r.before[k]))}</div>`).join('')}</div>
    ${titanLine(r)}
    ${r.fate.length ? `<h3>People</h3><div class="faces">${r.fate.map(f => fig(s, s.chars[f.who], f.what, 80)).join('')}</div>` : ''}
    ${r.cover ? `<p>${esc(r.cover)} covered ${r.won ? 'their' : 'your'} retreat: ${r.saved} ships got away that would have been lost.</p>` : r.won ? '' : '<p>No other fleet of yours was within two jumps to cover the retreat, so the stragglers were run down.</p>'}
    ${a.lost.length ? `<p>${esc(a.lost.join(', '))} from your worlds did not come home. Their friends will take it hard.</p>` : ''}
    ${r.loot ? `<p>Your crews strip the wrecks: ${r.loot} credits and ${Math.round(r.loot * 0.4)} alloy.</p>` : ''}
    ${w ? `<p>The war with ${esc(foe.name)} now stands at <b class="${tone(v)}">${signed(v)}</b> (${signed(r.won ? r.score : -r.score)} from this battle). ${r.won ? `${esc(ruler(s, foe).name)} thinks of you at ${signed(opinion(s, ruler(s, foe), ruler(s, me(s))))}.` : 'Your survivors are falling back.'}</p>` : foe.reaver && r.won && !r.lane && s.systems[r.sys].owner !== s.player ? '<p>Hold the system for 6 days to claim it.</p>' : ''}
    <div class="row end">${r.won ? '' : btn('Rebuild the fleet', 'yard')}${w && enemiesOf(s, s.player).length ? btn('Peace table', 'peace', w.id) : ''}${btn('Continue', 'close', '', { cls: 'primary' })}</div>`, '', true);
}
