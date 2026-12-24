// Worlds that hold out. Most worlds fall when the guns in orbit are silent. A capital, or a world with
// shelters or regiments, does not: it can be starved out, which takes years, or taken on the ground.
// The ground is nineteen fields around the seat of government, and both sides move regiments on it.

import {
  JUMP, YEAR, allied, clamp, crown, has, held, hostile, jumps, log, realmList, ruler, warBetween,
  type Fleet, type Land, type Realm, type Reg, type State, type Sys,
} from './core.ts';
import { PEOPLES, closeness, cultOf, realmCult } from './culture.ts';
import { fallWorld, sideOf } from './war.ts';
import { levelOf } from './worlds.ts';

// ---- Regiments ----------------------------------------------------------------------------

export interface Arm { name: string; text: string; alloy: number; credits: number; days: number }
export const ARMS: Arm[] = [
  { name: 'Infantry', text: 'Holds anything, and digs in better than anybody. The only ones worth sending into a city.', alloy: 12, credits: 18, days: 12 },
  { name: 'Armour', text: 'Twice the punch on open ground, and the fastest. Wasted in cities and mountains.', alloy: 34, credits: 28, days: 24 },
  { name: 'Guns', text: 'Fire into the field next door without losses, and break up dug in troops. Helpless when somebody reaches them.', alloy: 28, credits: 24, days: 20 },
  { name: 'Militia', text: 'People of this world. They cost nothing and never leave it.', alloy: 0, credits: 0, days: 0 },
];
export const MILITIA = 3;
/** Regiments one field has room for, on each side. */
export const STACK = 3;
/** The most one side brings to a world. */
export const GROUND_MAX = 14;
/** Credits a regiment costs a day. */
export const SOLDIER = 0.04;
/** Full regiments this realm has standing by, in training, and stationed on worlds. */
export const reserve = (r: Realm) => (r.army ?? []).reduce((a, b) => a + b, 0);
export const stationed = (s: State, r: number) => s.systems.reduce((n, y) => n + (y.troops?.r === r ? y.troops.n.reduce((a, b) => a + b, 0) : 0), 0);
export const abroad = (s: State, r: number) => s.systems.reduce((n, y) => n + (y.land ? regsOf(s, y, r).length + y.land.coming.filter(c => sideRealm(y, c.side) === r).length : 0), 0);
const regsOf = (s: State, y: Sys, r: number): Reg[] => y.land!.regs.filter(q => q.k !== MILITIA && sideRealm(y, q.side) === r);
export const sideRealm = (y: Sys, side: 0 | 1) => (side ? y.land!.by : y.owner);
export const armyMax = (s: State, r: Realm) => 4 + Math.floor(held(s, r.id).length * 0.5) + 2 * s.systems.filter(y => y.owner === r.id && !y.occ && y.extra?.includes('barracks')).length;
export const armySize = (s: State, r: Realm) => reserve(r) + stationed(s, r.id) + abroad(s, r.id) + (r.drill?.length ?? 0);
export function trainBlock(s: State, r: Realm, k: number): string {
  const a = ARMS[k];
  return !a || k === MILITIA ? 'Cannot be trained' : armySize(s, r) + 0.5 > armyMax(s, r) ? `You can keep ${armyMax(s, r)} regiments. Barracks and more worlds raise that` : r.alloy < a.alloy ? `Needs ${a.alloy} alloy` : r.credits < a.credits ? `Needs ${a.credits} credits` : '';
}
export function train(s: State, r: Realm, k: number): string {
  const no = trainBlock(s, r, k);
  if (no) return no;
  r.alloy -= ARMS[k].alloy; r.credits -= ARMS[k].credits;
  (r.drill ??= []).push({ k, left: ARMS[k].days });
  return '';
}
const pool = (r: Realm) => (r.army ??= [0, 0, 0]);
/** Leave regiments on a world for good, or fetch them back. They keep the peace, and dig in when the enemy comes. */
export function stationBlock(s: State, r: Realm, y: Sys, k: number, n: number): string {
  if (y.owner !== r.id || y.occ) return 'Not yours';
  if (y.land || y.siege) return 'Nobody gets through a siege this way';
  if (n > 0) return pool(r)[k] < 0.95 ? `No ${ARMS[k].name.toLowerCase()} standing by` : (y.troops?.n.reduce((a, b) => a + b, 0) ?? 0) >= 6 ? 'Six regiments are the most a world has room for' : '';
  return (y.troops?.n[k] ?? 0) < 1 ? 'None here' : '';
}
export function station(s: State, r: Realm, y: Sys, k: number, n: 1 | -1): string {
  const no = stationBlock(s, r, y, k, n);
  if (no) return no;
  y.troops ??= { r: r.id, n: [0, 0, 0] };
  y.troops.n[k] += n; pool(r)[k] = Math.max(0, pool(r)[k] - n);
  if (!y.troops.n.some(v => v > 0)) delete y.troops;
  return '';
}

// ---- Who holds out, and for how long ---------------------------------------------------------------

/** Do its people fight for the one who rules them? 1 = as anybody would. */
export function will(s: State, y: Sys, against = 0): { v: number; text: string }[] {
  const p = PEOPLES[cultOf(y)], own = closeness(cultOf(y), realmCult(s, s.realms[y.owner])), out: { v: number; text: string }[] = [];
  if (p.grit !== 1) out.push({ v: p.grit, text: p.grit > 1 ? `${p.name}: they know how to dig in` : `${p.name}: no soldiers by nature` });
  if (own === 0) out.push({ v: 0.55, text: 'They do not die for a foreign house' });
  if (against && own < 2 && closeness(cultOf(y), realmCult(s, s.realms[against])) === 2) out.push({ v: 0.6, text: 'The attackers are their own people' });
  return out;
}
const willing = (s: State, y: Sys, against = 0) => will(s, y, against).reduce((n, x) => n * x.v, 1);
/** What stands ready below once the orbit is lost (null = the world falls like any other). */
export function holdout(s: State, y: Sys): { militia: number; days: number } | null {
  const seat = s.realms[y.owner]?.seat === y.id, deep = levelOf(y, 'deep'), troops = y.troops?.n.reduce((a, b) => a + b, 0) ?? 0;
  if (y.owner <= 0 || s.realms[y.owner].reaver || (!seat && !deep && y.bastion < 5 && !troops)) return null;
  const heart = clamp(willing(s, y), 0.55, 1.15);
  return {
    militia: Math.max(1, Math.round(((seat ? 6 : 1) + 2 * deep + (y.bastion >= 5 ? 2 : 0) + Math.min(2, y.city ?? 0)) * heart)),
    days: Math.round(((seat ? 280 : 70) + 130 * deep + (levelOf(y, 'store') ? 60 : 0) + 30 * levelOf(y, 'farm')) * heart),
  };
}

// ---- The fields ----------------------------------------------------------------------------------

/** Nineteen fields: the seat in the middle, six around it, twelve on the outside where landings happen. */
export const HEX: { q: number; r: number; ring: number }[] = [];
for (let r = -2; r <= 2; r++) for (let q = -2; q <= 2; q++) { const ring = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)); if (ring <= 2) HEX.push({ q, r, ring }); }
export const SEAT = HEX.findIndex(h => !h.ring);
export const NEXT: number[][] = HEX.map(a => HEX.flatMap((b, i) => (a !== b && Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r)) === 1 ? [i] : [])));
export const RIM = HEX.flatMap((h, i) => (h.ring === 2 ? [i] : []));
export type Ground = 'seat' | 'city' | 'works' | 'port' | 'ridge' | 'plain';
export const GROUND: Record<Ground, { name: string; def: number; text: string }> = {
  seat: { name: 'Seat of government', def: 1.9, text: 'Take it and the world is yours.' },
  city: { name: 'City', def: 1.4, text: 'Street by street. Armour is wasted here. Without it the defenders run out of food sooner.' },
  works: { name: 'Works', def: 1.15, text: 'Without it the defenders run out of everything sooner.' },
  port: { name: 'Landing field', def: 1.1, text: 'Attackers who hold it recover twice as fast.' },
  ridge: { name: 'Mountains', def: 1.5, text: 'Easy to hold, hard to take. Armour is wasted here.' },
  plain: { name: 'Open country', def: 1, text: 'Armour country.' },
};
/** The same world always looks the same, and shows what was built on it. */
export function fields(y: Sys): Ground[] {
  let h = (y.id * 2654435761) >>> 0;
  const dice = () => { h = (Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return h / 4294967296; };
  const map: Ground[] = HEX.map(() => 'plain'), shuffle = (l: number[]) => l.map(i => ({ i, v: dice() })).sort((a, b) => a.v - b.v).map(x => x.i);
  const inner = shuffle(NEXT[SEAT].slice()), outer = shuffle(RIM.slice());
  map[SEAT] = 'seat'; map[inner[0]] = 'port';
  for (let i = 0; i < Math.min(3, y.city ?? 0); i++) map[inner[1 + i]] = 'city';
  for (let i = 0; i < Math.min(4, y.works); i++) map[i % 2 ? inner[5 - (i >> 1)] === undefined || map[inner[5 - (i >> 1)]] !== 'plain' ? outer[i] : inner[5 - (i >> 1)] : outer[i]] = 'works';
  for (const i of outer.slice(5, 8)) map[i] = 'ridge';
  const rest = inner.find(i => map[i] === 'plain');
  if (rest !== undefined) map[rest] = 'ridge';
  return map;
}

// ---- Strength ------------------------------------------------------------------------------------

const ATTACK = [1, 1.8, 0.5, 0.55], DEFEND = [1.3, 1.05, 0.4, 1.1];
const rough = (g: Ground) => g === 'city' || g === 'seat' || g === 'ridge';
export const attackOf = (u: Reg, g: Ground) => (u.n / 100) * (u.k === 1 && rough(g) ? 0.7 : ATTACK[u.k]);
export const defenceOf = (u: Reg, g: Ground) => (u.n / 100) * DEFEND[u.k] * GROUND[g].def * (1 + (u.k === 0 ? 0.5 : 0.35) * u.dig);
export const at = (L: Land, i: number, side: 0 | 1) => L.regs.filter(u => u.at === i && u.side === side);
/** Regiments of a side that have been told to go into this field. */
const going = (L: Land, i: number, side: 0 | 1) => L.regs.filter(u => u.to === i && u.side === side);
/** Everything that bears on a field when `side` attacks it: from more than one direction it counts for more. */
function push(us: Reg[], g: Ground): number {
  const from = new Set(us.map(u => u.at)).size;
  // Guns do not go in, they fire from where they stand. Straight from orbit is the hard way.
  return us.reduce((n, u) => n + (u.k === 2 && u.at >= 0 ? (u.n / 100) * 1.4 : attackOf(u, g) * (u.at < 0 ? 0.6 : 1)), 0) * (1 + 0.12 * Math.max(0, from - 1));
}
/** How each side fights today, food, orbit and heart counted in. */
export function morale(s: State, y: Sys, side: 0 | 1, orbit = orbitOf(s, y)): number {
  const L = y.land!;
  return side ? (orbit === 1 ? 1 : 0.7) : L.stock > 0 ? (L.stock < 40 ? 0.8 : 1) : 0.5;
}
const heart = (s: State, y: Sys, u: Reg) => (u.k === MILITIA ? clamp(willing(s, y, y.land!.by), 0.4, 1.4) : 1);
/** Attack and defence at a field if `list` went in. */
export function odds(s: State, y: Sys, i: number, side: 0 | 1, list = going(y.land!, i, side)): [number, number] {
  const L = y.land!, g = L.map[i] as Ground, foe = (1 - side) as 0 | 1, orbit = orbitOf(s, y);
  const guns = NEXT[i].reduce((n, j) => n + at(L, j, foe).reduce((m, u) => m + (u.k === 2 ? u.n / 160 : 0), 0), 0);
  return [push(list, g) * morale(s, y, side, orbit) * (side ? 1 : 0.95), (at(L, i, foe).reduce((n, u) => n + defenceOf(u, g) * heart(s, y, u), 0) + (at(L, i, foe).length ? guns : 0)) * morale(s, y, foe, orbit)];
}
export const landPower = (s: State, y: Sys, side: 0 | 1) => y.land!.regs.filter(u => u.side === side).reduce((n, u) => n + (side ? attackOf(u, 'plain') : defenceOf(u, 'plain') * 1.2 * heart(s, y, u)), 0);
/** Who holds the orbit: 1 the attackers, 0 the defenders or nobody, -1 both are there. */
export function orbitOf(s: State, y: Sys): -1 | 0 | 1 {
  let a = false, d = false;
  for (const f of s.fleets) {
    if (f.sys !== y.id || f.path.length || f.rout || s.realms[f.realm]?.reaver) continue;
    if (hostile(s, f.realm, y.owner)) a = true; else if (f.realm === y.owner || allied(s, f.realm, y.owner)) d = true;
  }
  return a ? (d ? -1 : 1) : 0;
}

// ---- Beginning and end ------------------------------------------------------------------------------

/** The orbit is lost, and the world below shuts its doors. */
export function digIn(s: State, y: Sys, foes: Fleet[]): Land | null {
  if (y.land) return y.land;
  const h = holdout(s, y), lead = foes.find(f => f.realm === s.player) ?? foes[0];
  if (!h || !lead) return null;
  const L: Land = { by: lead.realm, since: s.day, stock: h.days, full: h.days, map: fields(y), own: HEX.map(() => 0), regs: [], coming: [], idle: 0, lost: [0, 0] };
  y.land = L;
  // The heart first, then the ring around it, cities and heights before open country.
  const spots = [SEAT, SEAT, ...NEXT[SEAT].slice().sort((a, b) => GROUND[L.map[b] as Ground].def - GROUND[L.map[a] as Ground].def), SEAT, ...RIM.filter(i => L.map[i] !== 'plain'), ...NEXT[SEAT], ...RIM];
  let k = 0;
  const post = (kind: number, n: number) => { while (k < spots.length && at(L, spots[k], 0).length >= STACK) k++; L.regs.push({ id: s.next++, k: kind, n, side: 0, at: spots[Math.min(k++, spots.length - 1)], to: -1, dig: 1, t: 0 }); };
  y.troops?.n.forEach((n, c) => { for (let i = 0; i < Math.round(n); i++) post(c, 100); });
  delete y.troops;
  for (let i = 0; i < h.militia; i++) post(MILITIA, 80);
  if (y.owner === s.player || lead.realm === s.player) log(s, 'war', `${y.name} has lost its orbit, but the world below holds out: ${L.regs.length} regiments, and food for ${yearsText(h.days)}. ${lead.realm === s.player ? 'Keep a fleet here until they starve, or land troops.' : 'Break the blockade, or outlast it.'}`, true);
  return L;
}
export const yearsText = (d: number) => (d < 100 ? `${Math.max(0, Math.round(d))} days` : `${(d / YEAR).toFixed(1)} years`);

/** The fight below is over. Regiments of the side that still has somewhere to go, go home. */
export function endLand(s: State, y: Sys, taken = false): void {
  const L = y.land;
  if (!L) return;
  delete y.land;
  const back = (r: Realm | undefined, side: 0 | 1) => {
    if (!r?.alive) return;
    const p = pool(r);
    for (const u of L.regs) if (u.side === side && u.k !== MILITIA) p[u.k] += u.n / 100;
    for (const c of L.coming) if (c.side === side) p[c.k] += c.n / 100;
  };
  back(s.realms[L.by], 1);
  if (!taken) back(s.realms[y.owner], 0);
}

/** Send regiments from the reserve. They fly in behind the fleet that holds the orbit. */
export function sendBlock(s: State, r: Realm, y: Sys): string {
  const L = y.land;
  if (!L) return 'Nobody is dug in there';
  const side = r.id === L.by ? 1 : r.id === y.owner ? 0 : -1, orbit = orbitOf(s, y);
  if (side < 0) return 'This is not your siege';
  if (side ? orbit !== 1 : orbit === 1) return side ? 'Your fleet has to hold the orbit first' : 'Their fleet holds the orbit. Break the blockade first';
  if (L.regs.filter(u => u.side === side && u.k !== MILITIA).length + L.coming.filter(c => c.side === side).length >= GROUND_MAX) return `${GROUND_MAX} regiments are the most one side can bring`;
  return pool(r).some(n => n >= 0.25) ? '' : 'You have no regiments standing by';
}
export const travel = (s: State, r: Realm, y: Sys) => Math.max(3, jumps(s, r.seat, y.id) * JUMP);
export function sendTroops(s: State, r: Realm, y: Sys, want: number[]): number {
  if (sendBlock(s, r, y)) return 0;
  const L = y.land!, side = (r.id === L.by ? 1 : 0) as 0 | 1, p = pool(r), day = s.day + travel(s, r, y);
  let room = GROUND_MAX - L.regs.filter(u => u.side === side && u.k !== MILITIA).length - L.coming.filter(c => c.side === side).length, sent = 0;
  for (let k = 0; k < 3; k++) for (let i = 0; i < want[k] && p[k] >= 0.25 && room > 0; i++) {
    const n = Math.min(1, p[k]);
    p[k] -= n; room--; sent++;
    L.coming.push({ k, n: n * 100, side, day });
  }
  return sent;
}
/** Everybody back to the ships. It takes a fleet to fetch them. */
export function pullBlock(s: State, r: Realm, y: Sys): string { return !y.land || r.id !== y.land.by || !y.land.regs.some(u => u.side === 1) ? 'You have nobody down there' : orbitOf(s, y) !== 1 ? 'Your fleet has to hold the orbit to fetch them' : ''; }
export function pullOut(s: State, r: Realm, y: Sys): string {
  const no = pullBlock(s, r, y), L = y.land!;
  if (no) return no;
  for (const u of L.regs) if (u.side === 1) pool(r)[u.k] += (u.n / 100) * (u.at < 0 ? 1 : 0.85);
  L.regs = L.regs.filter(u => u.side === 0); L.own = L.own.map(() => 0);
  return '';
}

// ---- Orders ----------------------------------------------------------------------------------------

/** Where a regiment can be sent from where it is. From orbit, anywhere on the outside. */
export const reachable = (L: Land, u: Reg): number[] => (u.at < 0 ? RIM : NEXT[u.at]);
const roomIn = (L: Land, i: number, side: 0 | 1, not?: Reg) => L.regs.filter(u => u !== not && u.side === side && ((u.at === i && u.to < 0) || (u.to === i && !(u.k === 2 && at(L, i, (1 - side) as 0 | 1).length)))).length < STACK;
/** Is there room to stand there right now? Whoever is about to leave still takes up space. */
const space = (L: Land, i: number, side: 0 | 1) => at(L, i, side).length < STACK;
export function orderReg(L: Land, u: Reg, to: number): string {
  if (to === u.at || to < 0) { u.to = -1; u.t = 0; return ''; }
  if (!reachable(L, u).includes(to)) return 'Too far for one march';
  if (!at(L, to, (1 - u.side) as 0 | 1).length && !roomIn(L, to, u.side, u)) return `Only ${STACK} regiments have room there`;
  if (u.to !== to) { u.to = to; u.t = 0; }
  return '';
}

/** A general for either side. Picks the weakest door to the seat and puts everybody behind it. */
export function general(s: State, y: Sys, side: 0 | 1): void {
  const L = y.land!, foe = (1 - side) as 0 | 1, mine = L.regs.filter(u => u.side === side);
  for (const u of mine) if (u.to >= 0 && at(L, u.to, foe).length && (u.n < 38 || odds(s, y, u.to, side)[0] < odds(s, y, u.to, side)[1] * 0.55)) { u.to = -1; u.t = 0; }
  const fit = mine.filter(u => u.n >= 45 || (u.k === MILITIA && u.n >= 40)), guard = side ? null : at(L, SEAT, 0).sort((a, b) => a.k - b.k || b.n - a.n)[0];
  if (side) {
    const boats = mine.filter(u => u.at < 0 && u.to < 0), beach = RIM.filter(i => L.own[i] === 1);
    if (boats.length) {
      const cost = (i: number) => at(L, i, 0).reduce((n, u) => n + defenceOf(u, L.map[i] as Ground), 0) * 4 + (beach.length ? Math.min(...beach.map(b => (b === i ? 0 : NEXT[b].includes(i) ? 0.4 : 3))) : 0) + (NEXT[i].reduce((n, j) => n + at(L, j, 0).length, 0)) * 0.3 + (L.map[i] === 'works' ? -0.2 : 0);
      const spots = RIM.slice().sort((a, b) => cost(a) - cost(b));
      // Land together: the second and third wave go where the first one went.
      for (const u of boats) { const first = RIM.find(i => going(L, i, 1).length && roomIn(L, i, 1)); const to = first !== undefined && !beach.length ? first : spots.find(i => roomIn(L, i, 1)); if (to !== undefined) orderReg(L, u, to); }
    }
  }
  const free = fit.filter(u => u.at >= 0 && u.to < 0 && u !== guard);
  const doors = HEX.map((_, i) => i).filter(i => (at(L, i, foe).length || L.own[i] === foe) && NEXT[i].some(j => at(L, j, side).length));
  let best = -1, bv = side ? 0.95 : 1.6;
  for (const i of doors) {
    const near = fit.filter(u => u.at >= 0 && u !== guard && NEXT[i].includes(u.at) && (u.to < 0 || u.to === i));
    if (!near.length) continue;
    const [a, d] = odds(s, y, i, side, near), v = d < 0.05 ? (side || L.own[i] ? 3 - (side ? HEX[i].ring * 0.5 : 0) : 0) : (a / d) * (side ? 1.25 - HEX[i].ring * 0.12 : 1) * (i === SEAT ? 1.3 : 1) * (L.map[i] === 'plain' ? 1 : 1.05);
    if ((d < 0.05 || a > d * (side ? 1.05 : 1.5)) && v > bv) { bv = v; best = i; }
  }
  if (best >= 0) {
    const empty = !at(L, best, foe).length;
    let n = going(L, best, side).length;
    for (const u of free.filter(q => NEXT[best].includes(q.at)).sort((a, b) => (empty ? a.k - b.k : 0))) { if (empty && (u.k === 2 || n >= (side ? 2 : 1))) continue; if (!orderReg(L, u, best)) n++; }
  }
  // Everybody else closes up: attackers towards the door, defenders to where the enemy stands.
  const goals = best >= 0 && side ? NEXT[best].filter(i => L.own[i] === side) : HEX.map((_, i) => i).filter(i => L.own[i] === side && !at(L, i, foe).length && NEXT[i].some(j => at(L, j, foe).length || (side === 1 && L.own[j] === 0)));
  if (!goals.length) return;
  for (const u of free) {
    if (u.to >= 0 || goals.includes(u.at)) continue;
    const step = towards(L, u, goals.filter(i => roomIn(L, i, side, u) && (side || HEX[i].ring < 2 || GROUND[L.map[i] as Ground].def > 1.2)), side);
    if (step >= 0) orderReg(L, u, step);
  }
}
/** First step of the shortest way through our own fields. */
function towards(L: Land, u: Reg, goals: number[], side: 0 | 1): number {
  if (!goals.length) return -1;
  const from = new Map<number, number>([[u.at, -1]]), open = [u.at], foe = (1 - side) as 0 | 1;
  while (open.length) {
    const i = open.shift()!;
    if (goals.includes(i)) { let c = i; while (from.get(c) !== u.at && from.get(c)! >= 0) c = from.get(c)!; return c === u.at || !roomIn(L, c, side, u) ? -1 : c; }
    for (const j of NEXT[i]) if (!from.has(j) && L.own[j] === side && !at(L, j, foe).length) { from.set(j, i); open.push(j); }
  }
  return -1;
}
/** Does the player give the orders on this side? */
export const inHand = (s: State, y: Sys, side: 0 | 1) => !s.autopilot && !!y.land?.hand && sideRealm(y, side) === s.player;

// ---- One day below ----------------------------------------------------------------------------------

const HURT = 1.9;
function wound(list: Reg[], v: number): number {
  let gone = 0;
  for (const u of list) { const d = Math.min(u.n, v / Math.max(1, list.length)); u.n -= d; gone += d; }
  return gone / 100;
}
function landDay(s: State, y: Sys): void {
  const L = y.land!, own = s.realms[y.owner], by = s.realms[L.by];
  if (!own?.alive || y.occ || !by?.alive || !hostile(s, L.by, y.owner)) { endLand(s, y); return; }
  const orbit = orbitOf(s, y), here = s.fleets.filter(f => f.sys === y.id && !f.path.length && !f.rout && hostile(s, f.realm, y.owner) && !s.realms[f.realm].reaver);
  // Whoever began it has gone home, and somebody else keeps the watch.
  if (here.length && !here.some(f => f.realm === L.by) && !L.regs.some(u => u.side === 1) && !L.coming.some(c => c.side === 1)) L.by = here[0].realm;
  const taken = L.own.reduce((n, o, i) => n + (o && ['city', 'works', 'port'].includes(L.map[i]) ? 1 : 0), 0), w = warBetween(s, L.by, y.owner);
  if (orbit === 1) {
    L.idle = 0; L.stock -= (L.bomb ? 1.6 : 1) * (1 + 0.15 * taken);
    if (w) w.score = clamp(w.score + (own.seat === y.id ? 0.055 : 0.025) * sideOf(w, L.by), -100, 100);
    if (L.bomb) { y.unrest = Math.min(100, (y.unrest ?? 0) + 0.12); for (const u of L.regs) if (!u.side) u.dig = Math.max(0, u.dig - 0.03); }
  } else if (++L.idle > 10) L.stock = Math.min(L.full, L.stock + 2);
  for (const c of L.coming.filter(x => x.day <= s.day && (x.side ? orbit === 1 : orbit !== 1))) {
    L.coming.splice(L.coming.indexOf(c), 1);
    const home = [SEAT, ...NEXT[SEAT], ...RIM].find(i => L.own[i] === 0 && space(L, i, 0) && !at(L, i, 1).length);
    if (c.side === 0 && home === undefined) { pool(own)[c.k] += c.n / 100; continue; }
    L.regs.push({ id: s.next++, k: c.k, n: c.n, side: c.side, at: c.side ? -1 : home!, to: -1, dig: 0, t: 0 });
  }
  if (Math.floor(s.day) % 2 === 0) for (const side of [0, 1] as const) if (!inHand(s, y, side) && L.regs.some(u => u.side === 1)) general(s, y, side);

  const busy = new Set<Reg>();
  for (let i = 0; i < HEX.length; i++) for (const side of [1, 0] as const) {
    const foe = (1 - side) as 0 | 1, us = going(L, i, side), them = at(L, i, foe);
    if (!us.length || !them.length) continue;
    const [a, d] = odds(s, y, i, side, us), close = us.filter(u => u.k !== 2 || u.at < 0), luck = 0.85 + ((s.day * 7 + i * 13 + y.id) % 11) / 33;
    for (const u of [...us, ...them]) busy.add(u);
    // Soldiers behind walls die slower, and guns blow the walls down.
    const tough = them.reduce((n, u) => n + defenceOf(u, L.map[i] as Ground) / Math.max(0.01, (u.n / 100) * DEFEND[u.k]), 0) / them.length;
    L.lost[foe] += wound(them, (a * HURT * luck * 1.1) / Math.sqrt(tough));
    if (close.length) L.lost[side] += wound(close, d * HURT * (1.15 - luck / 8) * 0.9);
    for (const u of them) u.dig = Math.max(0, u.dig - 0.02 * us.filter(q => q.k === 2).length);
    // Nobody left to go in: the guns cannot take ground alone, but they go on firing.
    for (const u of them) if (u.n < 30) {
      const out = NEXT[i].find(j => L.own[j] === foe && !at(L, j, side).length && space(L, j, foe));
      if (out !== undefined) { u.at = out; u.to = -1; u.t = 0; u.dig = 0; }
    }
    for (const u of us) if (u.n < 25) { u.to = -1; u.t = 0; }
  }
  L.regs = L.regs.filter(u => u.n > 9);
  for (const u of L.regs) {
    if (u.to >= 0 && !at(L, u.to, (1 - u.side) as 0 | 1).length) {
      // Empty country still has to be searched, cleared and held.
      if (++u.t < (u.k === 1 ? 3 : 4) * (L.own[u.to] === u.side ? 1 : 2)) continue;
      if (L.regs.filter(q => q !== u && q.side === u.side && q.at === u.to).length >= STACK) { u.to = -1; u.t = 0; continue; }
      u.at = u.to; u.to = -1; u.t = 0; u.dig = 0; L.own[u.at] = u.side;
      continue;
    }
    if (busy.has(u)) continue;
    if (u.to < 0 && u.at >= 0) u.dig = Math.min(1, u.dig + 0.05);
    const top = u.k === MILITIA ? 80 : 100;
    if (u.side) u.n = orbit === 1 ? Math.min(top, u.n + (L.map.some((g, i) => g === 'port' && L.own[i] === 1) ? 1.3 : 0.65)) : u.at < 0 ? u.n : u.n - 0.6;
    else u.n = Math.min(top, u.n + 0.45);
  }
  const mine = L.by === s.player || y.owner === s.player, holds = L.regs.some(u => u.side === 0), down = L.regs.some(u => u.side === 1 && u.at >= 0);
  if (L.own[SEAT] === 1 || (!holds && down) || (orbit === 1 && (L.stock <= 0 || !holds))) {
    const why = L.own[SEAT] === 1 || !holds ? 'stormed' : 'starved', hurt = L.bomb, winner = L.by;
    endLand(s, y, true);
    fallWorld(s, y, winner, why === 'stormed' ? 'is taken field by field' : 'opens its gates. There was nothing left to eat');
    if (hurt) y.unrest = Math.min(100, (y.unrest ?? 0) + 20);
    return;
  }
  if (orbit !== 1 && L.idle > 25 && !down && !L.coming.length) { if (mine) log(s, 'war', `The siege of ${y.name} is lifted. The world held out.`, true); const r = own; endLand(s, y); if (r.id !== s.player || s.autopilot) settleBack(s, r, y); }
  else if (!down && L.regs.every(u => u.side === 0)) { L.own = L.own.map(() => 0); for (const u of L.regs) if (u.at < 0) u.at = SEAT; }
}
/** After a siege the regiments that held a world stay there. */
function settleBack(s: State, r: Realm, y: Sys): void { for (let k = 0; k < 3; k++) if (pool(r)[k] >= 1 && y.id === r.seat) station(s, r, y, k, 1); }

// ---- Everybody else's armies ------------------------------------------------------------------------------

/** How ready a ruler is to sit behind walls and wait. */
export const digger = (s: State, r: Realm) => { const c = ruler(s, r); return (c.motive === 'safety' ? 2 : 0) + (has(c, 'patient') ? 1 : 0) + (has(c, 'craven') ? 1 : 0) + (has(c, 'proud') ? 1 : 0) - (has(c, 'bold') ? 1 : 0); };
function armyMind(s: State, r: Realm): void {
  const sieges = s.systems.filter(y => y.land?.by === r.id && crown(s, y.owner) !== r.id), mine = s.systems.filter(y => y.owner === r.id && y.land), fear = digger(s, r);
  const want = Math.min(armyMax(s, r), (held(s, r.id).length > 3 ? 2 : 0) + Math.max(0, fear) + (sieges.length ? 7 : 0) + (mine.length ? 3 : 0) + (s.wars.some(w => sideOf(w, r.id)) ? 2 : 0));
  if (armySize(s, r) < want && (r.drill?.length ?? 0) < (sieges.length ? 3 : 1) && r.alloy > (sieges.length ? 40 : 95) && r.credits > 45) {
    const all = pool(r), k = sieges.length && all[2] < all[0] * 0.5 ? 2 : all[1] < all[0] * 0.5 ? 1 : 0;
    train(s, r, r.alloy > ARMS[k].alloy + 20 ? k : 0);
  }
  for (const y of sieges) {
    if (sendBlock(s, r, y)) continue;
    const L = y.land!, p = pool(r), ready = p[0] + p[1] * 1.5 + p[2] * 1.2, down = landPower(s, y, 1) + L.coming.filter(c => c.side).length;
    // They come in strength or not at all. Whoever is nearly starved is left to it.
    if (L.stock > 45 && (ready + down > landPower(s, y, 0) * 1.35 || (down > 0 && ready >= 1))) sendTroops(s, r, y, p.map(n => Math.ceil(n - 0.25)));
  }
  for (const y of mine) if (!sendBlock(s, r, y)) sendTroops(s, r, y, pool(r).map(n => Math.floor(n)));
  const home = s.systems[r.seat];
  if (fear > 0 && home?.owner === r.id && (home.troops?.n[0] ?? 0) < Math.min(3, fear) && pool(r)[0] >= 1) station(s, r, home, 0, 1);
}

export function groundTick(s: State): void {
  for (const y of s.systems) {
    if (y.land) landDay(s, y);
    // Troops do not change sides with the land they stood on.
    if (y.troops && (y.troops.r !== y.owner || y.occ)) { const r = s.realms[y.troops.r]; if (r?.alive && !y.occ) y.troops.n.forEach((n, k) => { pool(r)[k] += n; }); delete y.troops; }
  }
  const day = Math.floor(s.day);
  for (const r of realmList(s)) {
    if (r.drill?.length && !s.systems[r.seat].occ) {
      const speed = 1 + 0.5 * Math.min(4, s.systems.filter(y => y.owner === r.id && !y.occ && y.extra?.includes('barracks')).length);
      r.drill[0].left -= speed;
      if (r.drill[0].left <= 0) { pool(r)[r.drill[0].k]++; const k = r.drill.shift()!.k; if (r.id === s.player && !r.drill.length) log(s, 'realm', `A regiment of ${ARMS[k].name.toLowerCase()} is ready.`, true); }
    }
    if (day % 10 === r.id % 10 && (r.id !== s.player || s.autopilot)) armyMind(s, r);
  }
}
/** What the regiments cost this realm a day. */
export const armyPay = (s: State, r: Realm) => (r.army || r.drill ? SOLDIER * (reserve(r) + stationed(s, r.id) + abroad(s, r.id)) : 0);
