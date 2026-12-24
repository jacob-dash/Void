// Side panels and the top bar for the galaxy and the station.

import {
  crown, flagship, governed, grasp, reachOf, screened, serves, under, CLS_NAME, CLS_USE, JUMP, YEAR, allied, direct, enemiesOf, fleetPower, fullName, grip, held, hostile, me, near, points, realmPower,
  ruler, shipCount, strain, supplyCap, supplyFrac, sameCrown, vassals, warsOf, bulk, wingCount, yearText, type Fleet, type State, type Sys,
} from '../dynasty/core.ts';
import { HOLDS } from '../dynasty/gen.ts';
import { LAWS, foundBlock, level } from '../dynasty/law.ts';
import { buyRow } from './affairs.ts';
import { FORT, PLAN, covered, garrCap, gate, levelOf, maxOf, nameOf, zoneOf, reach, sealed, shield, shields, siegeForecast } from '../dynasty/worlds.ts';
import { GIVES, KIND, fortName, richText, siegeText, worldRows } from './planet.ts';
import { GUARD, front, fronts, type Front } from '../dynasty/fronts.ts';
import { buyHauler, buyModule, command, halve, haulerBlock, lacks, scrapModule, split } from '../dynasty/actions.ts';
import {
  CLAIM, DEPOT_CAP, DEPOT_REACH, HAULER, LOT, PILE_CAP, appetite, fedHere, atHome, depotFor, guardCap, lostWings, lotPrice, payOf, haulersBusy, haulersNeeded, huntTick, jumps, orderFleet, storeCap, trade, yieldOf, type Ware,
} from '../dynasty/economy.ts';
import { loyalty } from '../dynasty/people.ts';
import { joinFleets, revoke } from '../dynasty/politics.ts';
import { GOALS } from '../dynasty/sim.ts';
import { MODS, aboard, assign, beds, berths, mood, moodTarget, output, power, ready, thoughts, workers } from '../dynasty/station.ts';
import { disband, favour, siegeDays, sideOf } from '../dynasty/war.ts';
import { G, acts, btn, close, esc, fig, go, link, meter, n0, open, realmDot, signed, tip, toast, tone, whyList, wingTip, the } from './ctx.ts';
import { GOOD_COLOR } from './galaxy.ts';
import { charFace, resFace } from './portrait.ts';
import { shipOrders, strength, yardLine } from './yard.ts';
import { autoBox, autoRow } from './autobox.ts';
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
    `<span${tip(`${what}${k === 'credits' ? '' : `<br>Stores hold ${Math.round(k === 'alloy' ? cap * 2.5 : cap)}.`}<br>The rate is your average over the last month, spending included.`)}><small>${k[0].toUpperCase() + k.slice(1)}</small><b class="${r[k] < low ? 'bad' : ''}">${n0(r[k])}</b>${rate(k) || '<small>&nbsp;</small>'}</span>`;
  const tab = (id: string, name: string, key: string) => btn(name, 'screen', id, { cls: G.screen === id ? 'on' : '', tip: `Key ${key}` });
  const sp = (v: number, l: string, t: string) => btn(l, 'speed', v, { cls: G.speed === v ? 'on mini' : 'mini', tip: t });
  return `<div class="me" data-act="who" data-a="${c.id}">${charFace(s, c, 40)}<div><b>${esc(fullName(s, c))}</b><small class="realmname" data-act="rename"${tip('Click to rename your realm')}>${esc(r.name)}</small></div></div>
  <div class="seg">${tab('map', 'Galaxy', '1')}${tab('station', 'Station', '2')}${tab('court', 'Court', '3')}${tab('world', 'Diplomacy', '4')}${tab('log', 'Chronicle', '5')}</div>
  <div class="res">${res('food', 'Feeds your station and half of every fleet supply.')}${res('ore', 'Smelted into alloy on your station.', 0)}${res('fuel', 'Runs the station and half of every fleet supply.')}${res('alloy', 'Builds everything.', 0)}${res('credits', 'From trade worlds, governors and the Commons.', 0)}
  <span${tip(`They bring goods home and fill your naval bases without orders${r.autoHaul ? ', and new ones are bought when needed' : ''}.<br>${busy} flying now, ${r.haulers} owned, ${berths(s)} berths. About ${need.toFixed(1)} needed.<br>Ports make them faster. Worlds with a governor need none.`)}><small>Haulers</small><b class="${need > r.haulers + 0.4 ? 'warn' : ''}">${busy}/${r.haulers}</b><small>${need > r.haulers + 0.4 ? `need ${Math.ceil(need)}` : '&nbsp;'}</small></span></div>
  <span class="gap"></span><span class="date">${yearText(s.day)}</span>
  <div class="seg">${sp(0, '❚❚', 'Pause (Space)')}${sp(1, '1x', 'A day a second')}${sp(3, '3x', 'Three days a second')}${sp(8, '8x', 'Eight days a second')}</div>${btn('Menu', 'menu')}`;
}

// ---- Alerts ----------------------------------------------------------------------------

function alerts(s: State): string {
  const r = me(s), out: string[] = [];
  const add = (cls: string, text: string, act: string, a: string | number = '', why = '') => out.push(`<div class="alert ${cls}" data-act="${act}" data-a="${a}"${tip(why)}>${text}</div>`);
  for (const y of held(s, r.id)) {
    if (y.siege > 0) add('bad', `${y.name} is under siege`, 'sys', y.id);
    else if (y.occ && y.occ !== r.id) add('bad', `${y.name} is occupied by ${s.realms[y.occ].name}`, 'sys', y.id);
  }
  for (const f of s.fleets) if (f.realm === r.id && !f.fort && supplyFrac(f) < 0.25 && !fedHere(s, f) && !(f.path.length && s.systems[f.path[f.path.length - 1]].owner === r.id)) add('bad', `${esc(f.name)} is running out of supply. Click to pull it back.`, 'resupply', f.id, 'It fills up by itself anywhere on your own ground, and within two jumps of a naval base.');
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
  if (r.food < 14) add('bad', 'The station is nearly out of food', 'screen', 'station', 'Build Hydroponics, or take a farm world.');
  if (r.fuel < 12) add('bad', 'Fuel is nearly gone', 'sys', r.seat, 'You are buying it at a bad price. Take a gas giant or run fewer reactors.');
  const p = power(s);
  if (p.used > p.made) add('', `Station short of power (${Math.round(p.made)} of ${p.used})`, 'screen', 'station', 'Everything runs slower. Build or staff a reactor.');
  for (const f of s.fleets) {
    const to = f.path[f.path.length - 1] ?? f.sys;
    if (f.until && s.systems[to].owner === r.id) add('bad', `Raiders ${f.path.length ? 'heading for' : 'at'} ${s.systems[to].name}`, 'sys', to, 'They burn a works after a few weeks unless a fleet comes. They only go where none of yours is near.');
  }
  const st = strain(s, r);
  if (st && (r.autoBuild?.lords === false || st > 2)) add('', `You hold ${st} more than you can grip`, 'screen', 'court', `You can run ${grip(s, r)} systems yourself. Each one past that makes all of them pay less. Install a house on one and it runs itself.`);
  const need = haulersNeeded(s, r);
  if (need > r.haulers + 0.9 && r.haulers >= berths(s)) add('', `Goods are piling up: all ${berths(s)} hauler berths are taken`, 'screen', 'station', 'Three ways out: a Dock on the station (4 berths), a port on a world (3 berths, and faster lanes), or a house installed on a far world.');
  for (const id in r.lords) if (r.lords[id].plot > 45 || loyalty(s, r, Number(id)) < -20) add('', `${s.chars[id].name} is unhappy and may break away`, 'who', id);
  for (const c of Object.values(s.chars)) if (!c.died && c.heldBy === r.id && !c.ward) add('info', `You hold ${esc(fullName(s, c))} prisoner`, 'who', c.id);
  if (aboard(s).length >= beds(s)) add('info', 'Every bed is taken. New quarters bring new people.', 'screen', 'station');
  if (s.league?.target === r.id) add('bad', s.league.why === 'lanes' ? `${s.league.members.length} houses are sworn to open your gates` : `A League of ${s.league.members.length} is sworn against you`, 'league');
  return out.length ? `<h3>Needs you</h3>${out.slice(0, 7).join('')}` : '';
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
  ${warsOf(s, s.player).length ? `<h3>At war</h3>${wars(s)}` : ''}${alerts(s)}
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
  <div class="kv"${tip('Systems you run yourself, out of what your ruler can manage. Stewardship and a Chancery raise it.')}><span>Ruled directly</span><b class="${d > g ? 'bad' : ''}">${d} of ${g}</b></div>
  <div class="kv"${tip(`Worlds run by ${Object.keys(r.lords).length} governors, out of those you can keep an eye on. Past that, less and less of their tax arrives. Vassals do not count.`)}><span>Governed worlds</span><b class="${governed(s, r.id) > reachOf(s, r) ? 'bad' : ''}">${governed(s, r.id)} of ${reachOf(s, r)}</b></div>
  <div class="kv"${tip(LAWS[level(r)].text)}><span>Institutions</span><b>${LAWS[level(r)].name}</b></div>
  <div class="kv"${tip('Realms of their own under your crown. Install a house on a world to make one. Others count three quarters of their land as yours when they decide whether to fear you. You can keep a few oaths well, not many: integrate vassals to make room.')}><span>Vassals</span><b class="${overReach(s, r) ? 'bad' : ''}">${vassals(s, r.id).length} of ${crownReach(s, r)}</b></div>
  <div class="kv"><span>Under your crown</span><b>${held(s, r.id).length + under(s, r.id).reduce((n, v) => n + held(s, v.id).length, 0)} systems${under(s, r.id).length > vassals(s, r.id).length ? `, ${under(s, r.id).length} realms` : ''}</b></div>
  <div class="kv"${tip('Worlds a neighbour can only reach by breaking one of your gates, or by a long way round.')}><span>Behind your walls</span><b>${sealed(s, r.id).length} of ${held(s, r.id).length}</b></div>
  <div class="kv"${tip('Rises with losses. Tired realms fold sooner, and governors start to grumble.')}><span>War weariness</span><b>${n0(r.weary)}</b></div>
  ${tradeBox(s)}
  <h3>Who is strong</h3>${rivals.map(x => `<div class="item" data-act="realm" data-a="${x.id}"><div class="grow"><b>${realmDot(x)}</b>${meter(all(x.id), top, 'neutral')}</div><small class="num"${tip(under(s, x.id).map(v => `${v.liege === x.id ? '' : '&nbsp;&nbsp;&nbsp;'}${realmDot(v)}`).join('<br>'))}>${held(s, x.id).length} sys${under(s, x.id).length ? ` +${under(s, x.id).length} vassal${under(s, x.id).length > 1 ? 's' : ''}` : ''}</small></div>`).join('')}
  <h3>Map</h3><div class="soft">${(['food', 'ore', 'fuel', 'trade'] as const).map(k => `<span class="dot" style="--c:${GOOD_COLOR[k]}"></span>${KIND[k]}<br>`).join('')}Moving dots are haulers. T shows the trade roads. Squares around a world are its fortress stages, bars across a lane mean it is closed to enemies, and the wide bands show how far the guns of a fortress reach: worlds on a band cannot be taken while it stands. A small mountain marks a natural stronghold.<br><br>Right click a world to build it up. With a fleet selected, right click sends the fleet there.</div>`;
}
/** What the lanes bring in, and what you do with the ones you hold. */
function tradeBox(s: State): string {
  const r = me(s), t = s.trade, mine = t.routes.filter(x => [x.a, x.b].some(e => s.systems[e].owner === r.id)), through = strangers(s, r.id);
  const who = [...new Set(through.flatMap(x => [x.a, x.b].map(e => s.systems[e].owner)))].filter(o => o !== r.id && !allied(s, o, r.id) && !sameCrown(s, o, r.id)).map(o => s.realms[o]);
  const list = who.length ? `<br>On those roads: ${who.map(x => realmDot(x)).join(', ')}` : '<br>Nobody else uses your gates right now.';
  const tips = ['Everybody passes for free, and thinks better of you for it.', `Strangers pay you 16% of what the road is worth.${list}`, `Strangers do not pass your gates. Their income drops and they remember who did it. Three houses cut off by the same gates make a coalition.${list}`];
  return `<h3${tip('Stations and ports trade with each other along the lanes. Both ends earn. Whoever holds a gate or a port on the road decides who passes. T shows the roads on the map.')}>Trade</h3>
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
    h += `<div class="kv"${tip('Trade between other stations and ports that runs through here. A gate here decides who passes.')}><span>Trade roads through here</span><b>${roads.length}${stuck ? ` <span class="bad">${stuck} cut</span>` : ''}${go_ ? ` <small>${go_}</small>` : ''}</b></div>`;
  }
  if (gun) h += `<div class="kv"${tip('Enemies are held up here, and cannot take this world before that fortress is broken.')}><span>Under the guns of</span><a style="cursor:pointer" data-act="sys" data-a="${gun.id}">${esc(gun.name)}</a></div>`;
  if (y.hold) h += `<div class="kv"${tip(`${HOLDS[y.hold]} Walls here can go up to a Great Wall.`)}><span>Stronghold</span><b>${y.hold}</b></div>`;
  if (y.occ) h += `<div class="kv"><span>Occupied by</span>${realmDot(s.realms[y.occ])}</div>`;
  if (y.siege > 0 && y.garr > 0 && y.owner && !y.occ) h += '<div class="alert bad">Under siege. The garrison is holding.</div>';
  else if (y.siege > 0) h += `<div class="kv"><span>${y.owner ? 'Siege' : 'Claiming'}</span><b>${n0(y.siege)} of ${siegeDays(s, id)} days</b></div>${meter(y.siege, siegeDays(s, id), 'low')}`;
  if (y.bastion || y.garr) h += `<div class="kv"${tip(`${FORT[y.bastion].text}<br>${gate(y) ? 'The lanes here are closed to enemies.' : ''}`)}><span>${fortName(y)}</span><b>garrison ${n0(y.garr)} of ${garrCap(y)}</b></div>`;
  if (mine) {
    const job = y.job, cut = shields(s, s.player, id);
    if (job) h += `<div class="kv"><span>Building ${nameOf(y, job.kind, levelOf(y, job.kind) + 1).toLowerCase()}</span><b>${Math.ceil(job.left)} days</b></div>${meter(job.total - job.left, job.total, 'mid')}`;
    if (y.plan) h += `<div class="kv"><span>Becoming a</span><b>${PLAN[y.plan].name.toLowerCase()}</b></div>`;
    if (y.depot >= 0) h += `<div class="kv"${tip('Feeds fleets up to two jumps away. Haulers fill it on their own.')}><span>Naval base</span><b>${n0(y.depot)} of ${DEPOT_CAP}</b></div>`;
    if (!seat && !y.lord) h += `<div class="kv"${tip('Haulers collect this on their own. When the pile is full, the rest is lost.')}><span>Waiting for haulers</span><b class="${y.pile > PILE_CAP - 5 ? 'bad' : ''}">${n0(y.pile)} of ${PILE_CAP}</b></div>`;
    if (cut.length > 1 && !gate(y)) h += `<div class="alert info" data-act="enter" data-a="${id}">Chokepoint: with a gate here, ${cut.length} of your worlds lie behind it${foeOf(s, id)}</div>`;
    h += `<div class="row wrap">${btn('Build it up', 'enter', id, { cls: 'primary', tip: 'Or right click the world with no fleet selected, or double click it.' })}${y.plan !== 'fortress' && y.bastion < maxOf(y, 'fort') ? btn('Make it a fortress', 'plan', id, { b: 'fortress', tip: 'Builds walls here by itself whenever there is alloy to spare.' }) : ''}${seat ? btn('Go aboard', 'screen', 'station') : btn(y.lord ? 'Install another house' : 'Install a house', 'grantTo', id, { tip: 'No haulers needed, pays tax, raises guard ships and builds the world with its own money.' })}</div>`;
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
  <div class="wrap kv"${tip('Battles wear crews out, the winner too. Spent, a fleet fights 35% worse. It recovers fastest at your station or a naval base, so a fresh second fleet is worth more than its size.')}><span>Crews</span><b class="${f.worn > 0.5 ? 'bad' : f.worn > 0.2 ? 'warn' : ''}">${f.worn > 0.7 ? 'spent' : f.worn > 0.4 ? 'worn' : f.worn > 0.12 ? 'tired' : 'fresh'}${f.worn > 0.02 ? `, -${n0(f.worn * 35)}%` : ''}</b></div>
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

// ---- Station ------------------------------------------------------------------------------

export function stationLeft(s: State): string {
  const r = me(s), tab = (id: string, n: string) => btn(n, 'tab', id, { cls: G.tab === id ? 'on' : '' });
  let h = `<div class="row" style="margin-bottom:10px">${tab('rooms', 'Rooms')}${tab('ships', 'Ships')}${tab('people', 'People')}${tab('worlds', 'Worlds')}</div>`;
  if (G.tab === 'worlds') return h + worldRows(s);
  if (G.tab === 'rooms') {
    h += `${autoRow(s, 'rooms', 'Build rooms by itself')}<h3>Rooms of ${esc(s.systems[r.seat].name)}, your home</h3>`;
    h += Object.entries(MODS).filter(([k]) => k !== 'hall').map(([k, d]) => {
      const no = lacks(r, d);
      return `<div class="build ${G.mod === -1 && placing.kind === k ? 'on' : ''} ${no ? 'off' : ''}" data-act="place" data-a="${k}"${tip(`${d.blurb}<br><span class="soft">${d.w}x${d.h}, ${d.days} days${d.jobs ? `, ${d.jobs} jobs` : ''}${d.power > 0 ? `, uses ${d.power} power` : ''}</span>${no ? `<br><span class="bad">${no}</span>` : ''}`)}><span class="sw" style="--c:${d.color}"></span><div>${d.name}</div><small class="num">${d.alloy} al ${d.credits} cr</small></div>`;
    }).join('');
  } else if (G.tab === 'ships') {
    const block = haulerBlock(s);
    h += `<div class="buy"><div>Hauler<small>${r.haulers} owned, ${berths(s)} berths</small></div>${btn(`${HAULER.alloy} al ${HAULER.credits} cr`, 'hauler', '', { off: block })}</div><div class="check ${r.autoHaul ? 'on' : ''}" data-act="autoHaul"><i></i><div class="grow">Buy haulers when they are needed</div></div><h3>Fleet</h3>${shipOrders(s)}`;
  } else {
    const all = s.station.people.slice().sort((a, b) => (a.fleet ? 1 : 0) - (b.fleet ? 1 : 0) || a.mood - b.mood);
    h += all.map(p => `<div class="item ${G.res === p.id ? 'on' : ''}" data-act="res" data-a="${p.id}">${resFace(s, p, 34)}<div class="grow"><b>${esc(p.name)}</b><small>${jobText(s, p.id)}</small>${p.fleet ? '' : meter(p.mood)}</div></div>`).join('');
  }
  return h;
}
export const placing = { kind: '' };
function jobText(s: State, id: number): string {
  const p = s.station.people.find(q => q.id === id)!;
  if (p.fleet) { const f = s.fleets.find(x => x.id === p.fleet); return `Leads a ${CLS_NAME[p.cls].toLowerCase()} wing, ${f?.name ?? ''}`; }
  const m = s.station.mods.find(q => q.id === p.job);
  return `${m ? MODS[m.kind].name : 'No job'}${p.pinned ? ', by your order' : ''}`;
}
export function stationRight(s: State): string {
  const p = s.station.people.find(q => q.id === G.res);
  if (p) {
    const t = thoughts(s, p), goal = moodTarget(s, p);
    const jobs = s.station.mods.filter(m => ready(s, m) && MODS[m.kind].jobs);
    return `<div class="head">${resFace(s, p, 72)}<div class="grow"><h2>${esc(p.name)}</h2><small>${Math.floor((s.day - p.born) / YEAR)}, a knack for ${p.knack}<br>${jobText(s, p.id)}</small></div></div>
    <div class="kv"><span>Mood</span><b>${n0(p.mood)}${p.fleet ? '' : ` <small>heading to ${n0(goal)}</small>`}</b></div>${meter(p.mood)}
    ${p.fleet ? '<p class="soft wrap">Out with the fleet. If their wing is lost, so are they.</p>' : `<h3>On their mind</h3>${whyList(t)}<h3>Work</h3><div class="row">${btn('Let them choose', 'pin', p.id, { b: 0, cls: `mini ${p.pinned ? '' : 'on'}` })}${jobs.map(m => btn(`${MODS[m.kind].name} ${workers(s, m.id)}/${MODS[m.kind].jobs}`, 'pin', p.id, { b: m.id, cls: `mini ${p.pinned && p.job === m.id ? 'on' : ''}`, off: p.job !== m.id && s.station.people.filter(q => q.job === m.id && q.pinned).length >= MODS[m.kind].jobs ? 'Full' : '', tip: MODS[m.kind].knack === p.knack ? 'Works half again as fast here' : '' })).join('')}</div>`}`;
  }
  const m = s.station.mods.find(q => q.id === G.mod);
  if (m) {
    const d = MODS[m.kind], crew = s.station.people.filter(q => q.job === m.id && !q.fleet);
    return `<h2>${d.name}</h2><p class="soft">${d.blurb}</p>
    ${ready(s, m) ? '' : `<p class="warn wrap">${Math.ceil(m.done - s.day)} days until it opens.</p>`}
    ${d.power ? `<div class="kv"><span>Power</span><b>${d.power > 0 ? `uses ${d.power}` : `makes up to ${-d.power}`}</b></div>` : ''}${d.jobs ? `<div class="kv"><span>Workers</span><b>${crew.length} of ${d.jobs}</b></div>` : ''}
    ${crew.map(q => `<div class="item" data-act="res" data-a="${q.id}">${resFace(s, q, 32)}<div class="grow"><b>${esc(q.name)}</b><small>${q.knack === d.knack ? 'good at this' : `better at ${q.knack}`}</small></div></div>`).join('')}
    ${m.kind === 'hall' ? '' : `<div class="row wrap">${ready(s, m) ? btn(m.on ? 'Switch off' : 'Switch on', 'toggle', m.id) : ''}${btn('Tear down', 'scrap', m.id, { cls: 'danger', tip: 'Half the alloy back' })}</div>`}`;
  }
  const o = output(s), w = power(s), av = mood(s), melt = Math.min(o.melt, 99);
  const line = (k: string, v: string, t = '', cls = '') => `<div class="kv"${tip(t)}><span>${k}</span><b class="${cls}">${v}</b></div>`;
  return `<h2>${s.systems[me(s).seat].name} Station</h2>
  ${line('People aboard', `${aboard(s).length}, beds for ${beds(s)}`, 'People come when there are free beds and the mood is decent.', aboard(s).length > beds(s) ? 'bad' : '')}
  ${line('Mood', n0(av), 'Happy people work faster. Below 27 they strike.')}${meter(av)}
  ${line('Power', `${w.used} of ${Math.round(w.made)}`, 'Short of power, everything slows.', w.used > w.made ? 'bad' : '')}
  <h3>Every day</h3>${line('Food', signed(o.food - o.eat, 1), `Grown ${o.food.toFixed(1)}, eaten ${o.eat.toFixed(1)}. Haulers bring the rest.`, tone(o.food - o.eat))}
  ${line('Ore smelted', `${melt.toFixed(1)} into ${(melt * 0.8).toFixed(1)} alloy`, 'If there is ore in store.')}${line('Fuel burned', o.burn.toFixed(1))}${line('Commons takings', `${o.credits.toFixed(1)} credits`)}${line('Yard speed', o.yard.toFixed(1), 'Shipyard work done per day')}
  <h3>Free traders</h3>${(['food', 'ore', 'fuel', 'alloy'] as const).map(g => `<div class="kv"><span>${LOT} ${g}</span><span class="seg">${btn(`Buy ${lotPrice(s, me(s), g, true)}`, 'trade', g, { b: 1, cls: 'mini', off: me(s).credits < lotPrice(s, me(s), g, true) ? 'Not enough credits' : '', tip: 'Every lot bought in a hurry makes the next one dearer for a few days.' })}${btn(`Sell ${lotPrice(s, me(s), g, false)}`, 'trade', g, { b: 0, cls: 'mini', off: me(s)[g] < LOT ? `Needs ${LOT}` : '' })}</span></div>`).join('')}
  <p class="soft wrap">Pick a room on the left and click where it goes. Click a person to see what they think.</p>`;
}

// ---- What the buttons do ---------------------------------------------------------------------

const fl = (id: string) => G.s.fleets.find(f => f.id === Number(id));
const tell = (no: string, ok = '') => (no ? toast(no, 'no') : ok && toast(ok));
Object.assign(acts, {
  screen: (a: string) => { go(a as typeof G.screen); placing.kind = ''; if (G.mod === -1) G.mod = 0; },
  speed: (a: string) => { G.speed = Number(a); if (G.speed) G.last = G.speed; },
  tab: (a: string) => { G.tab = a as typeof G.tab; placing.kind = ''; },
  sys: (a: string) => { go('map'); close(); G.sys = G.look = Number(a); G.fleet = 0; },
  guard: (a: string) => {
    const f = fl(a);
    if (!f || f.realm !== G.s.player || f.levy || f.rout) return;
    f.post = f.post >= 0 ? -1 : f.path[f.path.length - 1] ?? f.sys; f.auto = false; f.chase = 0;
    if (f.post >= 0) toast(`${f.name} takes up its post at ${G.s.systems[f.post].name}.`);
  },
  fleet: (a: string) => { go('map'); G.fleet = Number(a); G.sys = -1; },
  toll: (a: string) => setToll(G.s, me(G.s), Number(a)),
  autoHaul: () => { const r = me(G.s); r.autoHaul = !r.autoHaul; },
  resupply: (a: string) => { const f = fl(a), y = f && larder(G.s, f); if (f && y && !f.rout) { f.post = -1; f.auto = false; orderFleet(G.s, f, y.id); toast(`${f.name} heads for ${y.name} to load supplies.`); } },
  trade: (a: string, b: string) => tell(trade(G.s, me(G.s), a as Ware, b === '1')),
  hauler: () => tell(buyHauler(G.s)),
  place: (a: string) => { placing.kind = placing.kind === a ? '' : a; G.mod = placing.kind ? -1 : 0; G.res = 0; },
  res: (a: string) => { G.res = Number(a); G.mod = 0; placing.kind = ''; },
  toggle: (a: string) => { const m = G.s.station.mods.find(q => q.id === Number(a)); if (m) { m.on = !m.on; assign(G.s); } },
  scrap: (a: string) => { tell(scrapModule(G.s, Number(a))); assign(G.s); G.mod = 0; },
  pin: (a: string, b: string) => { const p = G.s.station.people.find(q => q.id === Number(a)); if (p) { p.pinned = b !== '0'; p.job = Number(b); assign(G.s); } },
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
/** Called by the station canvas when the player clicks a spot with a room in hand. */
export function placeAt(s: State, x: number, y: number): void {
  const no = buyModule(s, placing.kind, x, y);
  if (no) { toast(no, 'no'); return; }
  toast(`${MODS[placing.kind].name} started, ${MODS[placing.kind].days} days.`);
  if (lacks(me(s), MODS[placing.kind])) { placing.kind = ''; G.mod = 0; }
}
export const lordLine = (s: State, id: number) => { const l = me(s).lords[id]; return `${n0(l.guard)} of ${n0(guardCap(s, id))}`; };
