// The Worlds screen: everything you own in one place. Every world with its slots, every station in
// orbit, the market, the people you know by name, and the shipyards.

import { CLS_NAME, PAY, YEAR, clamp, direct, fleetPower, fullName, me, supplyCap, type State, type Sys, type Ware } from '../dynasty/core.ts';
import { buyHauler, haulerBlock } from '../dynasty/actions.ts';
import { CONTRACT, CONTRACTS, CONTRACT_YEARS, contractPrice, contractsOf, endSupply, signSupply, suppliers } from '../dynasty/deals.ts';
import { DEPOT_CAP, HAULER, LOT, REGULAR, BUY, SELL, STEADY, WARES, alloyCap, haulersBusy, haulersNeeded, industry, lotPrice, mostLots, storeCap, trade, tradeBlock, upkeep } from '../dynasty/economy.ts';
import { restless, settleYears } from '../dynasty/order.ts';
import { COMPANY, TRADES, aboard, beds, berths, mood, moodTarget, morale, thoughts } from '../dynasty/station.ts';
import { BUILD, PLAN, count, garrCap, gate, levelOf, nameOf, purpose, selfBuilt, shields } from '../dynasty/worlds.ts';
import { G, acts, btn, close, esc, go, meter, n0, open, realmDot, signed, tip, toast, tone, whyList, type Tab } from './ctx.ts';
import { icon } from './icons.ts';
import { fortName, myWorlds, nextText, richText } from './planet.ts';
import { resFace } from './portrait.ts';
import { choose, slots } from './surface.ts';
import { shipOrders } from './yard.ts';
import { army, armySide } from './ground.ts';
import { autoBox } from './autobox.ts';

const line = (k: string, v: string, t = '', cls = '') => `<div class="kv"${tip(t)}><span>${k}</span><b class="${cls}">${v}</b></div>`;

// ---- Worlds and stations --------------------------------------------------------------------------

const unrestTag = (s: State, y: Sys) => ((y.unrest ?? 0) >= 1 ? `<span class="tag ${y.unrest! > 40 ? 'bad' : 'warn'}"${tip(`Unrest ${n0(y.unrest!)}. The world yields less, and past 40 it may rise. Quiet in about ${settleYears(s, y).toFixed(1)} years at this pace.`)}>unrest ${n0(y.unrest!)}</span>` : '');
function worldRow(s: State, y: Sys): string {
  const on = selfBuilt(s, y), lord = s.chars[y.lord], home = y.id === me(s).seat, orbit = G.tab === 'stations';
  const district = (k: 'works' | 'city') => `<span class="pipbox" data-act="slot" data-a="${y.id}" data-b="b:${k}"${tip(`<b>${nameOf(y, k)}</b> ${levelOf(y, k)} of ${BUILD[k].max}<br>${BUILD[k].text}`)}>${icon(k, y.kind, 18)}<b>${levelOf(y, k)}</b></span>`;
  const state = y.occ ? `<span class="bad">Occupied by ${esc(s.realms[y.occ].name)}</span>` : y.siege > 0 ? '<span class="bad">Under siege</span>' : orbit ? `${fortName(y)}, garrison ${n0(y.garr)} of ${garrCap(y)}${y.depot >= 0 ? `. Base ${n0(y.depot)} of ${DEPOT_CAP}` : ''}` : lord ? `${esc(lord.name)} governs` : on || y.job || y.queue ? nextText(s, y) : 'Waits for your orders';
  const crossing = orbit && !gate(y) && shields(s, s.player, y.id).length > 1;
  return `<div class="wrow"><div class="wname" data-act="enter" data-a="${y.id}"><b>${esc(y.name)}${home ? ' <small class="ok">home</small>' : ''}</b><small>${richText(y)}</small></div>
  <div class="wdist">${orbit ? '' : district('works') + district('city')}</div><div class="tilegrid">${slots(s, y, orbit ? 'orbit' : 'ground', 'slot')}</div>
  <div class="wstate"><small>${state}</small>${unrestTag(s, y)}${crossing ? `<span class="tag warn"${tip('A gate here shuts land of yours off from your neighbours.')}>crossing</span>` : ''}</div>
  <div class="wact">${orbit ? (gate(y) ? '<span class="ok">Lanes shut</span>' : y.plan === 'fortress' ? '<small>Becoming a fortress</small>' : home ? '' : btn('Fortress', 'plan', y.id, { b: 'fortress', cls: 'mini', tip: 'Builds walls, a naval base and barracks here by itself whenever there is alloy to spare.' })) : lord || y.occ ? '' : btn(on ? 'Auto' : 'By hand', 'selfBuild', y.id, { cls: `mini ${on ? 'on' : ''}`, tip: on ? `Builds itself up as ${PLAN[purpose(s, y)].name.toLowerCase()}. Click to do it by hand.` : 'Click to let it build itself up.' })}</div></div>`;
}
function worlds(s: State): string {
  const l = myWorlds(s).slice(), v = (y: Sys) => (G.tab === 'stations' ? (gate(y) ? 0 : shields(s, s.player, y.id).length > 1 ? 1 : 2) : 0);
  return l.map(y => ({ y, v: v(y) })).sort((a, b) => a.v - b.v).map(x => worldRow(s, x.y)).join('');
}
function daily(s: State): string {
  const r = me(s), q = industry(s), up = direct(s, r.id).reduce((n, y) => n + upkeep(y), 0);
  return `<h3${tip('Averages over the last season, without what you spend on building and ships.')}>Every day, all in all</h3>${WARES.map(g => line(g[0].toUpperCase() + g.slice(1), signed(r.flow?.[g] ?? 0, 1), '', tone(Math.round((r.flow?.[g] ?? 0) * 10)))).join('')}
  ${line('Foundries', `${q.takes.toFixed(1)} ore to ${q.makes.toFixed(1)} alloy`, 'When there is ore in store. Happy people get more done.')}
  ${line('Used at home', `${q.eat.toFixed(1)} food, ${q.burn.toFixed(1)} fuel`)}${line('Upkeep of buildings', `${up.toFixed(1)} credits`, `Every building costs a little. Crews cost ${PAY.toFixed(2)} for every mouth aboard your fleets.`)}`;
}
function worldsSide(s: State): string {
  const r = me(s), hot = restless(s, r.id), need = haulersNeeded(s, r);
  return `${autoBox(s)}${daily(s)}
  <h3>Haulers</h3>${line('Flying, owned, berths', `${haulersBusy(s, r.id)}, ${r.haulers}, ${berths(s)}`, 'They bring goods home and fill your naval bases. Six berths, and three more for every port.')}${line('Needed', need.toFixed(1), '', need > r.haulers + 0.4 ? 'warn' : '')}
  <div class="check ${r.autoHaul ? 'on' : ''}" data-act="autoHaul"><i></i><div class="grow">Buy haulers when they are needed</div></div><div class="row">${btn(`Buy one, ${HAULER.alloy} al ${HAULER.credits} cr`, 'hauler', '', { off: haulerBlock(s), cls: 'mini' })}</div>
  ${hot.length ? `<h3${tip('Worlds taken by force stay angry for years, and the more of them you have at once, the slower all of them settle.')}>Restless worlds</h3>${hot.sort((a, b) => b.unrest! - a.unrest!).map(y => `<div class="kv" data-act="enter" data-a="${y.id}" style="cursor:pointer"><span>${esc(y.name)}</span><b class="${y.unrest! > 40 ? 'bad' : 'warn'}">${n0(y.unrest!)}, ${settleYears(s, y).toFixed(1)} years</b></div>`).join('')}` : ''}`;
}
function stationsSide(s: State): string {
  const l = myWorlds(s).filter(y => y.id !== me(s).seat && !y.lord && !gate(y) && y.plan !== 'fortress').map(y => ({ y, n: shields(s, s.player, y.id).length })).filter(x => x.n > 1).sort((a, b) => b.n - a.n).slice(0, 6);
  return `<p class="soft">Every world has a small station in orbit with two slots, and room for two more segments. Most need nothing but a port. The few that stand at a crossing are worth a fortress.</p>
  <div class="wrap">${line('Gates that hold', String(s.systems.filter(y => y.owner === s.player && gate(y)).length))}${line('Naval bases', String(count(s, s.player, 'base')))}${line('Ports', String(count(s, s.player, 'port')))}${line('Shipyards', String(count(s, s.player, 'yard')), 'The first builds your wings. Up to four more make all of them 25% faster each.')}</div>
  ${l.length ? `<h3>Worth a fortress</h3>${l.map(({ y, n }) => `<div class="kv"><span>${esc(y.name)}, shields ${n} worlds</span>${btn('Fortress', 'plan', y.id, { b: 'fortress', cls: 'mini' })}</div>`).join('')}` : ''}`;
}

// ---- Market ------------------------------------------------------------------------------------------

const MIN = [0, 40, 80, 120, 200], MAX = [0, 100, 200, 400, 800];
function wareCard(s: State, g: Ware): string {
  const r = me(s), cap = g === 'alloy' ? alloyCap(s, r) : storeCap(s, r), most = mostLots(s, r, g), flow = r.flow?.[g] ?? 0, k = r.keep?.[g] ?? { min: 0, max: 0 }, left = flow < -0.05 ? r[g] / -flow : 0, all = Math.floor(r[g] / LOT);
  const buy = (n: number, label: string) => btn(`${label} <span class="cr">${lotPrice(s, r, g, true, n)} cr</span>`, 'buyLots', g, { b: n, off: tradeBlock(s, r, g, true, n) });
  const sell = (n: number, label: string) => btn(`${label} <span class="cr">${lotPrice(s, r, g, false, n)} cr</span>`, 'sellLots', g, { b: n, off: tradeBlock(s, r, g, false, n) });
  const seg = (list: number[], key: 'min' | 'max') => `<span class="seg">${list.map(n => btn(n ? String(n) : 'Off', key === 'min' ? 'keepMin' : 'keepMax', g, { b: n, cls: `mini ${k[key] === n ? 'on' : ''}`, off: n > cap ? `Your stores hold ${n0(cap)}` : '' })).join('')}</span>`;
  return `<div class="ware panel"><div class="row between"><h2>${g[0].toUpperCase() + g.slice(1)}</h2><b class="num">${n0(r[g])} <small class="dim">of ${n0(cap)}</small></b></div>${meter(r[g], cap, flow < -0.05 && left < 120 ? 'low' : 'neutral')}
  <div class="kv"><span>Change a day</span><b class="${tone(Math.round(flow * 10))}">${signed(flow, 1)}${left ? `, gone in ${left > 240 ? `${n0(left / YEAR)} years` : `${n0(left)} days`}` : ''}</b></div>
  <h3>Buy now</h3><div class="row">${buy(1, '20')}${buy(5, '100')}${most > 1 && most !== 5 ? buy(most, `Most: ${most * LOT}`) : ''}</div><h3>Sell now</h3><div class="row">${sell(1, '20')}${sell(5, '100')}${all > 5 ? sell(all, `All: ${all * LOT}`) : ''}</div>
  <h3${tip(`Traders bring up to ${STEADY} a day whenever you fall below this, at ${(BUY[g] * REGULAR).toFixed(1)} credits each. The price does not climb.`)}>Always keep at least</h3>${seg(MIN, 'min')}
  <h3${tip(`Everything above this is sold, up to ${STEADY} a day, at ${SELL[g].toFixed(2)} credits each.`)}>Sell what is above</h3>${seg(MAX, 'max')}
  <div class="row wrap">${btn('Find a supplier', 'contracts', g, { b: 1, cls: 'mini', tip: `${CONTRACT[g]} a day at ${contractPrice(g, true)} credits each, for ${CONTRACT_YEARS} years. The cheapest way to cover a lasting shortage.` })}${btn('Find a buyer', 'contracts', g, { b: 0, cls: 'mini', tip: `${CONTRACT[g]} a day at ${contractPrice(g, false)} credits each. Pays nearly twice what traders do.` })}</div></div>`;
}
const market = (s: State) => `<div class="wares">${WARES.map(g => wareCard(s, g)).join('')}</div>`;
function marketSide(s: State): string {
  const l = contractsOf(s, s.player);
  return `<h3>Contracts <span class="dim">${l.length} of ${CONTRACTS}</span></h3>${l.map(d => { const buy = d.to === s.player, o = s.realms[buy ? d.from : d.to]; return `<div class="contract"><div class="row between"><b>${realmDot(o)}</b>${btn('End', 'endDeal', d.id, { cls: 'mini' })}</div><small>${buy ? 'Sends you' : 'Takes'} ${d.rate} ${d.good} a day for ${(d.rate * d.price).toFixed(1)} credits, ${((d.until - s.day) / YEAR).toFixed(1)} years left${d.ok ? '' : `. <span class="bad">${buy ? 'You cannot pay' : 'You have too little to send'}</span>`}</small></div>`; }).join('') || '<small>None yet. Another house can cover a shortage for years, for less than the free traders ask.</small>'}
  ${daily(s)}<p class="soft wrap">Free traders sell any amount, but every ${LOT} bought in a hurry makes the next ${LOT} 3% dearer for a few days. Standing orders and contracts do not have that problem.</p>`;
}

// ---- People -------------------------------------------------------------------------------------------

const doing = (s: State, id: number): string => {
  const p = s.station.people.find(q => q.id === id)!, f = p.fleet ? s.fleets.find(x => x.id === p.fleet) : undefined;
  return p.fleet ? `Leads a ${CLS_NAME[p.cls].toLowerCase()} wing, ${esc(f?.name ?? '')}` : `${TRADES[p.knack] ?? 'Settler'} at ${esc(s.systems[p.at]?.name ?? 'home')}`;
};
const people = (s: State) => `<div class="folk">${s.station.people.slice().sort((a, b) => (a.fleet ? 1 : 0) - (b.fleet ? 1 : 0) || a.mood - b.mood).map(p => `<div class="item ${G.res === p.id ? 'on' : ''}" data-act="res" data-a="${p.id}">${resFace(s, p, 34)}<div class="grow"><b>${esc(p.name)}</b><small>${doing(s, p.id)}</small>${p.fleet ? '' : meter(p.mood)}</div></div>`).join('')}</div>`;
function peopleSide(s: State): string {
  const p = s.station.people.find(q => q.id === G.res), pop = aboard(s).length, av = mood(s), room = count(s, s.player, 'commons') * COMPANY;
  const top = `${line('At home', `${pop}, homes for ${beds(s)}`, 'More homes come with every world and every city. People arrive while there is room and the mood is decent.', pop > beds(s) ? 'bad' : '')}${line('Mood', n0(av), 'Below 27 they strike.')}${meter(av)}${line('Work done', `${n0(100 * morale(s))}%`, 'Foundries and shipyards run on people. The mood decides how hard they work.')}${line('Room in the Commons', `${room} for ${pop}`, `One Commons has room for ${COMPANY}.`, room < pop ? 'warn' : '')}`;
  if (!p) return `${top}<p class="soft wrap">These are the ones you know by name. They crew your ships and run your workshops. Click one to see what is on their mind.</p>`;
  return `<div class="head">${resFace(s, p, 72)}<div class="grow"><h2>${esc(p.name)}</h2><small>${Math.floor((s.day - p.born) / YEAR)}, ${doing(s, p.id)}</small></div></div>
  ${line('Mood', `${n0(p.mood)}${p.fleet ? '' : ` <small>heading to ${n0(clamp(moodTarget(s, p), 0, 100))}</small>`}`)}${meter(p.mood)}${p.fleet ? '<p class="soft wrap">Out with the fleet. If their wing is lost, so are they.</p>' : `<h3>On their mind</h3>${whyList(thoughts(s, p))}`}<h3>Everybody</h3>${top}`;
}

// ---- Ships ----------------------------------------------------------------------------------------------

const shipsSide = (s: State) => `<h3>Your fleets</h3>${s.fleets.filter(f => f.realm === s.player && !f.fort).map(f => `<div class="item" data-act="toFleet" data-a="${f.id}"><div class="grow"><b>${esc(f.name)}</b><small>${s.systems[f.sys].name}${s.chars[f.cmd] ? `, ${esc(fullName(s, s.chars[f.cmd]))}` : ''}. Supply ${n0((100 * f.supply) / Math.max(1, supplyCap(f)))}%</small></div><b class="num">${n0(fleetPower(s, f))}</b></div>`).join('') || '<small>None.</small>'}`;

const TABS: [Tab, string][] = [['worlds', 'Worlds'], ['stations', 'Stations'], ['market', 'Market'], ['people', 'People'], ['ships', 'Ships'], ['army', 'Army']];
export function realmPage(s: State): string {
  const main = { worlds, stations: worlds, market, people, ships: shipOrders, army }[G.tab](s), side = { worlds: worldsSide, stations: stationsSide, market: marketSide, people: peopleSide, ships: shipsSide, army: armySide }[G.tab](s);
  return `<div class="realm"><nav class="row">${TABS.map(([id, n]) => btn(n, 'tab', id, { cls: G.tab === id ? 'on' : '' })).join('')}</nav><section class="main ${G.tab}">${main}</section><section class="side">${side}</section></div>`;
}

const ware = (a: string) => a as Ware;
function keep(g: Ware, key: 'min' | 'max', n: number): void {
  const r = me(G.s), k = { min: 0, max: 0, ...r.keep?.[g], [key]: n };
  // Buying up to a line above the one where selling starts would go in circles.
  if (k.min && k.max && k.max <= k.min) k[key === 'min' ? 'max' : 'min'] = 0;
  r.keep = { ...r.keep, [g]: k };
}
const deal = (a: string, n: number, buy: boolean) => { const no = trade(G.s, me(G.s), ware(a), buy, n); toast(no || `${n * LOT} ${a} ${buy ? 'bought' : 'sold'}.`, no ? 'no' : ''); };
Object.assign(acts, {
  tab: (a: string) => { close(); G.tab = a as Tab; go('worlds'); },
  toFleet: (a: string) => { const f = G.s.fleets.find(x => x.id === Number(a)); if (f) { acts.fleet(a, ''); G.look = f.sys; } },
  slot: (a: string, b: string) => { const y = G.s.systems[Number(a)]; if (y) { acts.enter(a, ''); choose(y, b); } },
  buyLots: (a: string, b: string) => deal(a, Number(b), true),
  sellLots: (a: string, b: string) => deal(a, Number(b), false),
  keepMin: (a: string, b: string) => keep(ware(a), 'min', Number(b)),
  keepMax: (a: string, b: string) => keep(ware(a), 'max', Number(b)),
  hauler: () => { const no = buyHauler(G.s); if (no) toast(no, 'no'); },
  autoHaul: () => { const r = me(G.s); r.autoHaul = !r.autoHaul; },
  res: (a: string) => { G.res = G.res === Number(a) ? 0 : Number(a); },
  endDeal: (a: string) => endSupply(G.s, Number(a)),
  contracts: (a: string, b: string) => open(() => {
    const s = G.s, g = ware(a), buy = b === '1', l = suppliers(s, g, buy);
    return `<h2>${buy ? `Who sends you ${g}?` : `Who takes your ${g}?`}</h2><p>${CONTRACT[g]} a day for ${CONTRACT_YEARS} years, at ${contractPrice(g, buy)} credits each. It ends if you go to war with each other.</p><div class="list">${l.slice(0, 14).map(({ r, o }) => `<div class="item ${o.ok ? '' : 'off'}" ${o.ok ? `data-act="signDeal" data-a="${r.id}" data-b="${g}:${b}"` : ''}${tip(whyList(o.reasons))}><div class="grow"><b>${realmDot(r)}</b><small>${n0(r[g])} ${g} in store</small></div><small class="${o.ok ? 'ok' : 'bad'}">${o.ok ? 'would agree' : 'would refuse'}</small></div>`).join('') || '<small>Nobody near enough can. You may have reached the most contracts you can run, or your gates are shut.</small>'}</div><div class="row end">${btn('Not now', 'close')}</div>`;
  }),
  signDeal: (a: string, b: string) => {
    const s = G.s, r = s.realms[Number(a)], [g, way] = b.split(':'), buy = way === '1';
    if (!r || !suppliers(s, ware(g), buy).some(x => x.r === r && x.o.ok)) return;
    signSupply(s, r, ware(g), buy); s.goals.deal = true; close(); toast(`${r.name} signs.`);
  },
});
