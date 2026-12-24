// The two panels beside a world: what to build and what it is for on the left, how well it
// is defended and who runs it on the right. Also the dialog that installs a house on it.

import {
  JUMP, adult, age, allied, crown, fleetPower, fullName, governed, isLord, reachOf, me, near, neighbours, realmPower, ruler, serves, vassals,
  type Build, type Char, type Plan, type State, type Sys,
} from '../dynasty/core.ts';
import { develop, doRecruit, recruitOffer, type Offer } from '../dynasty/actions.ts';
import { DEPOT_CAP, LOAD, PILE_CAP, haulsFor, jumps, portPay, yieldOf } from '../dynasty/economy.ts';
import { NEW_HOUSE, freeBlock, hopefuls, installInvited, installNew, inviteOffer, invitees, setFree, type Hopeful } from '../dynasty/houses.ts';
import { loyalty, opinion } from '../dynasty/people.ts';
import { grant, lordCandidates } from '../dynasty/politics.ts';
import {
  BUILD, BUILDS, FORT, FORT_MAX, PLAN, PLANS, RESERVE, STYLE, buildBlock, buildCost, garrCap, gate, levelOf, maxOf, nextStep, purpose, raze, selfBuilt, shield, shields, siegeForecast, sites, styleOf, used, zoneOf,
  type Siege,
} from '../dynasty/worlds.ts';
import { HOLDS } from '../dynasty/gen.ts';
import { siegeDays } from '../dynasty/war.ts';
import { cede, fealty, makeVassal } from '../dynasty/vassals.ts';

import { vassalRow } from './crown.ts';
import { G, acts, btn, close, esc, fig, meter, n0, open, realmDot, signed, tip, toast, tone, whyList, the } from './ctx.ts';
import { charFace } from './portrait.ts';

export const KIND = { food: 'Farm world', ore: 'Ore belts', fuel: 'Gas giant', trade: 'Trade world' } as const;
export const GIVES = { food: 'food', ore: 'ore', fuel: 'fuel', trade: 'credits' } as const;
export const richText = (y: Sys) => `${KIND[y.kind]}, ${['', 'poor', 'fair', 'rich', 'very rich', 'very rich'][Math.min(5, y.rich)]}`;

/** "loses 62% in 34 days" or "cannot break it". `for you` picks the colour from the defender's side. */
export function siegeText(q: Siege, defending: boolean): string {
  const good = defending ? q.loss > 0.45 : q.loss < 0.35;
  if (!q.wins) return `<b class="${defending ? 'ok' : 'bad'}">cannot break it</b>`;
  if (!q.days) return `<b class="${defending ? 'bad' : 'ok'}">walks in</b>`;
  return `<b class="${good ? 'ok' : q.loss > 0.45 || defending ? 'warn' : ''}">${n0(q.loss * 100)}% lost, ${q.days} days</b>`;
}
export const fortName = (y: Sys) => (y.bastion ? FORT[y.bastion].name : 'No walls');

/** What a building does now, and what the next stage adds. */
function buildText(y: Sys, k: Build): string {
  const lvl = levelOf(y, k), max = maxOf(y, k);
  if (k !== 'fort') return BUILD[k].text;
  const now = lvl ? FORT[lvl].text : '';
  return lvl >= max ? `${now}${max < FORT_MAX ? ' Higher walls need a natural stronghold.' : ''}` : `Next, ${FORT[lvl + 1].name}: ${FORT[lvl + 1].text}`;
}
/** One slot with a building in it. */
function slotRow(s: State, y: Sys, k: Build): string {
  const lvl = levelOf(y, k), max = maxOf(y, k), c = buildCost(y, k), no = buildBlock(s, me(s), y, k), job = y.job?.kind === k ? y.job : null;
  return `<div class="slot"><div class="row between"><b>${k === 'fort' && lvl ? FORT[lvl].name : BUILD[k].name}${max > 1 ? ` <span class="dim">${lvl}/${max}</span>` : ''}</b>${job ? `<small class="warn">${Math.ceil(job.left)} days</small>` : lvl >= max ? '' : btn(`${c.alloy} al ${c.credits} cr`, 'develop', y.id, { b: k, off: no, cls: 'mini', tip: `Improve it, ${c.days} days` })}${lvl && !job && y.owner === s.player ? btn('Clear', 'raze', y.id, { b: k, cls: 'mini', tip: 'Tear it down to free the slot. Nothing comes back.' }) : ''}</div><small>${buildText(y, k)}</small>${job ? meter(job.total - job.left, job.total, 'mid') : ''}</div>`;
}
/** What could go into an empty slot, to choose from. */
function slotDialog(s: State, y: Sys): string {
  const list = BUILDS.filter(k => !levelOf(y, k) && y.job?.kind !== k);
  return `<h2>What goes here?</h2><p>${esc(y.name)} has ${sites(s, y)} slots, ${sites(s, y) - used(y)} still free. A building keeps its slot for good and is improved where it stands. Clearing it later gives nothing back.</p><div class="list tall">${list.map(k => { const c = buildCost(y, k), no = buildBlock(s, me(s), y, k); return `<div class="buy" style="align-items:flex-start"><div><b>${BUILD[k].name}</b>${maxOf(y, k) > 1 ? ` <span class="dim">up to ${maxOf(y, k)} stages</span>` : ''}<small>${k === 'fort' ? `First a ${FORT[1].name.toLowerCase()}, then a gate that closes the lanes${y.hold ? ', and here all the way up to a Great Wall' : ''}.` : BUILD[k].text}</small></div>${btn(`${c.alloy} al ${c.credits} cr`, 'slotPick', y.id, { b: k, off: no, tip: `${c.days} days` })}</div>`; }).join('')}</div><div class="row end">${btn('Not now', 'close')}</div>`;
}

export function planetLeft(s: State): string {
  const y = s.systems[G.sys], v = serves(s, y.owner, s.player) ? s.realms[y.owner] : null, mine = y.owner === s.player || !!v, lord = s.chars[y.lord], l = lord && !v && me(s).lords[lord.id];
  const next = y.plan ? nextStep(s, y, y.plan) : '';
  const mineAll = myWorlds(s);
  let h = `<div class="row between">${btn('Back to the map', 'screen', 'map', { tip: 'Escape' })}${y.owner === s.player && mineAll.length > 1 ? `<span class="row">${btn('&lsaquo;', 'nextWorld', y.id, { b: -1, cls: 'mini', tip: 'The world before this one' })}${btn('&rsaquo;', 'nextWorld', y.id, { b: 1, cls: 'mini', tip: 'The next world of yours' })}</span>` : ''}</div><h2 class="wrap">${y.name}</h2><small>${richText(y)}. ${near(s, y.id).length} lanes meet here.</small>
  <div class="kv wrap"><span>Held by</span><span>${y.owner ? realmDot(s.realms[y.owner]) : 'Nobody'}</span></div>${s.realms[y.owner]?.liege ? `<div class="kv wrap"><span>Vassal of</span><span>${realmDot(s.realms[s.realms[y.owner].liege])}</span></div>` : ''}`;
  if (!mine) return `${h}<p class="soft wrap">You can look, but only its owner builds here.</p>`;
  const have = BUILDS.filter(k => levelOf(y, k) > 0 || y.job?.kind === k), room = sites(s, y);
  if (y.hold) h += `<div class="alert info" style="cursor:default"><b>Natural stronghold: ${y.hold}</b><br><small>${HOLDS[y.hold]} Walls here can go two stages higher than anywhere else, and hold a fifth more.</small></div>`;
  h += `<h3${tip('Each building takes one slot for good, and is improved where it stands. Rich worlds have more slots, your home the most. No world can have everything, so decide what it is for.')}>Building slots <span class="dim">${Math.min(room, have.length)} of ${room}</span></h3>${have.map(k => slotRow(s, y, k)).join('')}${Array.from({ length: Math.max(0, room - have.length) }, () => `<div class="slot empty" data-act="slot" data-a="${y.id}">Empty slot<small>Click to choose a building</small></div>`).join('')}
  <h3>What is this world for?</h3>${PLANS.map(k => `<div class="check ${y.plan === k ? 'on' : ''}" data-act="plan" data-a="${y.id}" data-b="${y.plan === k ? '' : k}"${tip(PLAN[k].text)}><i></i><div class="grow">${PLAN[k].name}</div></div>`).join('')}
  <small>${v ? `${esc(ruler(s, v).name)} decides here${y.plan ? ', and builds this when there is alloy to spare' : `, and left alone ${STYLE[styleOf(ruler(s, v))].toLowerCase()}`}. You can ask for a plan while they are loyal, or pay for something yourself.` : !y.plan ? (selfBuilt(s, y) && !y.lord ? `Left alone it becomes ${{ fortress: 'a fortress', industry: 'an industry', hub: 'a hub' }[purpose(s, y)]} world. Choose one to decide yourself.` : 'Choose one and it builds itself up. Or fill the slots by hand.') : !next ? 'Everything the plan asks for is built.' : l ? `${esc(lord.name)} follows this out of ${lord.fem ? 'her' : 'his'} own purse.` : `Next: ${next === 'fort' ? FORT[y.bastion + 1].name : BUILD[next].name}, once you have ${buildCost(y, next).alloy + RESERVE} alloy. Fortress worlds go first.${selfBuilt(s, y) ? '' : ' Switched off for now.'}`}</small>
  ${v ? '<small>What you build in the slots here, you pay for.</small>' : y.lord ? '' : selfRow(s, y)}`;
  return h;
}

/** Everything you hold yourself or through governors, home first. */
export const myWorlds = (s: State): Sys[] => s.systems.filter(y => y.owner === s.player).sort((a, b) => Number(b.id === me(s).seat) - Number(a.id === me(s).seat) || Number(!!a.lord) - Number(!!b.lord) || a.name.localeCompare(b.name));
/** What this world builds next, if it is left to itself. */
function nextText(s: State, y: Sys): string {
  if (y.job) return `Building: ${y.job.kind === 'fort' ? FORT[Math.min(FORT_MAX, y.bastion + 1)].name : BUILD[y.job.kind].name}, ${Math.ceil(y.job.left)} days`;
  const k = nextStep(s, y, purpose(s, y));
  return k ? `Next: ${k === 'fort' ? FORT[y.bastion + 1].name : BUILD[k].name}, ${buildCost(y, k).alloy} alloy` : 'Built up as far as it goes';
}
const selfRow = (s: State, y: Sys) => { const on = selfBuilt(s, y); return `<div class="check top ${on ? 'on' : ''}" data-act="selfBuild" data-a="${y.id}"${tip(`For this world only. It leaves ${RESERVE} alloy in the store. The switch for all of them at once is on the map, under Auto build.`)}><i></i><div class="grow">Build up this world by itself<small>${on ? nextText(s, y) : 'Only what you choose yourself.'}</small></div></div>`; };
/** The list on the Station screen: every world, what it is, and its own switch. */
export function worldRows(s: State): string {
  return `<p class="soft wrap">Each world has its own buildings and its own switch. Rooms, crews and haulers are at your home, ${esc(s.systems[me(s).seat].name)}.</p>${myWorlds(s).map(y => {
    const on = selfBuilt(s, y), lord = s.chars[y.lord], what = PLAN[purpose(s, y)].name.replace(' world', '');
    return `<div class="item lines" data-act="enter" data-a="${y.id}"><div class="grow"><b>${esc(y.name)}</b><small>${y.id === me(s).seat ? 'Home. ' : ''}${richText(y)} · ${used(y)}/${sites(s, y)} slots${lord ? ` · ${esc(lord.name)} governs` : on ? ` · ${what}. ${nextText(s, y)}` : ''}</small></div>${lord || y.occ ? '' : btn(on ? 'Auto' : 'By hand', 'selfBuild', y.id, { cls: `mini ${on ? 'on' : ''}`, tip: on ? 'It builds itself up. Click to do it by hand.' : 'Click to let it build itself up.' })}</div>`;
  }).join('')}`;
}

/** What each neighbour would pay to take this world with everything they have. */
function forecast(s: State, y: Sys): string {
  const ours = y.owner > 0 && crown(s, y.owner) === s.player, who = ours ? neighbours(s, y.owner).map(id => s.realms[id]).filter(r => r.id !== s.player && !allied(s, r.id, s.player)) : [me(s)];
  const list = who.map(r => ({ r, p: realmPower(s, r.id) })).sort((a, b) => b.p - a.p).slice(0, 4);
  if (!list.length) return '';
  return `<h3${tip('If their whole fleet came here and nobody helped. Losses are what the garrison alone would cost them.')}>${ours ? 'If they came with everything' : 'If you came with everything'}</h3>${list.map(({ r, p }) => `<div class="kv"><span>${realmDot(r)} <small class="dim">${n0(p)}</small></span>${siegeText(siegeForecast(y, p), ours)}</div>`).join('')}`;
}

export function planetRight(s: State): string {
  const y = s.systems[G.sys], r = me(s), mine = y.owner === s.player, seat = r.seat === y.id, cap = garrCap(y), lord = s.chars[y.lord], l = lord && r.lords[lord.id];
  const cut = mine ? shields(s, s.player, y.id) : [];
  let h = `<h3>Defence</h3><div class="kv"><span>${fortName(y)}</span><b>${y.bastion}/${maxOf(y, 'fort')}</b></div>
  <div class="kv"${tip('Fights beside any fleet of yours here, and has to be ground down before the world can fall. Refills when nobody is attacking.')}><span>Garrison</span><b>${n0(y.garr)} of ${cap}</b></div>${cap ? meter(y.garr, cap, y.garr < cap * 0.35 ? 'low' : 'neutral') : ''}
  <div class="kv"><span>Lanes</span>${gate(y) ? '<b class="ok">closed to enemies</b>' : `<b>open</b>`}</div>`;
  if (y.siege > 0) h += `<div class="alert bad">Under siege${y.garr > 0 ? '. The garrison is holding.' : `. Falls in ${Math.max(1, siegeDays(s, y.id) - Math.floor(y.siege))} days.`}</div>`;
  if (y.occ) h += `<div class="alert bad">Occupied by ${esc(s.realms[y.occ].name)}</div>`;
  if (mine && !gate(y)) h += cut.length ? `<div class="alert info" style="cursor:default">Chokepoint: with a gate here, ${esc(s.realms[shield(s, s.player, y.id).foe]?.name ?? 'your neighbours')} would have to break it or go a long way round to reach ${cut.length} of your worlds. ${esc(cut.slice(0, 5).map(i => s.systems[i].name).join(', '))}${cut.length > 5 ? '...' : ''}</div>` : '<small>A gate here protects this world, but the way around it is short.</small>';
  const guns = s.systems.find(g => g !== y && gate(g) && crown(s, g.owner) === crown(s, y.owner) && jumps(s, g.id, y.id) <= zoneOf(g));
  if (guns) h += `<div class="alert info" style="cursor:default">Under the guns of ${esc(guns.name)}. Enemies cannot take this world before that fortress is broken.</div>`;
  h += forecast(s, y);
  if (serves(s, y.owner, s.player)) return `${h}<h3>Who runs it</h3>${vassalRow(s, s.realms[y.owner])}<div class="row wrap">${btn('Loyalty and oath', 'realm', y.owner, { cls: 'primary' })}</div>`;
  if (!mine) {
    const f = s.fleets.filter(q => q.realm === s.player && !q.levy).sort((a, b) => fleetPower(s, b) - fleetPower(s, a))[0];
    return `${h}${f ? `<div class="kv"><span>${esc(f.name)} alone <small class="dim">${n0(fleetPower(s, f))}</small></span>${siegeText(siegeForecast(y, fleetPower(s, f)), false)}</div>` : ''}`;
  }
  h += '<h3>Who runs it</h3>';
  if (seat) h += `<p class="soft">Your home. ${btn('Go aboard the station', 'screen', 'station', { cls: 'mini' })}</p>`;
  else if (lord && l) {
    const v = loyalty(s, r, lord.id), no = freeBlock(s, lord.id);
    h += `<div class="item" data-act="who" data-a="${lord.id}">${charFace(s, lord, 44)}<div class="grow"><b>${esc(fullName(s, lord))}</b><small>${STYLE[y.plan || styleOf(lord)]}. Saved ${n0(l.purse ?? 0)} alloy.</small></div><b class="${tone(v)}">${signed(v)}</b></div>
    <div class="row wrap">${btn('Install another house', 'grantTo', y.id)}${btn('Take it back', 'revoke', y.id, { cls: 'danger', tip: 'The governor will not forget, and the others will notice.' })}
    ${btn('Raise to vassal', 'freeHouse', lord.id, { off: no, tip: 'A realm of their own under your crown: their name, their fleet, their decisions. They pay tribute and owe you what the oath says.' })}</div>`;
  } else h += `<p class="soft">You run it yourself.</p><div class="row wrap">${btn('Install a house here', 'grantTo', y.id, { cls: 'primary', tip: 'A new family, a relative, an officer or a guest from abroad. Make them your vassal, or a governor inside your realm.' })}</div>`;
  h += `<h3>Supply and trade</h3><div class="kv"><span>Yields</span><b>${yieldOf(s, y).toFixed(1)} ${GIVES[y.kind]}/day</b></div>`;
  if (y.port) h += `<div class="kv"><span>Port dues</span><b>${portPay(s, y).toFixed(1)} credits/day</b></div>`;
  if (!seat && !y.lord) h += `<div class="kv"${tip(`${jumps(s, r.seat, y.id)} jumps from home. A hauler carries ${LOAD} and needs ${JUMP * 2} days per jump there and back, half that near a port.`)}><span>Keeps busy</span><b>${haulsFor(s, r, y).toFixed(1)} haulers</b></div><div class="kv"><span>Waiting for haulers</span><b class="${y.pile > PILE_CAP - 5 ? 'bad' : ''}">${n0(y.pile)} of ${PILE_CAP}</b></div>`;
  if (y.depot >= 0) h += `<div class="kv"${tip('Feeds your fleets up to two jumps away, also across the border. Haulers fill it on their own.')}><span>Naval base</span><b>${n0(y.depot)} of ${DEPOT_CAP}</b></div>${meter(y.depot, DEPOT_CAP)}<div class="row wrap">${btn(r.rally === y.id ? 'New wings gather here' : 'Gather new wings here', 'rally', y.id, { cls: r.rally === y.id ? 'on' : '', tip: 'Ordered wings join the fleet at this base instead of at home.' })}</div>`;
  return h;
}

// ---- Installing a house -------------------------------------------------------------------------------

/** What the installed house becomes. */
let as: 'vassal' | 'lord' = 'vassal';
let fresh: { key: string; list: Hopeful[] } = { key: '', list: [] };
const person = (s: State, y: Sys, c: Char, note: string, act: string, b: string | number, off = '', why = '') =>
  `<div class="item ${off ? 'off' : ''}" ${off ? '' : `data-act="${act}" data-a="${y.id}" data-b="${b}"`}${tip(why)}>${charFace(s, c, 44)}<div class="grow"><b>${esc(fullName(s, c))}, ${age(s, c)}</b><small>${note}</small></div><small style="text-align:right">${STYLE[styleOf(c)]}<br>${off ? `<span class="bad">${off}</span>` : `Command ${c.skills.command}, steward ${c.skills.steward}`}</small></div>`;
/** Giving a world away also gives away what it makes; say so when little else makes it. */
function lastOf(s: State, y: Sys): string {
  const rest = s.systems.filter(q => q.owner === s.player && q !== y && !q.lord && !q.occ && q.kind === y.kind).reduce((n, q) => n + yieldOf(s, q), 0), gone = y.lord ? 0 : yieldOf(s, y);
  return gone > 0.3 && rest < gone * 0.6 && y.kind !== 'trade' ? `<div class="alert" style="cursor:default">${rest ? 'Most' : 'All'} of your ${GIVES[y.kind]} comes from here. Whoever gets this world keeps it and pays you in credits, so you would have to buy ${GIVES[y.kind]}${y.kind === 'ore' ? ' to make alloy for ships' : ''}.</div>` : '';
}
function installDialog(s: State, y: Sys): string {
  const r = me(s), boss = ruler(s, r), key = `${s.player}|${Math.floor(s.day / 60)}|${s.next}`;
  if (fresh.key !== key) fresh = { key, list: hopefuls(s) };
  const all = lordCandidates(s, r).filter(c => c.id !== y.lord), traits = (c: Char) => c.traits.join(', ');
  const group = (name: string, why: string, rows: string[]) => (rows.length ? `<h3${tip(why)}>${name}</h3>${rows.join('')}` : '');
  const answer = (o: Offer) => `${whyList(o.reasons)}<b class="${o.ok ? 'ok' : 'bad'}">${o.ok ? 'Would come' : o.block || 'Would refuse'}</b>`;
  const abroad = invitees(s).map(c => ({ c, o: inviteOffer(s, c) })).sort((a, b) => Number(b.o.ok) - Number(a.o.ok)).slice(0, 6);
  const cells = Object.values(s.chars).filter(c => !c.died && c.heldBy === s.player && c.realm !== s.player && !c.ward && adult(s, c) && !isLord(s, c)).map(c => ({ c, o: recruitOffer(s, c) }));
  const kept = vassals(s, r.id).sort((a, b) => fealty(s, b) - fealty(s, a));
  return `<h2>Install a house on ${y.name}</h2>
  <div class="two"><div class="check ${as === 'vassal' ? 'on' : ''}" data-act="asWhat" data-a="vassal"><i></i><div class="grow"><b>As your vassal</b><small>A realm of their own under ${the(r.name)}. Own fleet, own court, own decisions. Pays tribute, fights beside you.</small></div></div>
  <div class="check ${as === 'lord' ? 'on' : ''}" data-act="asWhat" data-a="lord"><i></i><div class="grow"><b>As a governor of your realm</b><small>The world stays yours. They run it, pay tax, and raise a guard you can call up. You watch ${governed(s, r.id)} of the ${reachOf(s, r)} governed worlds you can keep an eye on.</small></div></div></div>
  <p>A soldier builds walls, a steward builds works, a talker builds ports. Anyone strong and unhappy may leave.</p>${lastOf(s, y)}<div class="list tall">
  ${group('Your vassals', 'The world becomes part of their realm.', kept.map(v => `<div class="item" data-act="cede" data-a="${y.id}" data-b="${v.id}">${charFace(s, ruler(s, v), 44)}<div class="grow"><b>${realmDot(v)}</b><small>${esc(ruler(s, v).name)} · loyalty ${signed(fealty(s, v))}</small></div><small>Give it to them</small></div>`))}
  ${group('Raise a new house', 'A family of no name yet. They owe you everything.', fresh.list.map(h => person(h.s, y, h.c, `${traits(h.c)} · ${NEW_HOUSE} credits`, 'raise', h.style, r.credits < NEW_HOUSE ? `Needs ${NEW_HOUSE} credits` : '')))}
  ${group('Your family', 'A branch of your own house. Closest to you, and closest to your chair.', all.filter(c => c.dyn === r.dyn && !r.lords[c.id]).slice(0, 6).map(c => person(s, y, c, `${traits(c)} · thinks ${signed(opinion(s, c, boss))} of you`, 'grant', c.id)))}
  ${group('Your officers and courtiers', '', all.filter(c => c.dyn !== r.dyn && !r.lords[c.id]).slice(0, 6).map(c => person(s, y, c, `${traits(c)} · thinks ${signed(opinion(s, c, boss))} of you`, 'grant', c.id)))}
  ${group('Invite from other houses', 'Relatives of other rulers with no land of their own. Their family will like you for it, and remember where they are.', abroad.map(({ c, o }) => person(s, y, c, `${traits(c)} · ${realmDot(s.realms[c.realm])}`, 'invite', c.id, o.ok ? '' : 'would refuse', answer(o))))}
  ${group('Your prisoners', 'They change sides and get land for it. Their old ruler will hate it.', cells.map(({ c, o }) => person(s, y, c, `${traits(c)} · ${realmDot(s.realms[c.realm])}`, 'turn', c.id, o.ok ? '' : 'would refuse', answer(o))))}
  ${group('Lords you already have', as === 'vassal' ? 'They become your vassal with all the worlds they hold.' : 'More land makes them happier and stronger.', all.filter(c => r.lords[c.id]).slice(0, 6).map(c => person(s, y, c, `${s.systems.filter(q => q.lord === c.id).map(q => q.name).join(', ')} · loyalty ${signed(loyalty(s, r, c.id))}`, 'grant', c.id)))}</div>
  <div class="row end wrap">${btn('Not now', 'close')}</div>`;
}
const settled = (id: number) => {
  const s = G.s, y = s.systems[id], c = s.chars[y.lord];
  close();
  if (!c) return;
  const v = as === 'vassal' ? makeVassal(s, c.id) : null;
  toast(v ? `${v.name} rules ${y.name} as your vassal. Click it to set the oath.` : `${fullName(s, c)} now holds ${y.name}.`);
};
/** Your own free world, or nothing: the dialog can be open while things change. */
const mineAt = (a: string) => { const y = G.s.systems[Number(a)]; return y && y.owner === G.s.player && !y.occ && me(G.s).seat !== y.id ? y : null; };
Object.assign(acts, {
  enter: (a: string) => { const y = G.s.systems[Number(a)]; if (!y) return; close(); G.sys = y.id; G.fleet = 0; G.screen = 'planet'; },
  develop: (a: string, b: string) => { const no = develop(G.s, Number(a), b as Build), y = G.s.systems[Number(a)]; if (no) toast(no, 'no'); else toast(`${b === 'fort' ? FORT[y.bastion + 1].name : BUILD[b as Build].name} started at ${y.name}, ${y.job!.total} days.`); },
  selfBuild: (a: string) => { const y = G.s.systems[Number(a)]; if (y?.owner !== G.s.player || y.lord) return; y.auto = !selfBuilt(G.s, y); toast(y.auto ? `${y.name} builds itself up.` : `${y.name} waits for your orders.`); },
  nextWorld: (a: string, b: string) => { const l = myWorlds(G.s), i = l.findIndex(y => y.id === Number(a)); if (i >= 0) acts.enter(String(l[(i + Number(b) + l.length) % l.length].id), ''); },
  slot: (a: string) => { const y = G.s.systems[Number(a)]; if (!y) return; if (y.job) toast(`Busy with the ${BUILD[y.job.kind].name.toLowerCase()} for ${Math.ceil(y.job.left)} more days.`, 'no'); else open(() => slotDialog(G.s, y)); },
  slotPick: (a: string, b: string) => { close(); acts.develop(a, b); },
  raze: (a: string, b: string) => { const y = G.s.systems[Number(a)], k = b as Build; if (y?.owner === G.s.player) open(() => `<h2>Clear the ${(k === 'fort' ? FORT[y.bastion].name : BUILD[k].name).toLowerCase()}?</h2><p>The slot on ${esc(y.name)} becomes free again. Nothing you paid comes back${k === 'fort' ? ', and the garrison goes home' : ''}.</p><div class="row end">${btn('Keep it', 'close')}${btn('Clear it', 'razeYes', a, { b, cls: 'danger' })}</div>`, 'small'); },
  razeYes: (a: string, b: string) => { const y = G.s.systems[Number(a)]; if (y?.owner === G.s.player && !y.occ && !y.siege) raze(y, b as Build); close(); },
  asWhat: (a: string) => { as = a as typeof as; },
  cede: (a: string, b: string) => { const y = mineAt(a), v = G.s.realms[Number(b)]; if (y && v?.liege === G.s.player) { cede(G.s, y.id, v); close(); toast(`${y.name} now belongs to ${v.name}.`); } },
  cedeList: (a: string) => {
    const s = G.s, v = s.realms[Number(a)];
    if (v) open(() => { const list = s.systems.filter(y => y.owner === s.player && !y.lord && !y.occ && y.id !== me(s).seat); return `<h2>Which world goes to ${esc(v.name)}?</h2><div class="list">${list.map(y => `<div class="item" data-act="cede" data-a="${y.id}" data-b="${v.id}"><div class="grow"><b>${y.name}</b><small>${richText(y)}, ${Math.min(...s.systems.filter(q => q.owner === v.id).map(q => jumps(s, q.id, y.id)))} jumps from their nearest world</small></div></div>`).join('') || '<small>You rule no world yourself besides your home.</small>'}</div><div class="row end wrap">${btn('Not now', 'close')}</div>`; });
  },
  plan: (a: string, b: string) => {
    const q = G.s.systems[Number(a)], v = G.s.realms[q?.owner];
    if (v && serves(G.s, v.id, G.s.player)) {
      if (fealty(G.s, v) < 0) toast(`${ruler(G.s, v).name} is in no mood for your wishes.`, 'no'); else { q.plan = b as Plan; if (b) toast(`${ruler(G.s, v).name} agrees: ${q.name} will become a ${PLAN[b as Exclude<Plan, ''>].name.toLowerCase()}.`); }
      return;
    }
    const y = mineAt(a) ?? (me(G.s).seat === Number(a) ? G.s.systems[Number(a)] : null); if (y) { y.plan = b as Plan; if (b) toast(`${y.name} will become a ${PLAN[b as Exclude<Plan, ''>].name.toLowerCase()}.`); }
  },
  rally: (a: string) => { const r = me(G.s), id = Number(a); r.rally = r.rally === id ? -1 : id; toast(r.rally < 0 ? 'New wings gather at home again.' : `New wings gather at ${G.s.systems[id].name}.`); },
  grantTo: (a: string) => { if (mineAt(a)) open(() => (mineAt(a) ? installDialog(G.s, G.s.systems[Number(a)]) : ''), 'wide'); },
  grant: (a: string, b: string) => { const y = mineAt(a); if (y) { grant(G.s, me(G.s), y.id, Number(b)); settled(y.id); } },
  raise: (a: string, b: string) => { const y = mineAt(a), h = fresh.list.find(x => x.style === b); if (!y || !h) return; const no = installNew(G.s, y.id, h.style, h.seed); if (no) toast(no, 'no'); else settled(y.id); },
  invite: (a: string, b: string) => { const y = mineAt(a), c = G.s.chars[Number(b)]; if (y && c && inviteOffer(G.s, c).ok) { installInvited(G.s, y.id, c); G.s.goals.deal = true; settled(y.id); } },
  turn: (a: string, b: string) => { const y = mineAt(a), c = G.s.chars[Number(b)]; if (y && c && recruitOffer(G.s, c).ok) { doRecruit(G.s, c); grant(G.s, me(G.s), y.id, c.id); settled(y.id); } },
  freeHouse: (a: string) => {
    const s = G.s, c = s.chars[Number(a)], lands = s.systems.filter(y => y.lord === c.id).map(y => y.name).join(', ');
    open(() => `<h2>Raise ${esc(c.name)} to vassal?</h2><div class="faces wrap">${fig(s, c)}</div><p>${esc(lands)} become a realm of their own under your crown, with their own fleet, court and decisions. They pay tribute and fight for you as the oath says, and you can change the oath at any time. You no longer order their ships, and if ${esc(c.name)} or an heir comes to dislike you, they may leave.</p><p>You have ${vassals(s, s.player).length} vassal${vassals(s, s.player).length === 1 ? '' : 's'} now.</p><div class="row end">${btn('Keep them as a lord', 'close')}${btn('Raise them', 'freeYes', c.id, { cls: 'primary' })}</div>`, 'small');
  },
  freeYes: (a: string) => {
    const s = G.s, id = Number(a);
    if (freeBlock(s, id)) return;
    const n = setFree(s, id);
    close();
    if (n) { toast(`${n.name} is your vassal now.`); if (G.screen === 'court') { G.who = me(s).ruler; } }
  },
});
