// Building up a world: works, a fortress, a naval base, a port. And what a fortress does:
// it closes the lanes through its system, and it makes whoever wants in pay for it.

import {
  alive, allied, clamp, crown, serves, fleetPower, hostile, jumps, log, near, neighbours, points, route, shipCount,
  type Build, type Char, type Fleet, type Plan, type Realm, type State, type Sys,
} from './core.ts';
import { buildWings, makeFleet } from './gen.ts';

export interface FortLevel { name: string; text: string; cap: number; alloy: number; days: number }
/** Index = level. Each stage does something the one before did not. */
export const FORT: FortLevel[] = [
  { name: 'Open', text: 'Only the local militia. It stops fleets weaker than itself and shoots them to pieces, no more.', cap: 100, alloy: 0, days: 0 },
  { name: 'Watch post', text: 'A small garrison that has to be fought down before the world can fall.', cap: 200, alloy: 40, days: 15 },
  { name: 'Gate', text: 'Closes the lanes. Your worlds one jump around it are under its guns: enemies there can only go on to the fortress or back, and cannot take those worlds until it is broken.', cap: 600, alloy: 60, days: 20 },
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
  works: { name: 'Works', max: WORKS_MAX, text: '+40% yield each.' },
  base: { name: 'Naval base', max: 1, text: 'Stores supply for fleets here and up to two jumps out. Fleets rest and refit here, and new wings can muster here.' },
  foundry: { name: 'Foundry', max: 1, text: 'Smelts on the spot: 0.3 alloy a day, 0.5 on an ore world, half of that under a governor. No haulers.' },
  yard: { name: 'Shipyard', max: 1, text: 'All your wings build 25% faster, for up to four shipyards.' },
  barracks: { name: 'Barracks', max: 1, text: 'Garrison 30% larger, and it recovers twice as fast.' },
  academy: { name: 'Academy', max: 1, text: 'Everyone in training under you learns half as fast again.' },
  port: { name: 'Port', max: 1, text: 'Haulers fly twice as fast within two jumps, 3 more berths, and credits for every lane that meets here.' },
};
export const BUILDS = Object.keys(BUILD) as Build[];
export const has = (y: Sys, k: Build) => !!y.extra?.includes(k);
export const levelOf = (y: Sys, k: Build) => (k === 'fort' ? y.bastion : k === 'works' ? y.works : k === 'base' ? (y.depot >= 0 ? 1 : 0) : k === 'port' ? y.port : has(y, k) ? 1 : 0);
/** How high this building can go here: the two greatest walls need a natural stronghold. */
export const maxOf = (y: Sys, k: Build) => (k === 'fort' ? (y.hold ? FORT_MAX : Math.max(FORT_PLAIN, y.bastion)) : BUILD[k].max);
/** Buildings of this kind a realm has working. */
export const count = (s: State, r: number, k: Build) => s.systems.reduce((n, y) => n + (y.owner === r && !y.occ && levelOf(y, k) > 0 ? 1 : 0), 0);
/** Building slots. One building takes one slot and is improved where it stands, so what you leave out matters. */
export const sites = (s: State, y: Sys) => (s.realms[y.owner]?.seat === y.id ? 6 : 2 + Math.min(3, y.rich));
export const used = (y: Sys) => BUILDS.reduce((n, k) => n + (levelOf(y, k) > 0 ? 1 : 0), 0);

const PRICE = { base: { alloy: 45, credits: 20, days: 20 }, port: { alloy: 50, credits: 40, days: 25 }, foundry: { alloy: 80, credits: 50, days: 30 }, yard: { alloy: 90, credits: 60, days: 35 }, barracks: { alloy: 70, credits: 40, days: 25 }, academy: { alloy: 60, credits: 80, days: 30 } };
export function buildCost(y: Sys, k: Build): { alloy: number; credits: number; days: number } {
  if (k === 'fort') { const f = FORT[Math.min(FORT_MAX, y.bastion + 1)]; return { alloy: f.alloy, credits: Math.round(f.alloy * 0.4), days: f.days }; }
  if (k === 'works') return { alloy: Math.round(14 + 21 * (y.works + 1)), credits: Math.round(12 + 18 * (y.works + 1)), days: 15 + 5 * y.works };
  return PRICE[k as keyof typeof PRICE];
}
/** Why this cannot be started here right now ('' if it can). */
export function buildBlock(s: State, r: Realm, y: Sys, k: Build, free = false): string {
  if (y.owner !== r.id && !serves(s, y.owner, r.id)) return 'Not yours';
  if (y.occ) return 'Occupied by the enemy';
  if (levelOf(y, k) >= maxOf(y, k)) return k === 'fort' && y.bastion < FORT_MAX ? 'Higher walls need a natural stronghold' : 'Fully built';
  if (y.job) return `Busy with the ${BUILD[y.job.kind].name.toLowerCase()}`;
  if (!levelOf(y, k) && used(y) >= sites(s, y)) return 'Every slot is taken';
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
  return '';
}
export function finishBuild(y: Sys, k: Build): void {
  if (k === 'fort') y.bastion = Math.min(maxOf(y, 'fort'), y.bastion + 1);
  else if (k === 'works') y.works = Math.min(WORKS_MAX, y.works + 1);
  else if (k === 'base') y.depot = Math.max(0, y.depot);
  else if (k === 'port') y.port = 1;
  else if (!has(y, k)) y.extra = [...(y.extra ?? []), k];
}
/** Tear a building down to free its slot. Nothing comes back. */
export function raze(y: Sys, k: Build): void {
  if (k === 'fort') { y.bastion = 0; y.garr = Math.min(y.garr, garrCap(y)); } else if (k === 'works') y.works = 0;
  else if (k === 'base') y.depot = -1; else if (k === 'port') y.port = 0;
  else { y.extra = y.extra?.filter(x => x !== k); y.garr = Math.min(y.garr, garrCap(y)); }
  if (y.job?.kind === k) y.job = null;
}

// ---- Plans: say what a world is for, and it gets built when there is alloy to spare ----------

export const PLAN: Record<Exclude<Plan, ''>, { name: string; text: string; steps: Build[] }> = {
  fortress: { name: 'Fortress world', text: 'Gate, naval base and barracks, then walls as high as the ground allows.', steps: ['fort', 'fort', 'base', 'barracks', 'fort', 'fort', 'fort', 'fort'] },
  industry: { name: 'Industry world', text: 'Works, a foundry and a port, then a shipyard.', steps: ['works', 'works', 'foundry', 'works', 'port', 'works', 'yard'] },
  hub: { name: 'Hub world', text: 'A port and a naval base with a gate to protect them, then an academy.', steps: ['port', 'base', 'fort', 'fort', 'works', 'works', 'academy'] },
};
export const PLANS = Object.keys(PLAN) as Exclude<Plan, ''>[];
/** The next thing a plan asks for ('' = done). */
export function nextStep(s: State, y: Sys, plan: Plan): Build | '' {
  if (!plan) return '';
  const want: Partial<Record<Build, number>> = {}, full = used(y) >= sites(s, y);
  for (const k of PLAN[plan].steps) { want[k] = (want[k] ?? 0) + 1; const n = levelOf(y, k); if (n < want[k]! && n < maxOf(y, k) && (n || !full)) return k; }
  return '';
}
/** What a world is good for if nobody has said: walls where they shut land off, a port where lanes meet, else works. */
export function purpose(s: State, y: Sys): Exclude<Plan, ''> {
  if (y.plan) return y.plan;
  return y.id !== s.realms[y.owner]?.seat && shields(s, y.owner, y.id).length > (y.hold ? 0 : 1) ? 'fortress' : near(s, y.id).length >= 4 ? 'hub' : 'industry';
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
export const STYLE: Record<Exclude<Plan, ''>, string> = { fortress: 'Builds walls', industry: 'Builds works', hub: 'Builds ports and bases' };

export function worldTick(s: State): void {
  const day = Math.floor(s.day);
  for (const y of s.systems) {
    const r = s.realms[y.owner];
    if (!r || r.reaver || !r.alive) { y.job = null; continue; }
    if (y.occ) continue;
    const cap = garrCap(y);
    if (!y.siege && y.garr < cap) y.garr = Math.min(cap, y.garr + cap * 0.006 * (y.bastion >= 5 ? 2 : 1) * (has(y, 'barracks') ? 2 : 1));
    if (y.garr > cap) y.garr = cap;
    if (y.siege) continue;
    if (y.job) {
      if (--y.job.left > 0) continue;
      const k = y.job.kind;
      finishBuild(y, k); y.job = null;
      if (r.id === s.player) log(s, 'realm', `${y.name}: ${k === 'fort' ? `${FORT[y.bastion].name} finished` : `${BUILD[k].name} finished`}.`, true);
    }
    if (day % 10 !== y.id % 10) continue;
    const lord = s.chars[y.lord], l = r.lords[y.lord];
    if (l && alive(lord)) {
      // Lords build out of their own purse, following your plan if you gave one.
      const k = nextStep(s, y, y.plan || styleOf(lord));
      if (k && (l.purse ?? 0) >= buildCost(y, k).alloy && !buildBlock(s, r, y, k, true)) {
        const c = buildCost(y, k);
        l.purse! -= c.alloy; y.job = { kind: k, left: c.days, total: c.days };
      }
    }
  }
  // Your own planned worlds, walls before anything else.
  const me = s.realms[s.player];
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
/** A gate only holds the lane while enough of its garrison stands. */
export const gate = (y: Sys) => y.bastion >= 2 && !y.occ && y.owner > 0 && y.garr >= garrCap(y) * 0.2;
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
/** Under the guns of a standing fortress next door: cannot be taken before that is broken. */
export const covered = (s: State, y: Sys, realm: number) => y.owner > 0 && !shut(s, y, realm) && s.systems.some(g => g !== y && g.bastion >= 2 && jumps(s, g.id, y.id) <= zoneOf(g) && crown(s, g.owner) === crown(s, y.owner) && shut(s, g, realm));
/** Which way a fleet may move, lane by lane: under a fortress only towards it, or back out the way it came. */
export function steps(s: State, f: Pick<Fleet, 'realm' | 'came'>, from: number, z = zones(s, f.realm)): (a: number, b: number) => boolean {
  // A war may find a fleet already inside. In front of the wall itself it still has to turn round first.
  const caught = z.has(from), out = caught && f.came >= 0 && f.came !== from && (!z.has(f.came) || z.get(from)!.includes(from)) ? f.came : -1;
  return (a, b) => {
    const g = z.get(a);
    if (!g || (a === from && caught && out < 0)) return true;
    if (!g.includes(a) && g.some(k => jumps(s, k, b) < jumps(s, k, a))) return true;
    return out >= 0 && jumps(s, b, out) < jumps(s, a, out);
  };
}
/** Route for a fleet: closed lanes can be entered, never passed. */
export function fleetRoute(s: State, f: Fleet, from: number, to: number, cost: (id: number) => number): number[] | null {
  const z = zones(s, f.realm);
  if (!z.size) return route(s, from, to, cost);
  const may = steps(s, f, from, z);
  return route(s, from, to, (id, a) => (may(a, id) ? cost(id) : Infinity));
}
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
