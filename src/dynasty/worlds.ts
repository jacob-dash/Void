// Building up a world: works, a fortress, a naval base, a port. And what a fortress does:
// it closes the lanes through its system, and it makes whoever wants in pay for it.

import {
  alive, allied, clamp, crown, serves, fleetPower, hostile, jumps, log, near, neighbours, points, route, ruler, shipCount,
  type Build, type Char, type Fleet, type Plan, type Realm, type State, type Sys,
} from './core.ts';
import { buildWings, makeFleet } from './gen.ts';
import { remember } from './people.ts';

export interface FortLevel { name: string; text: string; cap: number; alloy: number; days: number }
/** Index = level. Each stage does something the one before did not. */
export const FORT: FortLevel[] = [
  { name: 'Open', text: 'Only the local militia. It stops fleets weaker than itself and shoots them to pieces, no more.', cap: 100, alloy: 0, days: 0 },
  { name: 'Watch post', text: 'A small garrison that has to be fought down before the world can fall.', cap: 200, alloy: 40, days: 15 },
  { name: 'Gate', text: 'Closes the lanes until it is taken. Enemies who come here can only go back the way they came. Your worlds one jump around it are under its guns too: enemies there can go on to the fortress or back, and cannot take those worlds first.', cap: 600, alloy: 60, days: 20 },
  { name: 'Gun line', text: 'Your beaten fleets fall back under its guns: 40% of the losses saved within two jumps.', cap: 1100, alloy: 90, days: 28 },
  { name: 'Minefields', text: 'Every enemy fleet loses 8% of its ships the moment it arrives.', cap: 1900, alloy: 130, days: 36 },
  { name: 'Citadel', text: 'Its guns reach two jumps, and the garrison recovers twice as fast. Only on a natural stronghold.', cap: 3000, alloy: 180, days: 45 },
  { name: 'Great Wall', text: 'Besiegers lose half as much again, every day. It takes the greatest fleets in the galaxy to break one. Only on a natural stronghold.', cap: 4500, alloy: 240, days: 60 },
];
export const FORT_MAX = FORT.length - 1;
/** How far walls go on ordinary ground. */
export const FORT_PLAIN = 4;
export const WORKS_MAX = 4;
export const BUILD: Record<Build, { name: string; max: number; text: string }> = {
  fort: { name: 'Fortress', max: FORT_MAX, text: 'Garrison, guns and a closed lane.' },
  works: { name: 'Works', max: WORKS_MAX, text: 'Each one adds 40% to what the world yields.' },
  city: { name: 'City', max: 3, text: 'Opens one more building slot on the ground, pays a little tax, and brings in people.' },
  hull: { name: 'Segment', max: 2, text: 'The station in orbit grows by one more slot.' },
  base: { name: 'Naval base', max: 1, text: 'Stores supply for fleets here and up to two jumps out. Fleets rest and refit here, and new wings can muster here.' },
  foundry: { name: 'Foundry', max: 3, text: 'Turns ore from your stores into alloy. Wastes less on an ore world, half as fast under a governor.' },
  farm: { name: 'Dome farms', max: 3, text: 'Grows food on the spot, so it needs no haulers. Best on a farm world, half as good under a governor.' },
  exchange: { name: 'Exchange', max: 3, text: 'Traders settle and pay for it. Best on a trade world, half as good under a governor.' },
  store: { name: 'Storehouse', max: 1, text: 'Your stores hold more of everything.' },
  yard: { name: 'Shipyard', max: 1, text: 'Builds your wings. Every further shipyard makes all of them 25% faster, up to five.' },
  barracks: { name: 'Barracks', max: 1, text: 'Garrison 30% larger, and it recovers twice as fast.' },
  academy: { name: 'Academy', max: 1, text: 'Everyone in training under you learns half as fast again.' },
  port: { name: 'Port', max: 1, text: 'Haulers fly twice as fast within two jumps, 3 more berths, and credits for every lane that meets here.' },
  court: { name: 'Magistrate', max: 1, text: 'Takes work off you: you can rule one more world yourself, and keep an eye on one more governor. Three magistrates at most.' },
  commons: { name: 'Commons', max: 1, text: 'Food, drink and company for 24 of your people. Happy people work harder. A new world settles down faster with one.' },
  clinic: { name: 'Clinic', max: 1, text: 'Your family lives longer, wherever they are.' },
  deep: { name: 'Shelters', max: 3, text: 'Bunkers, food and rifles under the ground. When the orbit is lost, this world does not fall: it has to be starved out for years, or taken field by field.' },
  watch: { name: 'Watch house', max: 1, text: 'Slows plots against you, stops brawls, and calms the world it stands on. Three of them count.' },
};
export const BUILDS = Object.keys(BUILD) as Build[];
/** Districts take no building slot: works and cities lie on open ground, segments are the station itself. */
export const DISTRICTS: Build[] = ['works', 'city', 'hull'];
export const isDistrict = (k: Build) => k === 'works' || k === 'city' || k === 'hull';
/** Where it stands: on the ground, or on the station in orbit. */
export type Zone = 'ground' | 'orbit';
export const ORBIT: Build[] = ['fort', 'base', 'port', 'yard'];
export const zoneFor = (k: Build): Zone => (ORBIT.includes(k) || k === 'hull' ? 'orbit' : 'ground');
/** The district that opens more slots there. */
export const opener = (z: Zone): 'city' | 'hull' => (z === 'orbit' ? 'hull' : 'city');
export const FARM = 0.5, EXCHANGE = 0.6, CITY_TAX = 0.15, STORE = 100;
export const has = (y: Sys, k: Build) => !!y.extra?.includes(k);
export const levelOf = (y: Sys, k: Build) => (k === 'fort' ? y.bastion : k === 'works' ? y.works : k === 'city' ? y.city ?? 0 : k === 'hull' ? y.hull ?? 0 : k === 'base' ? (y.depot >= 0 ? 1 : 0) : k === 'port' ? y.port : has(y, k) ? y.tier?.[k] ?? 1 : 0);
/** How high this building can go here: the two greatest walls need a natural stronghold. */
export const maxOf = (y: Sys, k: Build) => (k === 'fort' ? (y.hold ? FORT_MAX : Math.max(FORT_PLAIN, y.bastion)) : BUILD[k].max);
/** What the works are called where they stand. */
export const WORKS_NAME: Record<Sys['kind'], string> = { food: 'Fields', ore: 'Mines', fuel: 'Gas wells', trade: 'Markets' };
/** Its name on this world, at this stage: "Gate", not "Fortress". */
export const nameOf = (y: Sys, k: Build, lvl = levelOf(y, k)) => (k === 'works' ? WORKS_NAME[y.kind] : k === 'fort' && lvl ? FORT[Math.min(FORT_MAX, lvl)].name : BUILD[k].name);
/** Buildings of this kind a realm has working. */
export const count = (s: State, r: number, k: Build) => s.systems.reduce((n, y) => n + (y.owner === r && !y.occ && levelOf(y, k) > 0 ? 1 : 0), 0);
/** Building slots. One building takes one slot and is improved where it stands, so what you leave out matters. Cities and station segments open more. */
const ground = (s: State, y: Sys, z: Zone) => (z === 'orbit' ? 2 : s.realms[y.owner]?.seat === y.id ? 5 : 1 + Math.min(3, y.rich));
export const sites = (s: State, y: Sys, z: Zone = 'ground') => ground(s, y, z) + levelOf(y, opener(z));
export const sitesMax = (s: State, y: Sys, z: Zone = 'ground') => ground(s, y, z) + BUILD[opener(z)].max;
/** What takes a slot there. */
export const KINDS: Record<Zone, Build[]> = { ground: BUILDS.filter(k => !isDistrict(k) && zoneFor(k) === 'ground'), orbit: ORBIT };
export const used = (y: Sys, z: Zone = 'ground') => KINDS[z].reduce((n, k) => n + (levelOf(y, k) > 0 ? 1 : 0), 0);

const PRICE = { base: { alloy: 45, credits: 20, days: 20 }, port: { alloy: 50, credits: 40, days: 25 }, foundry: { alloy: 80, credits: 50, days: 30 }, yard: { alloy: 90, credits: 60, days: 35 }, barracks: { alloy: 70, credits: 40, days: 25 }, academy: { alloy: 60, credits: 80, days: 30 }, farm: { alloy: 50, credits: 30, days: 22 }, exchange: { alloy: 55, credits: 45, days: 25 }, store: { alloy: 40, credits: 20, days: 18 }, court: { alloy: 70, credits: 90, days: 35 }, commons: { alloy: 35, credits: 30, days: 18 }, clinic: { alloy: 35, credits: 40, days: 20 }, watch: { alloy: 25, credits: 25, days: 14 }, deep: { alloy: 45, credits: 30, days: 28 } };
/** Price of the next stage, or of the one after `lvl` stages. */
export function buildCost(y: Sys, k: Build, lvl = levelOf(y, k)): { alloy: number; credits: number; days: number } {
  if (k === 'fort') { const f = FORT[Math.min(FORT_MAX, lvl + 1)]; return { alloy: f.alloy, credits: Math.round(f.alloy * 0.4), days: f.days }; }
  if (k === 'works') return { alloy: Math.round(14 + 21 * (lvl + 1)), credits: Math.round(12 + 18 * (lvl + 1)), days: 15 + 5 * lvl };
  if (k === 'city') return { alloy: 40 + 25 * lvl, credits: 50 + 30 * lvl, days: 25 + 5 * lvl };
  if (k === 'hull') return { alloy: 45 + 25 * lvl, credits: 40 + 20 * lvl, days: 22 + 6 * lvl };
  const p = PRICE[k as keyof typeof PRICE], up = 1 + 0.35 * lvl;
  return lvl ? { alloy: Math.round(p.alloy * up), credits: Math.round(p.credits * up), days: Math.round(p.days * up) } : p;
}
/** Why this cannot be started here right now ('' if it can). */
export function buildBlock(s: State, r: Realm, y: Sys, k: Build, free = false): string {
  if (y.owner !== r.id && !serves(s, y.owner, r.id)) return 'Not yours';
  if (y.occ) return 'Occupied by the enemy';
  if (levelOf(y, k) >= maxOf(y, k)) return k === 'fort' && y.bastion < FORT_MAX ? 'Higher walls need a natural stronghold' : 'Fully built';
  if (y.job) return `Busy with the ${nameOf(y, y.job.kind, levelOf(y, y.job.kind) + 1).toLowerCase()}`;
  if (!isDistrict(k) && !levelOf(y, k) && used(y, zoneFor(k)) >= sites(s, y, zoneFor(k))) return 'Every slot is taken';
  if (free) return '';
  const c = buildCost(y, k);
  return r.alloy < c.alloy ? `Needs ${c.alloy} alloy` : r.credits < c.credits ? `Needs ${c.credits} credits` : '';
}
export function startBuild(s: State, r: Realm, y: Sys, k: Build): string {
  const no = buildBlock(s, r, y, k);
  if (no) return no;
  const c = buildCost(y, k);
  r.alloy -= c.alloy; r.credits -= c.credits;
  y.job = { kind: k, left: c.days, total: c.days };
  if (r.id === s.player) y.job.paid = { alloy: c.alloy, credits: c.credits };
  return '';
}

// ---- The player's queue ---------------------------------------------------------------------

export const QUEUE_MAX = 8;
/** Stages of a building once everything lined up here is done. */
export const planned = (y: Sys, k: Build) => levelOf(y, k) + (y.job?.kind === k ? 1 : 0) + (y.queue ?? []).reduce((n, q) => n + (q.kind === k ? 1 : 0), 0);
export const usedLater = (y: Sys, z: Zone = 'ground') => KINDS[z].reduce((n, k) => n + (planned(y, k) > 0 ? 1 : 0), 0);
export const sitesLater = (s: State, y: Sys, z: Zone = 'ground') => sites(s, y, z) + planned(y, opener(z)) - levelOf(y, opener(z));
/** Why this cannot be lined up here ('' if it can). Money is no reason: it waits for it. */
export function queueBlock(s: State, r: Realm, y: Sys, k: Build): string {
  if (y.owner !== r.id) return 'Not yours';
  if (y.occ) return 'Occupied by the enemy';
  if (planned(y, k) >= maxOf(y, k)) return k === 'fort' && planned(y, k) < FORT_MAX ? 'Higher walls need a natural stronghold' : planned(y, k) > levelOf(y, k) ? 'Already on order' : 'Fully built';
  if (!isDistrict(k) && !planned(y, k) && usedLater(y, zoneFor(k)) >= sitesLater(s, y, zoneFor(k))) return 'Every slot is taken';
  return (y.queue?.length ?? 0) >= QUEUE_MAX ? 'The queue is full' : '';
}
export function queueBuild(s: State, r: Realm, y: Sys, k: Build): string {
  const no = queueBlock(s, r, y, k);
  if (no) return no;
  y.queue = [...(y.queue ?? []), { kind: k, at: s.next++ }];
  nextInLine(s, r, y);
  return '';
}
/** Drops what makes no sense any more, for one because the city it waited for was called off. */
function tidyQueue(s: State, r: Realm, y: Sys): void {
  const old = y.queue ?? [];
  y.queue = [];
  for (const q of old) if (!queueBlock(s, r, y, q.kind)) y.queue.push(q);
  if (!y.queue.length) delete y.queue;
}
/** Starts the first thing in line if there is nothing going on and the money is there. False = still waiting for money. */
function nextInLine(s: State, r: Realm, y: Sys): boolean {
  if (y.job || y.occ || y.siege || !y.queue?.length) return true;
  tidyQueue(s, r, y);
  if (!y.queue) return true;
  if (startBuild(s, r, y, y.queue[0].kind)) return false;
  y.queue.shift();
  if (!y.queue.length) delete y.queue;
  return true;
}
/** Is something the player lined up waiting for money? Then nothing else gets to spend it. */
export const waiting = (s: State): boolean => s.systems.some(y => y.owner === s.player && !y.job && !y.occ && !y.siege && !!y.queue?.length);
/** Call off what is being built (-1) or something in line. What the player paid comes back in full. */
export function cancelBuild(s: State, r: Realm, y: Sys, i: number): void {
  if (y.owner !== r.id) return;
  if (i < 0) {
    if (!y.job?.paid) return;
    r.alloy += y.job.paid.alloy; r.credits += y.job.paid.credits; y.job = null;
  } else y.queue?.splice(i, 1);
  tidyQueue(s, r, y);
  nextInLine(s, r, y);
}
/** Move something in line one place forward. */
export function hasten(s: State, r: Realm, y: Sys, i: number): void {
  const q = y.queue;
  if (!q || i < 1 || i >= q.length || y.owner !== r.id) return;
  // Trade places but not turns, so other worlds are not overtaken.
  [q[i - 1], q[i]] = [{ kind: q[i].kind, at: q[i - 1].at }, { kind: q[i - 1].kind, at: q[i].at }];
  tidyQueue(s, r, y);
}
/** Pull one building down and start another in its place. */
export function swapBlock(s: State, r: Realm, y: Sys, k: Build): string {
  const z = zoneFor(k);
  if (y.owner !== r.id) return 'Not yours';
  if (y.occ || y.siege) return 'Not under siege';
  if (y.job) return 'Something is being built';
  if (isDistrict(k)) return 'Districts take no slot';
  if (planned(y, k)) return 'Already here';
  const c = buildCost(y, k);
  return r.alloy < c.alloy ? `Needs ${c.alloy} alloy` : r.credits < c.credits ? `Needs ${c.credits} credits` : used(y, z) - 1 >= sites(s, y, z) ? 'Every slot is taken' : '';
}
export function swapBuild(s: State, r: Realm, y: Sys, old: Build, k: Build): string {
  const z = zoneFor(k), no = !levelOf(y, old) || isDistrict(old) ? 'Nothing stands there' : zoneFor(old) !== z ? 'One is on the ground, the other in orbit' : swapBlock(s, r, y, k);
  if (no) return no;
  const g = slotGrid(s, y, z);
  raze(y, old);
  y[z === 'orbit' ? 'ring' : 'grid'] = g.map(x => (x === old ? k : x));
  return startBuild(s, r, y, k);
}
/** What is in each open slot, left to right. Buildings keep their place; new ones take the first free one. */
export function slotGrid(s: State, y: Sys, z: Zone = 'ground'): (Build | '')[] {
  const here = KINDS[z].filter(k => planned(y, k) > 0), n = Math.max(sitesLater(s, y, z), here.length), kept = z === 'orbit' ? y.ring : y.grid;
  const g: (Build | '')[] = Array.from({ length: n }, (_, i) => { const k = kept?.[i]; return k && here.includes(k) && kept!.indexOf(k) === i ? k : ''; });
  for (const k of here) if (!g.includes(k)) g[g.indexOf('')] = k;
  return g;
}
/** Line something up for this very slot. */
export function queueAt(s: State, r: Realm, y: Sys, k: Build, slot: number): string {
  const z = zoneFor(k), g = slotGrid(s, y, z), no = queueBuild(s, r, y, k);
  if (!no && !isDistrict(k) && g[slot] === '' && !g.includes(k)) { g[slot] = k; y[z === 'orbit' ? 'ring' : 'grid'] = g; }
  return no;
}

export function finishBuild(y: Sys, k: Build): void {
  if (k === 'fort') y.bastion = Math.min(maxOf(y, 'fort'), y.bastion + 1);
  else if (k === 'works') y.works = Math.min(WORKS_MAX, y.works + 1);
  else if (k === 'city' || k === 'hull') y[k] = Math.min(BUILD[k].max, (y[k] ?? 0) + 1);
  else if (k === 'base') y.depot = Math.max(0, y.depot);
  else if (k === 'port') y.port = 1;
  else if (!has(y, k)) y.extra = [...(y.extra ?? []), k];
  else if (BUILD[k].max > 1) y.tier = { ...y.tier, [k]: Math.min(BUILD[k].max, levelOf(y, k) + 1) };
}
/** Can this city or segment be cleared? Not while a building stands in the slot it opened. */
export const cityNeeded = (s: State, y: Sys, k: Build = 'city') => usedLater(y, zoneFor(k)) > sitesLater(s, y, zoneFor(k)) - 1;
/** Tear a building down to free its slot, or clear one district. Nothing comes back. */
export function raze(y: Sys, k: Build): void {
  if (y.queue) { y.queue = y.queue.filter(q => q.kind !== k); if (!y.queue.length) delete y.queue; }
  if (k === 'fort') { y.bastion = 0; y.garr = Math.min(y.garr, garrCap(y)); } else if (k === 'works') y.works = Math.max(0, y.works - 1);
  else if (k === 'city' || k === 'hull') y[k] = Math.max(0, (y[k] ?? 0) - 1);
  else if (k === 'base') y.depot = -1; else if (k === 'port') y.port = 0;
  else { y.extra = y.extra?.filter(x => x !== k); if (y.tier) delete y.tier[k]; y.garr = Math.min(y.garr, garrCap(y)); }
  if (y.job?.kind === k && !isDistrict(k)) y.job = null;
}

// ---- Plans: say what a world is for, and it gets built when there is alloy to spare ----------

export const PLAN: Record<Exclude<Plan, ''>, { name: string; text: string; steps: Build[] }> = {
  fortress: { name: 'Fortress world', text: 'A fortress station with a naval base, and barracks below, then walls as high as the ground allows.', steps: ['fort', 'fort', 'base', 'barracks', 'fort', 'deep', 'fort', 'deep', 'fort', 'fort'] },
  industry: { name: 'Industry world', text: 'Works, a foundry and a port, then a shipyard.', steps: ['works', 'works', 'foundry', 'works', 'port', 'works', 'yard', 'foundry', 'foundry'] },
  hub: { name: 'Hub world', text: 'A port and a naval base with a watch post over them, then an exchange and an academy.', steps: ['port', 'base', 'fort', 'works', 'works', 'exchange', 'academy', 'exchange', 'exchange'] },
  home: { name: 'Home world', text: 'Everything your people and your fleet need, close to you.', steps: ['foundry', 'farm', 'yard', 'commons', 'works', 'foundry', 'clinic', 'watch', 'works', 'court', 'farm', 'port', 'foundry', 'store', 'works', 'fort', 'farm', 'academy', 'works'] },
};
/** The ones to choose from: home looks after itself. */
export const PLANS = (Object.keys(PLAN) as Exclude<Plan, ''>[]).filter(k => k !== 'home');
/** The next thing a plan asks for ('' = done). */
export function nextStep(s: State, y: Sys, plan: Plan): Build | '' {
  if (!plan) return '';
  const want: Partial<Record<Build, number>> = {};
  for (const k of PLAN[plan].steps) {
    want[k] = (want[k] ?? 0) + 1;
    const n = levelOf(y, k), z = zoneFor(k), more = opener(z);
    if (n >= want[k]! || n >= maxOf(y, k)) continue;
    if (n || isDistrict(k) || used(y, z) < sites(s, y, z)) return k;
    if (levelOf(y, more) < BUILD[more].max) return more;
  }
  return '';
}
/** What a world is good for if nobody has said: walls where they shut land off, a port where lanes meet, else works. */
export function purpose(s: State, y: Sys): Exclude<Plan, ''> {
  if (y.plan) return y.plan;
  if (y.owner === s.player && s.realms[y.owner].seat === y.id) return 'home';
  return y.id !== s.realms[y.owner]?.seat && shields(s, y.owner, y.id).length > (y.hold ? 0 : 2) ? 'fortress' : near(s, y.id).length >= 4 ? 'hub' : 'industry';
}
/** Does this world of the player's build itself up? Its own switch wins over the one for the whole realm. */
export const selfBuilt = (s: State, y: Sys) => y.auto ?? (!!y.plan || !!s.realms[y.owner]?.autoBuild?.worlds);
/** What plans leave in the store. */
export const RESERVE = 40;

/** What a lord does with a world when left alone: soldiers build walls, stewards build works, talkers build ports. */
export function styleOf(c: Char): Exclude<Plan, ''> {
  const k = c.skills;
  return k.command >= k.steward && k.command >= Math.max(k.charm, k.guile) ? 'fortress' : k.steward >= Math.max(k.charm, k.guile) ? 'industry' : 'hub';
}
export const STYLE: Record<Exclude<Plan, ''>, string> = { fortress: 'Builds walls', industry: 'Builds works', hub: 'Builds ports and bases', home: 'Builds a home' };

export function worldTick(s: State): void {
  const day = Math.floor(s.day);
  for (const y of s.systems) {
    const r = s.realms[y.owner];
    if (!r || r.reaver || !r.alive) { y.job = null; continue; }
    if (y.occ) continue;
    const cap = garrCap(y);
    if (!y.siege && !y.land?.regs.some(u => u.side === 1) && y.garr < cap) y.garr = Math.min(cap, y.garr + cap * 0.006 * (y.bastion >= 5 ? 2 : 1) * (has(y, 'barracks') ? 2 : 1));
    if (y.garr > cap) y.garr = cap;
    if (y.siege) continue;
    if (y.job) {
      if (--y.job.left > 0) continue;
      const k = y.job.kind, paid = y.job.paid, gov = s.chars[y.lord];
      finishBuild(y, k); y.job = null;
      if (paid && alive(gov)) remember(s, gov, ruler(s, r), 10, `Paid for the ${nameOf(y, k).toLowerCase()} at ${y.name}`, 6);
      if (r.id === s.player) log(s, 'realm', `${y.name}: ${nameOf(y, k)} finished.`, true);
    }
    if (day % 10 !== y.id % 10) continue;
    const lord = s.chars[y.lord], l = r.lords[y.lord];
    if (l && alive(lord) && !y.queue) {
      // Lords build out of their own purse, following your plan if you gave one.
      const k = nextStep(s, y, y.plan || styleOf(lord));
      if (k && (l.purse ?? 0) >= buildCost(y, k).alloy && !buildBlock(s, r, y, k, true)) {
        const c = buildCost(y, k);
        l.purse! -= c.alloy; y.job = { kind: k, left: c.days, total: c.days };
      }
    }
  }
  const me = s.realms[s.player];
  // What you lined up, in the order you did it, whichever world it is on.
  if (me && !s.autopilot) for (const y of s.systems.filter(q => q.owner === me.id && q.queue && !q.job).sort((a, b) => a.queue![0].at - b.queue![0].at)) if (!nextInLine(s, me, y)) return;
  // Your own planned worlds, walls before anything else.
  // Ships on order come before walls.
  if (day % 5 || s.autopilot || !me || me.orders.length || me.autoBuild?.worlds) return;
  const list = s.systems.filter(y => y.owner === me.id && !y.lord && selfBuilt(s, y) && !y.job && !y.occ).sort((a, b) => (a.plan === 'fortress' ? 0 : 1) - (b.plan === 'fortress' ? 0 : 1) || used(a) - used(b));
  for (const y of list) {
    const k = nextStep(s, y, purpose(s, y));
    if (!k) continue;
    if (me.alloy < buildCost(y, k).alloy + RESERVE) return;
    startBuild(s, me, y, k);
  }
}

// ---- Garrisons and closed lanes ------------------------------------------------------------------

export const garrCap = (y: Sys) => (y.owner > 0 ? Math.round((FORT[y.bastion]?.cap ?? 0) * (has(y, 'barracks') ? 1.3 : 1) * (y.hold && y.bastion > 1 ? 1.2 : 1)) : 0);
/**
 * A gate holds its lanes until it is taken, however few of the garrison are left. If the world below holds out
 * after the station is lost, the lanes are open for as long as somebody keeps the blockade.
 */
export const gate = (y: Sys) => y.bastion >= 2 && !y.occ && y.owner > 0 && !(y.land && !y.land.idle);
/** Can this realm's fleets not fly through here? */
export const shut = (s: State, y: Sys, realm: number) => gate(y) && y.owner !== realm && hostile(s, y.owner, realm);

/** How far the guns of a fortress reach, in jumps. */
export const zoneOf = (y: Sys) => (y.bastion >= 5 ? 2 : 1);
/**
 * Every system where this realm's fleets are held up, and the fortresses that do it: the fortress
 * itself, and the worlds of its own side (or nobody's) around it.
 */
export function zones(s: State, realm: number): Map<number, number[]> {
  const out = new Map<number, number[]>(), add = (id: number, g: number) => { const l = out.get(id); if (l) { if (!l.includes(g)) l.push(g); } else out.set(id, [g]); };
  for (const g of s.systems) {
    if (!shut(s, g, realm)) continue;
    add(g.id, g.id);
    let ring = [g.id];
    for (let i = 0; i < zoneOf(g); i++) {
      ring = ring.flatMap(a => near(s, a));
      for (const id of ring) { const y = s.systems[id]; if (id !== g.id && (y.owner <= 0 || crown(s, y.owner) === crown(s, g.owner))) add(id, g.id); }
    }
  }
  return out;
}
/** Under the guns of a standing fortress next door: cannot be taken before that one is. A fortress stands for itself. */
export const covered = (s: State, y: Sys, realm: number) => y.owner > 0 && y.bastion < 2 && s.systems.some(g => g !== y && g.bastion >= 2 && jumps(s, g.id, y.id) <= zoneOf(g) && crown(s, g.owner) === crown(s, y.owner) && shut(s, g, realm));
/** The nearest way out for a fleet that a war, or a new fortress, found inside: the one closest to its home. */
function exit(s: State, realm: number, from: number, z: Map<number, number[]>): number {
  const seen = new Set([from]), home = s.realms[realm]?.seat ?? from;
  let open = [from], best = -1, bd = Infinity;
  while (open.length) {
    const next: number[] = [];
    for (const a of open) for (const b of near(s, a)) {
      if (seen.has(b)) continue;
      seen.add(b);
      if (z.has(b)) next.push(b); else { const d = jumps(s, from, b) + jumps(s, b, home); if (d < bd) { bd = d; best = b; } }
    }
    open = next;
  }
  return best;
}
/** Nobody else would keep the blockade: once this fleet leaves, the fortress shuts behind it. */
const keeper = (s: State, f: Pick<Fleet, 'id' | 'realm'>, from: number) => { const y = s.systems[from]; return !!y.land && y.bastion >= 2 && !y.occ && hostile(s, y.owner, f.realm) && !s.fleets.some(o => o.id !== f.id && o.sys === from && !o.path.length && !o.rout && !s.realms[o.realm].reaver && hostile(s, o.realm, y.owner)); };
/** Which way a fleet may move, lane by lane: under a fortress only towards it, or back out the way it came. */
export function steps(s: State, f: Pick<Fleet, 'id' | 'realm' | 'came'>, from: number, z = zones(s, f.realm)): (a: number, b: number) => boolean {
  const alone = keeper(s, f, from), caught = z.has(from) || alone;
  const out = !caught ? -1 : f.came >= 0 && f.came !== from && (!z.has(f.came) || alone || z.get(from)!.includes(from)) ? f.came : exit(s, f.realm, from, z);
  return (a, b) => {
    if (alone && a === from) return out < 0 || jumps(s, b, out) < jumps(s, a, out);
    const g = z.get(a);
    if (!g || (a === from && caught && out < 0)) return true;
    if (!g.includes(a) && g.some(k => jumps(s, k, b) < jumps(s, k, a))) return true;
    return out >= 0 && jumps(s, b, out) < jumps(s, a, out);
  };
}
/** Route for a fleet: closed lanes can be entered, never passed. */
export function fleetRoute(s: State, f: Fleet, from: number, to: number, cost: (id: number) => number): number[] | null {
  const z = zones(s, f.realm);
  if (!z.size && !s.systems[from].land) return route(s, from, to, cost);
  const may = steps(s, f, from, z);
  return route(s, from, to, (id, a) => (may(a, id) ? cost(id) : Infinity));
}
/** The fortress that keeps this fleet from getting there (undefined = none does). */
export function barredBy(s: State, f: Fleet, to: number): Sys | undefined {
  const mid = f.path.length > 0 && f.t > 0, from = mid ? f.path[0] : f.sys, z = zones(s, f.realm), may = steps(s, mid ? { ...f, came: entry(f, z) } : f, from, z);
  let a = from;
  for (const b of route(s, from, to) ?? []) {
    if (!may(a, b)) { const g = z.get(a); return s.systems[g ? (g.includes(a) ? a : g[0]) : a]; }
    a = b;
  }
  return undefined;
}
/** Where a fleet that leaves its system now came in from: that does not change while it is under the guns. */
export const entry = (f: Fleet, z: Map<number, number[]>) => (!z.has(f.sys) || f.came < 0 || z.has(f.came) ? f.sys : f.came);
/** Everywhere this fleet could get to without taking a wall first. */
export function reach(s: State, f: Fleet): Set<number> {
  const seen = new Set([f.sys]), open = [f.sys], may = steps(s, f, f.sys);
  while (open.length) { const a = open.pop()!; for (const b of near(s, a)) if (!seen.has(b) && may(a, b)) { seen.add(b); open.push(b); } }
  return seen;
}

/** Going round has to cost this many jumps before a wall counts as being in the way. */
const DETOUR = 3;
/** Jumps from a neighbour's worlds to every system, if our gates (and maybe one more) stay shut. */
function approach(s: State, realm: number, foe: number, gates: boolean, also = -1): number[] {
  const d = new Array<number>(s.systems.length).fill(99), open: number[] = [], top = crown(s, realm);
  // A gate stops them, and so do the worlds of ours around it.
  const stop = new Set<number>();
  for (const y of s.systems) if ((y.id === also && y.owner === realm) || (gates && gate(y) && crown(s, y.owner) === top)) {
    stop.add(y.id);
    for (const b of near(s, y.id)) { const o = s.systems[b].owner; if (o <= 0 || crown(s, o) === top) stop.add(b); }
  }
  for (const y of s.systems) if (y.owner === foe) { d[y.id] = 0; open.push(y.id); }
  for (let i = 0; i < open.length; i++) {
    const y = s.systems[open[i]];
    if (stop.has(y.id)) continue;
    for (const b of near(s, y.id)) if (d[b] === 99) { d[b] = d[y.id] + 1; open.push(b); }
  }
  return d;
}
const rivals = (s: State, realm: number) => neighbours(s, realm).filter(n => !allied(s, realm, n));
const behind = (s: State, realm: number, a: number[], b: number[]) => s.systems.filter(y => y.owner === realm && a[y.id] < 99 && b[y.id] >= a[y.id] + DETOUR).map(y => y.id);
export interface Shield { foe: number; list: number[] }
interface Memo { s: State | null; key: string; now: Map<number, number[]>; map: Map<number, Shield>; walled: number[] | null }
let memo: Memo = { s: null, key: '', now: new Map(), map: new Map(), walled: null };
function remembered(s: State, realm: number): Memo {
  const key = `${realm}|${Math.floor(s.day / 5)}|${s.systems.filter(y => y.owner === realm).map(y => y.id + (gate(y) ? 'g' : '')).join()}|${s.pacts.length}|${Object.values(s.realms).reduce((n, r) => n + (r.alive ? r.liege : 0), 0)}`;
  if (memo.s !== s || memo.key !== key) memo = { s, key, now: new Map(rivals(s, realm).map(n => [n, approach(s, realm, n, true)])), map: new Map(), walled: null };
  return memo;
}
/** The neighbour a gate in this system would hold off best, and our worlds that would then lie behind it. */
export function shield(s: State, realm: number, id: number): Shield {
  const m = remembered(s, realm);
  let v = m.map.get(id);
  if (!v) {
    v = { foe: 0, list: [] };
    for (const [n, now] of m.now) { const l = behind(s, realm, now, approach(s, realm, n, true, id)).filter(x => x !== id); if (l.length > v.list.length) v = { foe: n, list: l }; }
    m.map.set(id, v);
  }
  return v;
}
export const shields = (s: State, realm: number, id: number): number[] => shield(s, realm, id).list;
/** Our worlds that lie behind one of our gates, seen from at least one neighbour. */
export function sealed(s: State, realm: number): number[] {
  const m = remembered(s, realm);
  return m.walled ??= [...new Set([...m.now].flatMap(([n, now]) => behind(s, realm, approach(s, realm, n, false), now)))];
}
/** Garrison an attacker on this border has to reckon with. One wall on one road counts in full, one of four a quarter. */
export const wall = (s: State, sys: number[]): number => (sys.length ? sys.reduce((n, id) => n + (s.systems[id].occ ? 0 : s.systems[id].garr), 0) / sys.length : 0);

// ---- Sieges ------------------------------------------------------------------------------------------

/** Share of the besiegers' strength the garrison loses each day, and the other way round. */
const GRIND = 0.012, FIRE = 0.036;
const fire = (y: Sys) => FIRE * (y.bastion >= FORT_MAX ? 1.5 : 1);
export interface Siege { wins: boolean; days: number; loss: number }
/** How a siege would go: does it succeed, how long the garrison lasts, and what share of the fleet it costs. */
export function siegeForecast(y: Sys, power: number): Siege {
  const g = y.occ ? 0 : y.garr, k = fire(y) / GRIND;
  if (g < 1) return { wins: true, days: 0, loss: 0 };
  const q = (k * g * g) / Math.max(1, power * power);
  if (q >= 0.995) return { wins: false, days: 0, loss: 1 };
  const mines = y.bastion >= 4 ? 0.08 : 0;
  return { wins: true, days: Math.ceil(Math.atanh(Math.sqrt(q)) / Math.sqrt(GRIND * fire(y))), loss: 1 - (1 - mines) * Math.sqrt(1 - q) };
}
/** Strength needed to take a garrison and still have a fleet afterwards, with supplies running down all the while. */
export const siegeNeed = (y: Sys) => (y.occ ? 0 : y.garr * Math.sqrt(fire(y) / GRIND) * 1.25);

/** One day of guns against walls. Returns the share of their ships the besiegers lost. */
export function bombard(s: State, y: Sys, foes: Fleet[]): number {
  const p = foes.reduce((n, f) => n + fleetPower(s, f), 0);
  const loss = clamp((y.garr * fire(y)) / Math.max(1, p), 0, 0.2);
  y.garr -= p * GRIND;
  if (y.garr < 5) y.garr = 0;
  for (const f of foes) f.ships = f.ships.map(v => v * (1 - loss));
  return loss;
}
/** The garrison as a fleet, for a battle fought under its guns. It folds back afterwards. */
export function callGarrison(s: State, y: Sys): Fleet | null {
  if (y.garr < 110 || y.occ) return null;
  const f = makeFleet(s, y.owner, y.id, buildWings('battleline', y.garr), { name: `${y.name} Garrison`, fort: true });
  const k = y.garr / Math.max(1, points(f.ships));
  f.ships = f.ships.map(v => v * k);
  return f;
}
export function foldGarrisons(s: State): void {
  for (const f of s.fleets) if (f.fort) { const y = s.systems[f.sys]; y.garr = Math.min(garrCap(y), shipCount(f) < 1 ? 0 : points(f.ships)); }
  s.fleets = s.fleets.filter(f => !f.fort);
}
/** A gun line close enough to cover a beaten fleet. */
export const coverFort = (s: State, realm: number, sys: number, mates: (r: number) => boolean) =>
  s.systems.find(y => y.id !== sys && y.bastion >= 3 && !y.occ && y.garr > 250 && (y.owner === realm || mates(y.owner)) && jumps(s, y.id, sys) <= 2);
