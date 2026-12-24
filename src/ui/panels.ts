// Side panels and the top bar for the galaxy.

import {
  crown, flagship, governed, grasp, reachOf, screened, serves, under, CLS_NAME, CLS_USE, JUMP, YEAR, allied, direct, enemiesOf, fleetPower, fullName, grip, held, hostile, me, near, points, realmPower,
  ruler, shipCount, strain, supplyCap, supplyFrac, sameCrown, vassals, warsOf, bulk, wingCount, yearText, type Build, type Fleet, type State, type Sys,
} from '../dynasty/core.ts';
import { HOLDS } from '../dynasty/gen.ts';
import { LAWS, foundBlock, level } from '../dynasty/law.ts';
import { buyRow } from './affairs.ts';
import { FORT, PLAN, barredBy, covered, garrCap, gate, levelOf, maxOf, nameOf, planned, queueBlock, zoneOf, reach, sealed, shield, shields, siegeForecast } from '../dynasty/worlds.ts';
import { PEOPLES, bond, cultOf } from '../dynasty/culture.ts';
import { holdout, orbitOf, yearsText } from '../dynasty/ground.ts';
import { cultureBox, holdBox, peopleBox } from './ground.ts';
import { GIVES, KIND, fortName, richText, siegeText } from './planet.ts';
import { GUARD, front, fronts, type Front } from '../dynasty/fronts.ts';
import { command, halve, split } from '../dynasty/actions.ts';
import {
  CLAIM, DEPOT_CAP, DEPOT_REACH, PILE_CAP, appetite, fedHere, atHome, depotFor, guardCap, lostWings, payOf, haulersBusy, haulersNeeded, huntTick, jumps, orderFleet, storeCap, yieldOf,
} from '../dynasty/economy.ts';
import { loyalty } from '../dynasty/people.ts';
import { joinFleets, revoke } from '../dynasty/politics.ts';
import { GOALS } from '../dynasty/sim.ts';
import { aboard, beds, berths } from '../dynasty/station.ts';
import { RANKS, askText, giveBlock, giveGoods, rankOf, refuse } from '../dynasty/asks.ts';
import { boiling, fitFleet, sendBlock, sendFleet, settleYears, skim } from '../dynasty/order.ts';
import { weight } from '../dynasty/politics.ts';
import { disband, favour, siegeDays, sideOf } from '../dynasty/war.ts';
import { G, acts, btn, close, esc, fig, go, link, meter, n0, open, realmDot, signed, tip, toast, tone, whyList, wingTip, the } from './ctx.ts';
import { GOOD_COLOR } from './galaxy.ts';
import { charFace } from './portrait.ts';
import { strength, yardLine } from './yard.ts';
import { autoBox } from './autobox.ts';
import { own, vassalList } from './crown.ts';
import { TOLLS, controls, joined, passing, setToll, strangers, tradeIncome } from '../dynasty/trade.ts';
import { blocName, crownReach, overReach } from '../dynasty/compact.ts';
import { fealty } from '../dynasty/vassals.ts';
import { LAPSE, pactHolds, pactReasons, pactsOf } from '../dynasty/pacts.ts';

const foeOf = (s: State, id: number) => { const r = s.realms[shield(s, s.player, id).foe]; return r ? `, as seen from ${esc(r.name)}` : ''; };
/** The nearest place where this fleet can fill up: own ground, or a naval base. */
function larder(s: State, f: Fleet): Sys | undefined {
  const can = reach(s, f);
  return s.systems.filter(y => can.has(y.id) && !y.occ && (y.owner === f.realm || (y.depot > 20 && allied(s, y.owner, f.realm))) && !s.fleets.some(o => o.sys === y.id && hostile(s, o.realm, f.realm))).sort((a, b) => jumps(s, f.sys, a.id) - jumps(s, f.sys, b.id))[0];
}

// ---- Top bar --------------------------------------------------------------------------

function rate(k: string): string {
  const a = G.past[0], b = G.past[G.past.length - 1];
  if (!a || !b || b.day - a.day < 5) return '';
  const v = (b.v[k] - a.v[k]) / (b.day - a.day);
  return `<small class="${v < -0.05 ? 'bad' : ''}">${signed(v, 1)}/day</small>`;
}
export function topBar(s: State): string {
  const r = me(s), c = ruler(s, r), busy = haulersBusy(s, r.id), cap = storeCap(s, r), need = haulersNeeded(s, r);
  const res = (k: 'food' | 'ore' | 'fuel' | 'alloy' | 'credits', what: string, low = 10) =>
    `<span class="go" data-act="tab" data-a="market"${tip(`${what} Click for the market.${k === 'credits' ? '' : `<br>Stores hold ${Math.round(k === 'alloy' ? cap * 2.5 : cap)}.`}<br>The rate is your average over the last month, spending included.${k === 'credits' ? '' : `<br>Without spending: ${signed(r.flow?.[k] ?? 0, 1)} a day.`}`)}><small>${k[0].toUpperCase() + k.slice(1)}</small><b class="${r[k] < low ? 'bad' : ''}">${n0(r[k])}</b>${rate(k) || '<small>&nbsp;</small>'}</span>`;
  const urgent = held(s, r.id).filter(y => y.siege > 0 || (y.occ && y.occ !== r.id)).length + warsOf(s, r.id).length + (s.risings?.length ?? 0);
  const tab = (id: string, name: string, key: string) => btn(name, 'screen', id, { cls: G.screen === id ? 'on' : '', tip: `Key ${key}` });
  const sp = (v: number, l: string, t: string) => btn(l, 'speed', v, { cls: G.speed === v ? 'on mini' : 'mini', tip: t });
  return `<div class="me" data-act="who" data-a="${c.id}">${charFace(s, c, 40)}<div><b>${esc(fullName(s, c))}</b><small class="realmname" data-act="rename"${tip('Click to rename your realm')}>${esc(r.name)}</small></div></div>
  <div class="seg">${tab('map', `Galaxy${urgent && G.screen !== 'map' ? ` <span class="badge">${urgent}</span>` : ''}`, '1')}${tab('worlds', 'Worlds', '2')}${tab('court', 'Court', '3')}${tab('world', 'Diplomacy', '4')}${tab('log', 'Chronicle', '5')}</div>
  <div class="res">${res('food', 'Feeds your people and is half of every fleet supply.')}${res('ore', 'Smelted into alloy in your foundries.', 0)}${res('fuel', 'Runs your worlds and is half of every fleet supply.')}${res('alloy', 'Builds everything.', 0)}${res('credits', 'From trade worlds, exchanges, governors and lanes.', 0)}
  <span${tip(`They bring goods home and fill your naval bases without orders${r.autoHaul ? ', and new ones are bought when needed' : ''}.<br>${busy} flying now, ${r.haulers} owned, ${berths(s)} berths. About ${need.toFixed(1)} needed.<br>Ports make them faster. Worlds with a governor need none.`)}><small>Haulers</small><b class="${need > r.haulers + 0.4 ? 'warn' : ''}">${busy}/${r.haulers}</b><small>${need > r.haulers + 0.4 ? `need ${Math.ceil(need)}` : '&nbsp;'}</small></span></div>
  <span class="gap"></span><span class="date">${yearText(s.day)}</span>
  <div class="seg">${sp(0, '❚❚', 'Pause (Space)')}${sp(1, '1x', 'Slow: a year in three and a half minutes')}${sp(2, '2x', 'A year in a minute and a half')}${sp(3, '3x', 'Fast: a year in half a minute')}</div>${btn('Menu', 'menu')}`;
}

// ---- Alerts ----------------------------------------------------------------------------

function alerts(s: State): string {
  const r = me(s), out: string[] = [];
  const add = (cls: string, text: string, act: string, a: string | number = '', why = '') => out.push(`<div class="alert ${cls}" data-act="${act}" data-a="${a}"${tip(why)}>${text}</div>`);
  for (const y of held(s, r.id)) {
    if (y.land) continue;
    if (y.siege > 0) add('bad', `${y.name} is under siege`, 'sys', y.id);
    else if (y.occ && y.occ !== r.id) add('bad', `${y.name} is occupied by ${s.realms[y.occ].name}`, 'sys', y.id);
  }
  for (const f of s.fleets) if (f.realm === r.id && !f.fort && supplyFrac(f) < 0.25 && !fedHere(s, f) && !(f.path.length && s.systems[f.path[f.path.length - 1]].owner === r.id)) add('bad', `${esc(f.name)} is running out of supply. Click to pull it back.`, 'resupply', f.id, 'It fills up by itself anywhere on your own ground, and within two jumps of a naval base.');
  for (const y of s.systems) if (y.land && (y.owner === r.id || y.land.by === r.id)) {
    const L = y.land, def = y.owner === r.id, fight = L.regs.some(u => u.side), gone = orbitOf(s, y) !== 1;
    add(def ? 'bad' : gone ? 'bad' : 'info', `${def ? `${y.name} holds out` : `${y.name} still holds out against you`}: food for ${yearsText(L.stock)}${fight ? ', fighting on the ground' : ''}${!def && gone ? '. <b>No fleet of yours in orbit</b>' : ''}`, 'ground', y.id, def ? 'Break the blockade, send regiments once the orbit is free, or wait it out.' : 'Stay until the food runs out, or land regiments and take the seat of government.');
  }
  const send = (sys: number) => { const no = sendBlock(s, sys), f = no ? undefined : fitFleet(s, sys); return btn('Send a fleet', 'sendTo', sys, { cls: 'mini', off: no, tip: f ? `${esc(f.name)}, ${jumps(s, f.sys, sys) * JUMP} days away. It goes back to its post afterwards.` : '' }); };
  for (const x of s.risings ?? []) add('bad', `Rebels hold ${s.systems[x.sys].name}, ${Math.max(0, Math.ceil(x.until - s.day))} days until it is lost ${send(x.sys)}`, 'sys', x.sys, x.lord ? `${esc(s.chars[x.lord]?.name ?? 'Its governor')} stands behind them with the guard.` : 'People with a grudge and a few stolen hulls. One fleet is enough.');
  for (const h of s.havens ?? []) add('', `Pirates at ${s.systems[h.sys].name} take ${skim(s, h).toFixed(1)} credits a day ${send(h.sys)}`, 'sys', h.sys, 'They grow while they are left alone. Clearing them out pays 40 credits and 30 alloy. A fleet on guard within two jumps does it by itself, and keeps new ones from settling.');
  for (const y of boiling(s).slice(0, 2)) add('', `${y.name} is close to a rising ${btn('Guard it', 'calm', y.id, { cls: 'mini', off: fitFleet(s, y.id) ? '' : 'No rested fleet is free' })}`, 'enter', y.id, `Unrest ${n0(y.unrest ?? 0)}. A fleet within a jump, walls with a garrison, or a good governor stops it. Regiments stationed there help too.`);
  const now = strength(s), lost = lostWings(s, r).reduce((a, b) => a + b, 0);
  if (lost && now < r.peak * 0.7) add(now < r.peak * 0.4 ? 'bad' : '', `Your fleet is at ${n0((100 * now) / r.peak)}% of its best. Click to rebuild it.`, 'yard', '', 'Order everything you lost at once. It is built wing by wing as alloy comes in.');
  if (r.bloc) add(r.bloc.heat > 60 ? 'bad' : '', `${r.bloc.members.length} vassals stand together: the ${esc(blocName(s, r))}`, 'screen', 'court', 'Together they can demand a charter, or all leave at once. Buy the leader off, ease their oaths, or give them what they want.');
  for (const id of pactsOf(s, r.id)) { const o = s.realms[id], v = pactHolds(s, o); if (v < LAPSE) add('', `${esc(o.name)} is looking for a way out of your pact`, 'realm', id, whyList(pactReasons(s, o))); }
  if (overReach(s, r)) add('', `${vassals(s, r.id).length} vassals, but you can only keep ${crownReach(s, r)} oaths`, 'screen', 'court', 'Every one too many makes all of them less loyal. Integrate one, release one, or grow your own realm.');
  const shut = s.trade.routes.filter(x => x.cut >= 0 && [x.a, x.b].some(e => s.systems[e].owner === r.id));
  if (shut.length) { const y = s.systems[shut[0].cut]; add('', `${shut.length} of your trade roads ${shut.length > 1 ? 'are' : 'is'} cut, at ${y.name}`, 'sys', y.id, 'A shut gate or an enemy fleet is in the way. Open it by war, by a pact, or call a coalition with the others it hurts.'); }
  for (const v of vassals(s, r.id)) if (!r.bloc?.members.includes(v.id) && (v.oath!.plot > 45 || fealty(s, v) < -20)) add('', `${esc(v.name)} is thinking of leaving you`, 'realm', v.id, 'Ease their oath, pay them, or put a fleet near them.');
  if (!foundBlock(s, r)) add('info', `Your realm is ready to found its ${LAWS[level(r) + 1].name}`, 'screen', 'court', LAWS[level(r) + 1].text);
  if (governed(s, r.id) > reachOf(s, r) + 1) add('', `${governed(s, r.id)} governed worlds, but you can only watch ${reachOf(s, r)}`, 'screen', 'court', `Only ${n0(100 * grasp(s, r))}% of what governors owe arrives. Raise one of them to vassal, or give worlds to a vassal you have.`);
  for (const y of s.systems) if (y.owner > 0 && serves(s, y.owner, r.id) && (y.siege > 0 || y.occ)) add('bad', `${y.name}, held by your vassal ${esc(s.realms[y.owner].name)}, is ${y.occ ? 'occupied' : 'under siege'}`, 'sys', y.id);
  if (r.food < 14) add('bad', 'Your people are nearly out of food', 'tab', 'market', 'Buy some now, set a standing order, sign a contract, or build Dome farms.');
  if (r.fuel < 12) add('bad', 'Fuel is nearly gone', 'tab', 'market', 'Buy some now, set a standing order, sign a contract, or take a gas giant.');
  for (const f of s.fleets) {
    const to = f.path[f.path.length - 1] ?? f.sys;
    if (f.until && s.systems[to].owner === r.id) add('bad', `Raiders ${f.path.length ? 'heading for' : 'at'} ${s.systems[to].name}`, 'sys', to, 'They burn a works after a few weeks unless a fleet comes. They only go where none of yours is near.');
  }
  const st = strain(s, r);
  if (st && (r.autoBuild?.lords === false || st > 2)) add('', `You hold ${st} more than you can grip`, 'screen', 'court', `You can run ${grip(s, r)} systems yourself. Each one past that makes all of them pay less. Install a house on one and it runs itself.`);
  const need = haulersNeeded(s, r);
  if (need > r.haulers + 0.9 && r.haulers >= berths(s)) add('', `Goods are piling up: all ${berths(s)} hauler berths are taken`, 'tab', 'stations', 'Two ways out: a port on a station (3 berths, and faster lanes), or a house installed on a far world.');
  for (const id in r.lords) if (r.lords[id].plot > 45 || loyalty(s, r, Number(id)) < -20) add('', `${s.chars[id].name} is unhappy and may break away`, 'who', id);
  for (const c of Object.values(s.chars)) if (!c.died && c.heldBy === r.id && !c.ward) add('info', `You hold ${esc(fullName(s, c))} prisoner`, 'who', c.id);
  if (aboard(s).length >= beds(s)) add('info', 'Every home is taken. A city brings new people.', 'tab', 'worlds');
  if (s.league?.target === r.id) add('bad', s.league.why === 'lanes' ? `${s.league.members.length} houses are sworn to open your gates` : `A League of ${s.league.members.length} is sworn against you`, 'league');
  return out.length ? `<h3>Needs you</h3>${out.slice(0, 7).join('')}` : '';
}
/** What people want from you. Nothing happens to you if you ignore them, but they notice. */
function asks(s: State): string {
  if (!s.asks?.length) return '';
  return `<h3${tip('Requests from your governors, your vassals and your towns. Whoever you help likes you more for eight years.')}>Requests</h3>${s.asks.map(a => {
    const t = askText(s, a), y = s.systems[a.sys], pay = a.kind === 'goods' ? '' : `${a.pay} credits, `, own = y.owner === s.player, sent = a.kind === 'clear' ? sendBlock(s, Number(a.what)) : '';
    const go_ = a.kind === 'goods' ? btn('Send it', 'askGive', a.id, { cls: 'mini', off: giveBlock(s, a) }) : a.kind === 'clear' ? btn('Send a fleet', 'sendTo', a.what, { cls: 'mini', off: sent }) : a.kind === 'fleet' ? btn('Send a fleet', 'calm', a.sys, { cls: 'mini', off: fitFleet(s, a.sys) ? '' : 'No rested fleet is free', tip: `${a.got} of ${a.n} days done` }) : own ? btn(planned(y, a.what as Build) >= a.n ? 'Being built' : 'Build it', 'lay', a.sys, { b: a.what, cls: 'mini', off: planned(y, a.what as Build) >= a.n ? 'It is coming' : queueBlock(s, me(s), y, a.what as Build) }) : '';
    return `<div class="alert info" data-act="${a.kind === 'build' ? 'enter' : 'sys'}" data-a="${a.sys}"${tip(`${esc(t.text)}<br><span class="ok">${pay}+16 with ${s.chars[a.who] ? esc(t.from) : 'the people there'}</span>`)}>${esc(t.title)}<small> ${n0(Math.max(0, a.until - s.day))} days${a.kind === 'fleet' && a.got ? `, ${a.got} of ${a.n} done` : ''}</small><div class="row">${go_}${btn('No', 'askNo', a.id, { cls: 'mini', tip: 'A little disappointment now is better than silence (-4, or -8 if you never answer).' })}</div></div>`;
  }).join('')}`;
}
function wars(s: State): string {
  return warsOf(s, s.player).map(w => {
    const foe = s.realms[sideOf(w, s.player) === 1 ? w.def[0] : w.att[0]], v = favour(w, s.player);
    return `<div class="alert bad" data-act="peace" data-a="${w.id}"${tip('Open the peace table')}>War with ${esc(foe.name)} <b class="${tone(v)}" style="float:right">${signed(v)}</b></div>`;
  }).join('');
}
const fleetRow = (s: State, f: Fleet) => {
  const c = s.chars[f.cmd];
  return `<div class="item ${G.fleet === f.id ? 'on' : ''}" data-act="fleet" data-a="${f.id}">${c ? charFace(s, c, 34) : ''}<div class="grow"><b>${esc(f.name)}</b><small>${f.rout ? 'Falling back' : f.chase ? `Hunting ${esc(s.fleets.find(o => o.id === f.chase)?.name ?? 'nobody')}` : f.post >= 0 ? `On guard, ${s.systems[f.post].name}` : f.path.length ? `To ${s.systems[f.path[f.path.length - 1]].name}` : s.systems[f.sys].name}${f.auto ? ' · on its own' : ''}</small>${meter(supplyFrac(f) * 100)}</div><b class="num">${n0(fleetPower(s, f))}</b></div>`;
};
const STATE: Record<Front['state'], [string, string, string]> = {
  war: ['bad', 'war', 'You are at war.'], pact: ['ok', 'pact', 'A pact holds this border. No fleet needed.'], held: ['ok', 'held', 'What you have here is a match for them.'],
  thin: ['warn', 'thin', 'Some cover. A bold neighbour may still try.'], open: ['bad', 'open', 'Almost nothing of yours is near. That is an invitation.'],
};
export const frontTag = (f: Front) => `<span class="tag ${STATE[f.state][0]}" style="margin:0"${tip(STATE[f.state][2])}>${STATE[f.state][1]}</span>`;
function borders(s: State): string {
  const list = fronts(s, s.player).filter(f => !sameCrown(s, f.foe, s.player));
  return list.length ? `<h3${tip('Neighbours judge the border they can see. Fleets within three jumps count in full, distant ones hardly at all.')}>Borders <span class="dim">yours near / all of theirs</span></h3>${list.map(f => `<div class="item front" data-act="sys" data-a="${f.key}"${tip(`Your strength near this border: ${n0(f.cover)}<br>All of theirs: ${n0(f.threat)}<br>${STATE[f.state][2]}`)}><div class="grow"><b>${realmDot(s.realms[f.foe], s.dyns[s.realms[f.foe].dyn].name)}</b></div><small class="num">${n0(f.cover)} / ${n0(f.threat)}</small>${frontTag(f)}</div>`).join('')}` : '';
}
export function mapLeft(s: State): string {
  const goals = GOALS.filter(g => !s.goals[g.id]);
  const mine = s.fleets.filter(f => f.realm === s.player && !f.fort);
  return `${goals.length ? `<h3>First steps <span class="dim">${GOALS.length - goals.length} of ${GOALS.length} done</span></h3>${goals.slice(0, 3).map(g => `<div class="goal"><i></i><span>${g.text}</span></div>`).join('')}` : ''}
  ${warsOf(s, s.player).length ? `<h3>At war</h3>${wars(s)}` : ''}${alerts(s)}${asks(s)}
  <div class="row between"><h3>Fleets</h3>${btn('Build ships', 'yard', '', { cls: 'mini', tip: 'Key B' })}</div>${mine.map(f => fleetRow(s, f)).join('') || '<small>You have no fleet. Build ships to start a new one.</small>'}${yardLine(s)}
  ${autoBox(s)}
  ${vassals(s, s.player).length ? `<h3>Vassals</h3>${vassalList(s)}` : ''}
  ${borders(s)}
  ${Object.keys(me(s).lords).length && enemiesOf(s, s.player).length ? `<div class="wrap">${btn('Call the banners', 'banners', '', { tip: 'Loyal governors send their guard to war until peace.' })}</div>` : ''}`;
}

// ---- Selection on the map ----------------------------------------------------------------

export function mapRight(s: State): string {
  const f = s.fleets.find(x => x.id === G.fleet);
  if (f) return fleetPanel(s, f);
  if (G.sys >= 0 && s.systems[G.sys]) return sysPanel(s, G.sys);
  return realmPanel(s);
}
function realmPanel(s: State): string {
  const r = me(s), d = direct(s, r.id).length, g = grip(s, r);
  // Every free realm, with its vassals counted in.
  const all = (id: number) => realmPower(s, id) + under(s, id).reduce((n, v) => n + realmPower(s, v.id), 0);
  const rivals = Object.values(s.realms).filter(x => x.alive && !x.reaver && !x.liege).sort((a, b) => all(b.id) - all(a.id));
  const top = Math.max(1, ...rivals.map(x => all(x.id)));
  return `<div class="row between"><h2>${esc(r.name)}</h2>${btn('Rename', 'rename', '', { cls: 'mini' })}</div>
  ${rankBox(s)}<div class="kv"${tip('Systems you run yourself, out of what your ruler can manage. Stewardship and a Chancery raise it.')}><span>Ruled directly</span><b class="${d > g ? 'bad' : ''}">${d} of ${g}</b></div>
  <div class="kv"${tip(`Worlds run by ${Object.keys(r.lords).length} governors, out of those you can keep an eye on. Past that, less and less of their tax arrives. Vassals do not count.`)}><span>Governed worlds</span><b class="${governed(s, r.id) > reachOf(s, r) ? 'bad' : ''}">${governed(s, r.id)} of ${reachOf(s, r)}</b></div>
  <div class="kv"${tip(LAWS[level(r)].text)}><span>Institutions</span><b>${LAWS[level(r)].name}</b></div>
  <div class="kv"${tip('Realms of their own under your crown. Install a house on a world to make one. Others count three quarters of their land as yours when they decide whether to fear you. You can keep a few oaths well, not many: integrate vassals to make room.')}><span>Vassals</span><b class="${overReach(s, r) ? 'bad' : ''}">${vassals(s, r.id).length} of ${crownReach(s, r)}</b></div>
  <div class="kv"><span>Under your crown</span><b>${held(s, r.id).length + under(s, r.id).reduce((n, v) => n + held(s, v.id).length, 0)} systems${under(s, r.id).length > vassals(s, r.id).length ? `, ${under(s, r.id).length} realms` : ''}</b></div>
  <div class="kv"${tip('Worlds a neighbour can only reach by breaking one of your gates, or by a long way round.')}><span>Behind your walls</span><b>${sealed(s, r.id).length} of ${held(s, r.id).length}</b></div>
  <div class="kv"${tip('Rises with losses. Tired realms fold sooner, and governors start to grumble.')}><span>War weariness</span><b>${n0(r.weary)}</b></div>
  ${cultureBox(s)}${tradeBox(s)}
  <div class="row wrap">${btn('Open the market', 'tab', 'market', { cls: 'mini' })}</div>
  <h3>Who is strong</h3>${rivals.map(x => `<div class="item" data-act="realm" data-a="${x.id}"><div class="grow"><b>${realmDot(x)}</b>${meter(all(x.id), top, 'neutral')}</div><small class="num"${tip(under(s, x.id).map(v => `${v.liege === x.id ? '' : '&nbsp;&nbsp;&nbsp;'}${realmDot(v)}`).join('<br>'))}>${held(s, x.id).length} sys${under(s, x.id).length ? ` +${under(s, x.id).length} vassal${under(s, x.id).length > 1 ? 's' : ''}` : ''}</small></div>`).join('')}
  <h3>Map</h3><div class="soft">${(['food', 'ore', 'fuel', 'trade'] as const).map(k => `<span class="dot" style="--c:${GOOD_COLOR[k]}"></span>${KIND[k]}<br>`).join('')}Moving dots are haulers. T shows the trade roads. Squares around a world are its fortress stages, bars across a lane mean it is closed to enemies, and the wide bands show how far the guns of a fortress reach: worlds on a band cannot be taken while it stands. A small mountain marks a natural stronghold, a red flag pirates or rebels, an orange spark a restless world, a shield with a cross a world that holds out without its orbit. C shows which people lives where.<br><br>Right click a world to build it up. With a fleet selected, right click sends the fleet there.</div>`;
}
/** The ladder: how big the realm is, and what the next step brings. */
function rankBox(s: State): string {
  const n = rankOf(s), w = weight(s, s.player), next = RANKS[n + 1];
  return `<div class="kv"${tip('Every rank lets you rule one more world yourself and watch one more governor. The worlds of your vassals count three quarters.')}><span>Rank</span><b>${RANKS[n].name}</b></div>${next ? `${meter(w - RANKS[n].at, next.at - RANKS[n].at, 'neutral')}<small>${n0(w)} of ${next.at} worlds to become a ${next.name.toLowerCase()}</small>` : ''}`;
}
/** What the lanes bring in, and what you do with the ones you hold. */
function tradeBox(s: State): string {
  const r = me(s), t = s.trade, mine = t.routes.filter(x => [x.a, x.b].some(e => s.systems[e].owner === r.id)), through = strangers(s, r.id);
  const who = [...new Set(through.flatMap(x => [x.a, x.b].map(e => s.systems[e].owner)))].filter(o => o !== r.id && !allied(s, o, r.id) && !sameCrown(s, o, r.id)).map(o => s.realms[o]);
  const list = who.length ? `<br>On those roads: ${who.map(x => realmDot(x)).join(', ')}` : '<br>Nobody else uses your gates right now.';
  const tips = ['Everybody passes for free, and thinks better of you for it.', `Strangers pay you 16% of what the road is worth.${list}`, `Strangers do not pass your gates. Their income drops and they remember who did it. Three houses cut off by the same gates make a coalition.${list}`];
  return `<h3${tip('Capitals and ports trade with each other along the lanes. Both ends earn. Whoever holds a gate or a port on the road decides who passes. T shows the roads on the map.')}>Trade</h3>
  <div class="kv"${tip(`${mine.filter(x => x.cut < 0).length} roads end in your realm${mine.some(x => x.cut >= 0) ? `, ${mine.filter(x => x.cut >= 0).length} more are cut` : ''}.<br>Tolls bring ${(t.toll[r.id] ?? 0).toFixed(1)} of it.`)}><span>From the lanes</span><b>${signed(tradeIncome(s, r.id), 1)} cr/day</b></div>
  <div class="kv"${tip('Every world of your own that hangs together with your home, past the sixth, adds 1.2% to all of them. Vassals do not count: they are markets of their own.')}><span>Home market, ${joined(s, r)} worlds</span><b>+${n0(100 * (t.market[r.id] ?? 0))}%</b></div>
  <div class="kv"><span>Your gates</span><span class="seg">${TOLLS.map((n, i) => btn(n, 'toll', i, { cls: `mini ${r.toll === i ? 'on' : ''}`, tip: tips[i] })).join('')}</span></div>`;
}
function sysPanel(s: State, id: number): string {
  const y = s.systems[id], r = me(s), o = s.realms[y.owner], mine = y.owner === s.player, c = s.chars[y.lord];
  const far = jumps(s, r.seat, id), seat = o && !o.reaver && o.seat === id;
  const here = s.fleets.filter(f => f.sys === id && !f.path.length && shipCount(f) >= 1);
  const kind = `${richText(y)}${y.hold ? `. <span class="warn">Natural stronghold</span>` : ''}`, gun = o && s.systems.find(g => g !== y && gate(g) && crown(s, g.owner) === crown(s, y.owner) && jumps(s, g.id, y.id) <= zoneOf(g));
  let h = `<div class="head"><div class="grow"><h2>${y.name}</h2><small>${kind}</small></div></div>
  <div class="kv"><span>Held by</span><span>${o ? (o.reaver ? realmDot(o) : `<a style="cursor:pointer" data-act="realm" data-a="${o.id}">${realmDot(o)}</a>`) : 'Nobody'}</span></div>
  ${o?.liege ? `<div class="kv"><span>Vassal of</span><a style="cursor:pointer" data-act="realm" data-a="${o.liege}">${realmDot(s.realms[o.liege])}</a></div>` : ''}${o?.liege === s.player ? `<div class="kv"><span>Ruled by</span>${link(s, ruler(s, o))}</div>` : ''}${c ? `<div class="kv"><span>Governor</span>${link(s, c)}</div>` : ''}
  <div class="kv"><span>Yields</span><b>${yieldOf(s, y).toFixed(1)} ${GIVES[y.kind]}/day</b></div>
  <div class="kv"><span>From your seat</span><b>${far === 0 ? 'your home' : `${far} jump${far > 1 ? 's' : ''}, ${far * JUMP} days`}</b></div>`;
  const roads = passing(s, id);
  if (roads.length || s.trade.routes.some(x => x.cut === id)) {
    const stuck = s.trade.routes.filter(x => x.cut === id).length, go_ = o && !o.reaver && controls(y) ? (gate(y) ? TOLLS[o.toll].toLowerCase() : o.toll ? 'toll' : 'open') : '';
    h += `<div class="kv"${tip('Trade between other capitals and ports that runs through here. A gate here decides who passes.')}><span>Trade roads through here</span><b>${roads.length}${stuck ? ` <span class="bad">${stuck} cut</span>` : ''}${go_ ? ` <small>${go_}</small>` : ''}</b></div>`;
  }
  if (gun) h += `<div class="kv"${tip('Enemies are held up here, and cannot take this world before that fortress is broken.')}><span>Under the guns of</span><a style="cursor:pointer" data-act="sys" data-a="${gun.id}">${esc(gun.name)}</a></div>`;
  if (y.hold) h += `<div class="kv"${tip(`${HOLDS[y.hold]} Walls here can go up to a Great Wall.`)}><span>Stronghold</span><b>${y.hold}</b></div>`;
  if (y.occ) h += `<div class="kv"><span>Occupied by</span>${realmDot(s.realms[y.occ])}</div>`;
  if (y.siege > 0 && y.garr > 0 && y.owner && !y.occ) h += '<div class="alert bad">Under siege. The garrison is holding.</div>';
  else if (y.land) h += '';
  else if (y.siege > 0) h += `<div class="kv"><span>${y.owner ? 'Siege' : 'Claiming'}</span><b>${n0(y.siege)} of ${siegeDays(s, id)} days</b></div>${meter(y.siege, siegeDays(s, id), 'low')}`;
  if (o && !o.reaver) h += peopleBox(s, y) + '<h3>Defence</h3>' + holdBox(s, y);
  if (mine && (y.unrest ?? 0) >= 1) h += `<div class="kv"${tip('It yields less, and past 40 it may rise. Garrisons, a Commons, a Watch house, a good governor and a fleet overhead calm it.')}><span>Unrest</span><b class="${y.unrest! > 40 ? 'bad' : 'warn'}">${n0(y.unrest!)}${settleYears(s, y) > 0.05 ? `, settles in ${settleYears(s, y).toFixed(1)} years` : ''}</b></div>`;
  if (s.havens?.some(x => x.sys === id) || s.risings?.some(x => x.sys === id)) h += `<div class="alert bad" style="cursor:default">${s.risings?.some(x => x.sys === id) ? 'Rebels hold this world.' : 'Pirates live here and take their share of your trade.'}<div class="row">${btn('Send a fleet', 'sendTo', id, { cls: 'mini', off: sendBlock(s, id) })}</div></div>`;
  if (y.bastion || y.garr) h += `<div class="kv"${tip(`${FORT[y.bastion].text}<br>${gate(y) ? 'The lanes here are closed to enemies.' : ''}`)}><span>${fortName(y)}</span><b>garrison ${n0(y.garr)} of ${garrCap(y)}</b></div>`;
  if (mine) {
    const job = y.job, cut = shields(s, s.player, id);
    if (job) h += `<div class="kv"><span>Building ${nameOf(y, job.kind, levelOf(y, job.kind) + 1).toLowerCase()}</span><b>${Math.ceil(job.left)} days</b></div>${meter(job.total - job.left, job.total, 'mid')}`;
    if (y.plan) h += `<div class="kv"><span>Becoming a</span><b>${PLAN[y.plan].name.toLowerCase()}</b></div>`;
    if (y.depot >= 0) h += `<div class="kv"${tip('Feeds fleets up to two jumps away. Haulers fill it on their own.')}><span>Naval base</span><b>${n0(y.depot)} of ${DEPOT_CAP}</b></div>`;
    if (!seat && !y.lord) h += `<div class="kv"${tip('Haulers collect this on their own. When the pile is full, the rest is lost.')}><span>Waiting for haulers</span><b class="${y.pile > PILE_CAP - 5 ? 'bad' : ''}">${n0(y.pile)} of ${PILE_CAP}</b></div>`;
    if (cut.length > 1 && !gate(y)) h += `<div class="alert info" data-act="enter" data-a="${id}">Chokepoint: with a gate here, ${cut.length} of your worlds lie behind it${foeOf(s, id)}</div>`;
    h += `<div class="row wrap">${btn('Build it up', 'enter', id, { cls: 'primary', tip: 'Or right click the world with no fleet selected, or double click it.' })}${y.plan !== 'fortress' && y.bastion < maxOf(y, 'fort') ? btn('Make it a fortress', 'plan', id, { b: 'fortress', tip: 'Builds walls here by itself whenever there is alloy to spare.' }) : ''}${seat ? btn('All worlds', 'tab', 'worlds') : btn(y.lord ? 'Install another house' : 'Install a house', 'grantTo', id, { tip: 'No haulers needed, pays tax, raises guard ships and builds the world with its own money.' })}</div>`;
  } else if (!o) h += `<p class="soft wrap">Unclaimed. Park a fleet here for 6 days, and pay ${CLAIM.alloy} alloy and ${CLAIM.credits} credits for the outpost.</p>`;
  else if (o.reaver) h += '<p class="soft wrap">Reavers raid haulers that pass. Beat them, then stay 6 days to claim the system.</p>';
  if (o && serves(s, o.id, s.player)) {
    if (y.job) h += `<div class="kv"><span>Building ${nameOf(y, y.job.kind, levelOf(y, y.job.kind) + 1).toLowerCase()}</span><b>${Math.ceil(y.job.left)} days</b></div>`;
    h += `<div class="row wrap">${btn('Your vassal', 'realm', o.id, { cls: 'primary', tip: 'Loyalty, the oath, and what you can ask.' })}${btn('Look closer', 'enter', id, { tip: 'Ask for a fortress here, or pay for one.' })}</div>`;
  } else if (o && !mine && !o.reaver) h += `${y.garr > 0 && !y.occ ? `<div class="kv"${tip('Your whole fleet against the garrison alone.')}><span>With all you have</span>${siegeText(siegeForecast(y, realmPower(s, s.player)), false)}</div>` : ''}${buyRow(s, id)}<div class="row wrap">${btn('Look closer', 'enter', id)}</div>`;
  if (here.length) h += `<h3>Fleets here</h3>${here.map(f => (f.realm === s.player ? fleetRow(s, f) : `<div class="item" data-act="fleet" data-a="${f.id}"><div class="grow"><b>${realmDot(s.realms[f.realm], f.name)}</b><small>${Math.round(shipCount(f))} ships${s.chars[f.cmd] ? `, ${esc(fullName(s, s.chars[f.cmd]))}` : ''}</small></div><b class="num">${n0(points(f.ships))}</b></div>`)).join('')}`;
  return h;
}
function fleetPanel(s: State, f: Fleet): string {
  const r = s.realms[f.realm], c = s.chars[f.cmd], mine = f.realm === s.player, home = mine ? me(s).seat : r.seat;
  const rows = f.wings.map((w, k) => (w ? `<div class="kv"${tip(`${CLS_USE[k]}<br>${wingTip(k)} per wing`)}><span>${CLS_NAME[k]} ${w > 1 ? `x${w}` : ''}</span><span class="num">${n0(f.ships[k])} ${mine && !f.levy && wingCount(f) > 1 && !f.rout ? btn('detach', 'detach', f.id, { b: k, cls: 'mini', tip: 'Move one wing into a new fleet' }) : ''}</span></div>` : '')).join('');
  let h = `<div class="head">${c ? `<span data-act="who" data-a="${c.id}" style="cursor:pointer">${charFace(s, c, 52)}</span>` : ''}<div class="grow"><h2>${esc(f.name)}</h2><small>${c ? `${esc(fullName(s, c))}, command ${c.skills.command}` : 'No commander'}</small></div></div>
  <div class="kv"${tip('Ships, times supply, commander and flagship, less tiredness.')}><span>Strength</span><b>${n0(fleetPower(s, f))}</b></div>`;
  if (!mine) {
    // Anyone of ours who could go after it, the nearest first.
    const able = hostile(s, f.realm, s.player) && !f.rout ? s.fleets.filter(o => o.realm === s.player && !o.fort && !o.rout && !o.levy).sort((a, b) => jumps(s, a.sys, f.sys) - jumps(s, b.sys, f.sys)).slice(0, 4) : [];
    return `${h}<div class="kv"><span>Serves</span>${realmDot(r)}</div>${able.length ? `<h3>Hunt it down</h3><div class="row wrap">${able.map(o => btn(`${esc(o.name)}, ${n0(fleetPower(s, o))}`, 'hunt', o.id, { b: f.id, cls: o.chase === f.id ? 'on' : '', tip: 'It heads the enemy off, wherever they go, a quarter faster than usual. That wears the crews. Or select your fleet and right click theirs.' })).join('')}</div>` : ''}<h3>Wings</h3>${rows}`;
  }
  const eats = appetite(s, f), away = bulk(f) * 0.08, dep = depotFor(s, f), other = s.fleets.filter(o => o !== f && o.realm === f.realm && o.sys === f.sys && !o.path.length && !f.path.length && !o.levy && !f.levy);
  h += `<div class="kv"${tip('Food and fuel aboard. Below a third the fleet fights worse, down to half strength. Empty, it loses ships.')}><span>Supply</span><b>${n0(f.supply)} of ${n0(supplyCap(f))}, ${Math.floor(f.supply / Math.max(0.01, eats))} days</b></div>${meter(supplyFrac(f) * 100)}
  <small>${fedHere(s, f) ? `Fills up from your stores here. Abroad it would last ${Math.floor(f.supply / away)} days.` : dep ? `Fills up from the naval base at ${dep.name}.` : atHome(s, f) ? 'On friendly ground, but nothing to load here.' : 'Away from home, living on what it carries. Haulers follow it when they can.'}</small>
  <div class="wrap kv"${tip('Battles wear crews out, the winner too. Spent, a fleet fights 35% worse. It recovers fastest at home or at a naval base, so a fresh second fleet is worth more than its size.')}><span>Crews</span><b class="${f.worn > 0.5 ? 'bad' : f.worn > 0.2 ? 'warn' : ''}">${f.worn > 0.7 ? 'spent' : f.worn > 0.4 ? 'worn' : f.worn > 0.12 ? 'tired' : 'fresh'}${f.worn > 0.02 ? `, -${n0(f.worn * 35)}%` : ''}</b></div>
  <div class="kv"${tip('Crews and repairs, every day. Titans cost about a third of it while they lie at home or in a naval base.')}><span>Costs</span><b>${payOf(s, f).toFixed(1)} credits/day</b></div>
  ${screened(f.ships) < 0.97 ? `<div class="alert" style="cursor:default">Too few small ships around the great ones. Left to the captains they fight at ${n0(100 * screened(f.ships))}%. Add cruisers, frigates or carriers.</div>` : ''}
  ${flagship(f.ships) > 1 ? `<div class="kv"${tip('A titan makes every ship around it fight harder, as long as it is well screened. A second one adds a little more, a third nothing.')}><span>Flagship</span><b class="ok">+${n0(100 * flagship(f.ships) - 100)}%</b></div>` : ''}
  ${backup(s, f)}
  <h3>Wings</h3>${rows}
  <div class="row wrap">${btn('Commander', 'pickCmd', f.id, { off: f.levy ? 'Led by the governor who raised it' : '' })}${btn(f.post >= 0 ? 'Stand down' : 'Guard here', 'guard', f.id, { cls: f.post >= 0 ? 'on' : '', off: f.levy || f.rout ? 'Not this one' : '', tip: `Key G. It stays around ${s.systems[f.path[f.path.length - 1] ?? f.sys].name}, meets raiders and sieges within ${GUARD} jumps when it can win, and goes back to its post.` })}${btn('Build ships', 'yard', '', { tip: 'Order wings. Key B.' })}${btn('Go home', 'home', f.id, { off: f.rout ? 'Falling back' : f.sys === home && !f.path.length ? 'Already home' : '' })}${(f.path.length || f.chase) && !f.rout ? btn('Stop', 'halt', f.id) : ''}
  ${btn('Split in half', 'half', f.id, { off: wingCount(f) < 2 || f.levy || f.rout ? 'Cannot be split' : '' })}${other.map(o => btn(`Join ${esc(o.name)}`, 'merge', f.id, { b: o.id })).join('')}
  ${btn(f.auto ? 'Take command back' : 'Let them decide', 'auto', f.id, { cls: f.auto ? 'on' : '', tip: 'The commander moves on their own: defends in peace, attacks in war.' })}${f.levy ? btn('Send them home', 'disband', f.id) : ''}</div>`;
  const prey = f.chase ? s.fleets.find(o => o.id === f.chase) : undefined;
  if (prey) h += `<p class="warn wrap">Hunting ${esc(prey.name)} of ${esc(s.realms[prey.realm].name)}. A quarter faster, and hard on the crews.</p>`;
  if (f.rout) h += '<p class="warn wrap">Falling back. It takes orders again when it arrives.</p>';
  else if (!f.path.length && !prey) h += '<p class="soft wrap">Right click a system to send it there, or an enemy fleet to hunt it down.</p>';
  return h;
}

/** Which friends would join a battle here, and what that is worth. */
function backup(s: State, f: Fleet): string {
  if (f.path.length || f.rout) return '';
  const next = s.fleets.filter(o => o !== f && o.realm === f.realm && !o.rout && !o.path.length && near(s, f.sys).includes(o.sys));
  const dirs = Math.min(2, new Set(next.map(o => o.sys)).size);
  return `<div class="kv"${tip('Fleets one jump away join each other\'s battles. Each extra direction adds 10% to the whole side, up to 20%. Fleets sitting together in one system get nothing extra.')}><span>Backed up by</span><span>${next.map(o => esc(o.name)).join(', ') || 'nobody next door'}${dirs ? ` <b class="ok">+${dirs * 10}%</b>` : ''}</span></div>`;
}

/** Tooltip for a system while a fleet is selected: can it get there, and eat there? */
export function hoverTip(s: State, id: number, path: number[] | null): string {
  const y = s.systems[id], o = s.realms[y.owner], f = s.fleets.find(x => x.id === G.fleet);
  let h = `<b>${y.name}</b><br>${KIND[y.kind]}${o ? `, ${esc(o.name)}` : ', unclaimed'}${o?.liege ? `<br>Vassal of ${the(s.realms[o.liege].name)}` : ''}`;
  const foes = s.fleets.filter(x => x.sys === id && !x.path.length && x.realm !== s.player && hostile(s, x.realm, s.player));
  if (o && !o.reaver && !own(s, o.id)) { const f2 = front(s, o.id, s.player); if (f2.sys.includes(id)) h += `<br>Their strength near here ${n0(f2.cover)}`; }
  if (o && !own(s, o.id) && covered(s, y, s.player)) h += '<br><span class="warn">Cannot be taken while the fortress next to it stands</span>';
  if (y.hold) h += `<br>Natural stronghold: ${y.hold}`;
  if (o && !o.reaver) h += `<br>${PEOPLES[cultOf(y)].name} people${bond(s, y, o) === 2 ? '' : ', under a foreign house'}`;
  if (o && !y.occ) { const d = holdout(s, y); if (y.land) h += `<br><span class="warn">Holds out below, food for ${yearsText(y.land.stock)}</span>`; else if (d) h += `<br>Would hold out ${yearsText(d.days)} without its orbit`; }
  if (y.bastion && o) {
    h += `<br>${fortName(y)}, garrison ${n0(y.garr)}`;
    if (!own(s, o.id) && !y.occ && y.garr > 0) { const q = siegeForecast(y, f && f.realm === s.player ? fleetPower(s, f) : realmPower(s, s.player)); h += `<br>${f ? esc(f.name) : 'All you have'}: ${siegeText(q, false)}`; }
  }
  if (o?.id === s.player && !gate(y)) { const n = shields(s, s.player, id).length; if (n > 1) h += `<br><span class="ok">Chokepoint: a gate here puts ${n} worlds behind it${foeOf(s, id)}</span>`; }
  if (foes.length) h += `<br><span class="bad">Enemy strength ${n0(foes.reduce((n, x) => n + fleetPower(s, x), 0))}</span>`;
  if (f && f.realm === s.player && path?.length) {
    const days = path.length * JUMP, eat = bulk(f) * 0.08 * 1.3 * days, left = f.supply - eat;
    const own = o?.id === s.player && !y.occ, dep = own || s.systems.some(q => q.depot > 0 && q.owner === s.player && !q.occ && jumps(s, q.id, id) <= DEPOT_REACH);
    h += `<br>${days} days for ${esc(f.name)} (${n0(fleetPower(s, f))})<br><span class="${left / supplyCap(f) < 0.33 && !dep ? 'warn' : 'soft'}">Supply on arrival: about ${n0(Math.max(0, (100 * left) / supplyCap(f)))}%${own ? ', refills there' : dep ? ', naval base in reach' : ''}</span>`;
  }
  return h;
}

// ---- What the buttons do ---------------------------------------------------------------------

const fl = (id: string) => G.s.fleets.find(f => f.id === Number(id));
const tell = (no: string) => { if (no) toast(no, 'no'); };
Object.assign(acts, {
  screen: (a: string) => go(a as typeof G.screen),
  speed: (a: string) => { G.speed = Number(a); if (G.speed) G.last = G.speed; },
  sendTo: (a: string) => { const id = Number(a), no = sendBlock(G.s, id), f = no ? null : sendFleet(G.s, id); if (f) toast(`${f.name} is on its way to ${G.s.systems[id].name}.`); else toast(no || 'There is no way there.', 'no'); },
  calm: (a: string) => {
    const s = G.s, id = Number(a), f = fitFleet(s, id);
    if (!f) return toast('No rested fleet is free.', 'no');
    delete f.errand; f.auto = false; f.chase = 0;
    if (f.sys !== id && !orderFleet(s, f, id)) return toast(noWay(s, f, id), 'no');
    f.post = id; toast(`${f.name} takes up its post at ${s.systems[id].name}.`);
  },
  askGive: (a: string) => tell(giveGoods(G.s, Number(a))),
  askNo: (a: string) => refuse(G.s, Number(a)),
  sys: (a: string) => { go('map'); close(); G.sys = G.look = Number(a); G.fleet = 0; },
  guard: (a: string) => {
    const f = fl(a);
    if (!f || f.realm !== G.s.player || f.levy || f.rout) return;
    f.post = f.post >= 0 ? -1 : f.path[f.path.length - 1] ?? f.sys; f.auto = false; f.chase = 0;
    if (f.post >= 0) toast(`${f.name} takes up its post at ${G.s.systems[f.post].name}.`);
  },
  fleet: (a: string) => { go('map'); G.fleet = Number(a); G.sys = -1; },
  toll: (a: string) => setToll(G.s, me(G.s), Number(a)),
  resupply: (a: string) => { const f = fl(a), y = f && larder(G.s, f); if (f && y && !f.rout) { f.post = -1; f.auto = false; orderFleet(G.s, f, y.id); toast(`${f.name} heads for ${y.name} to load supplies.`); } },
  hunt: (a: string, b: string) => {
    const f = fl(a), g = fl(b);
    if (!f || !g || f.realm !== G.s.player || f.rout || !hostile(G.s, f.realm, g.realm)) return;
    if (f.worn > 0.7) { toast(`${f.name} is too worn out for a hunt.`, 'no'); return; }
    f.auto = false; f.post = -1; f.chase = g.id; G.fleet = f.id; huntTick(G.s);
    if (f.chase) toast(`${f.name} hunts ${g.name}.`);
  },
  home: (a: string) => { const f = fl(a); if (f) { f.post = -1; orderFleet(G.s, f, me(G.s).seat); } },
  halt: (a: string) => { const f = fl(a); if (f) { f.post = -1; f.chase = 0; f.path = f.t > 0 ? f.path.slice(0, 1) : []; } },
  half: (a: string) => {
    const f = fl(a); if (!f) return;
    const g = halve(G.s, f); if (g) toast(`${g.name} forms.`);
  },
  detach: (a: string, b: string) => {
    const f = fl(a); if (!f) return;
    const g = split(G.s, f, f.wings.map((_, c) => (c === Number(b) ? 1 : 0))); if (g) toast(`${g.name} forms.`);
  },
  merge: (a: string, b: string) => { const f = fl(a), o = fl(b); if (f && o) joinFleets(G.s, f, o); },
  auto: (a: string) => { const f = fl(a); if (f) { f.auto = !f.auto; f.post = -1; } },
  disband: (a: string) => { const f = fl(a); if (f) { disband(G.s, f); G.fleet = 0; } },
  pickCmd: (a: string) => open(() => {
    const s = G.s, f = fl(a);
    if (!f) return '';
    const list = Object.values(s.chars).filter(c => !c.died && c.realm === s.player && !c.heldBy && s.day - c.born >= 16 * YEAR && !me(s).lords[c.id]).sort((x, y) => y.skills.command - x.skills.command);
    return `<h2>Who leads ${esc(f.name)}?</h2><div class="list">${list.map(c => {
      const at = s.fleets.find(x => x.cmd === c.id);
      return `<div class="item ${f.cmd === c.id ? 'on' : ''}" data-act="setCmd" data-a="${f.id}" data-b="${c.id}">${charFace(s, c, 44)}<div class="grow"><b>${esc(fullName(s, c))}${c.id === me(s).ruler ? ' (you)' : ''}</b><small>${c.traits.join(', ')}${at && at !== f ? ` · leads ${esc(at.name)}` : ''}${c.wins ? ` · ${c.wins} won` : ''}</small></div><b>${c.skills.command}</b></div>`;
    }).join('')}</div><p>A commander can be killed or captured. If you lead in person, so can you.</p>`;
  }),
  setCmd: (a: string, b: string) => { const f = fl(a); if (f) command(G.s, f, Number(b)); close(); },
  revoke: (a: string) => {
    const s = G.s, y = s.systems[Number(a)], c = s.chars[y.lord];
    if (c) open(() => `<h2>Take ${y.name} from ${esc(c.name)}?</h2><div class="faces wrap">${fig(s, c)}</div><p>${esc(c.name)} will hold it against you for years (-40), and your other governors will like you less.</p><div class="row end">${btn('Keep things as they are', 'close')}${btn('Take it back', 'revokeYes', a, { cls: 'danger' })}</div>`, 'small');
  },
  revokeYes: (a: string) => { revoke(G.s, me(G.s), Number(a)); close(); },
});
export const lordLine = (s: State, id: number) => { const l = me(s).lords[id]; return `${n0(l.guard)} of ${n0(guardCap(s, id))}`; };
/** Why a fleet cannot go there, by the name of the fortress. */
export function noWay(s: State, f: Fleet, to: number): string {
  const g = barredBy(s, f, to);
  return g ? `${g.name} bars the way. Take that fortress first, or go back the way you came.` : 'There is no way there.';
}
