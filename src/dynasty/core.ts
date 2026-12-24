// State shape, constants and small helpers. The whole game state is plain JSON:
// no classes, no functions, no DOM, so it saves, loads and runs headless.

export const YEAR = 120;
/** Days a fleet or hauler needs for one lane. */
export const JUMP = 6;

export type Good = 'food' | 'ore' | 'fuel' | 'trade';
export type Motive = 'vengeance' | 'wealth' | 'glory' | 'safety' | 'legacy' | 'crown';
export type Skill = 'command' | 'steward' | 'charm' | 'guile';
export type Trait =
  | 'bold' | 'craven' | 'honest' | 'sly' | 'kind' | 'cruel' | 'proud' | 'humble'
  | 'greedy' | 'generous' | 'ambitious' | 'content' | 'wrathful' | 'patient';

export const TRAIT_PAIRS: [Trait, Trait][] = [
  ['bold', 'craven'], ['honest', 'sly'], ['kind', 'cruel'], ['proud', 'humble'],
  ['greedy', 'generous'], ['ambitious', 'content'], ['wrathful', 'patient'],
];
export const OPPOSITE: Record<string, Trait> = {};
for (const [a, b] of TRAIT_PAIRS) { OPPOSITE[a] = b; OPPOSITE[b] = a; }

export interface Memory {
  /** Character this is about. */
  who: number;
  /** Dynasty it also colours (0 = just the person). */
  dyn: number;
  v: number;
  text: string;
  day: number;
  /** Years until it is forgotten. */
  years: number;
}

export interface Char {
  id: number;
  name: string;
  dyn: number;
  realm: number;
  fem: boolean;
  born: number;
  died: number;
  cause: string;
  father: number;
  mother: number;
  spouse: number;
  skills: Record<Skill, number>;
  traits: Trait[];
  motive: Motive;
  genes: number[];
  scar: boolean;
  mem: Memory[];
  /** Realm holding this person prisoner or as a ward (0 = free). */
  heldBy: number;
  ward: boolean;
  /** Childhood focus chosen by the family. */
  focus: Skill | '';
  /** Battles won in command. */
  wins: number;
  /** Who teaches them (0 or missing = nobody). */
  mentor?: number;
  /** Chairs they were born to, or thrown out of. */
  claims?: { realm: number; why: string; day: number; strong: boolean }[];
}

/** Council seats. Each does one real job, scaled by one skill. */
export type Post = 'marshal' | 'steward' | 'envoy' | 'spy';
export const POSTS: Record<Post, { name: string; skill: Skill; text: string }> = {
  marshal: { name: 'Marshal', skill: 'command', text: 'Every fleet fights 1% better per point of Command, and tired crews recover faster.' },
  steward: { name: 'Steward', skill: 'steward', text: 'You can rule one more system yourself, two if their Stewardship is 8 or more.' },
  envoy: { name: 'Envoy', skill: 'charm', text: 'Other rulers think better of you: twice their Charm above 4.' },
  spy: { name: 'Spymaster', skill: 'guile', text: 'Plots against you grow 5% slower per point of Guile.' },
};

/** What can be built on a world, and what a world can be for. */
export type Build = 'works' | 'city' | 'hull' | 'fort' | 'base' | 'port' | 'foundry' | 'farm' | 'exchange' | 'store' | 'yard' | 'barracks' | 'academy' | 'court' | 'commons' | 'clinic' | 'watch' | 'deep';
export type Plan = '' | 'fortress' | 'industry' | 'hub' | 'home';
export type Ware = 'food' | 'ore' | 'fuel' | 'alloy';

export interface Lord {
  /** What they have put aside to build with. */
  purse?: number;
  /** Combat strength of their household guard, in fleet points. */
  guard: number;
  /** 0 light, 1 fair, 2 heavy. */
  tax: number;
  /** 0-100, how far they are along with breaking away. */
  plot: number;
  /** Day of the last formal demand. */
  asked: number;
}

export interface Sys {
  id: number;
  name: string;
  x: number;
  y: number;
  kind: Good;
  rich: number;
  /** Part of the galaxy it lies in; few lanes lead from one to the next. Missing in old saves. */
  region?: number;
  works: number;
  /** Fortress level 0-6, see FORT in worlds.ts. */
  bastion: number;
  /** Garrison strength standing here now. */
  garr: number;
  port: number;
  /** `paid` is what the player put in, and gets back by calling it off. */
  job: { kind: Build; left: number; total: number; paid?: { alloy: number; credits: number } } | null;
  /** What the player lined up after that. Each is paid for when it starts; `at` keeps the order across worlds. */
  queue?: { kind: Build; at: number }[];
  /** Which building stands in which slot, so they stay where they were put: on the ground, and on the station in orbit. */
  grid?: (Build | '')[];
  ring?: (Build | '')[];
  /** Station segments. Each opens one more slot in orbit. */
  hull?: number;
  /** Stages of the buildings that can be improved (missing = 1). */
  tier?: Partial<Record<Build, number>>;
  /** 0-100. People who were taken by force do not work much, and may take up arms. */
  unrest?: number;
  /** Who they belonged to before. */
  was?: number;
  /** The people who live here (see culture.ts), percent on the way to becoming the owner's, and how they are treated. */
  cult?: string;
  conv?: number;
  ways?: 0 | 1 | 2;
  /** Regiments stationed here: infantry, armour, guns. */
  troops?: { r: number; n: number[] };
  /** The orbit is lost and the world below holds out (see ground.ts). */
  land?: Land;
  /** City districts. Each opens one more building slot. */
  city?: number;
  /** What the owner wants this world to become; it builds itself up when there is alloy. */
  plan: Plan;
  /** Does this world build itself up? Missing = as the realm does. */
  auto?: boolean;
  /** Supply stored here; -1 means there is no depot. */
  depot: number;
  owner: number;
  /** Lord character holding it (0 = ruled directly). */
  lord: number;
  occ: number;
  /** Days an enemy has sat here unopposed. */
  siege: number;
  pile: number;
  sector: number;
  /** Buildings without levels that stand here (foundry, yard, barracks and so on). */
  extra?: Build[];
  /** What makes this place a natural stronghold, where the greatest walls can stand. */
  hold?: string;
}

/** A regiment on the ground. `at` -1 = still in orbit, `to` -1 = no orders, `dig` 0-1 = how well it is dug in. */
export interface Reg { id: number; k: number; n: number; side: 0 | 1; at: number; to: number; dig: number; t: number }
/** A world under blockade: side 0 holds it, side 1 wants it. */
export interface Land {
  by: number; since: number;
  /** Days of food left, and at the start. */
  stock: number; full: number;
  map: string[]; own: number[]; regs: Reg[];
  coming: { k: number; n: number; side: 0 | 1; day: number }[];
  /** Days since the last enemy fleet left. */
  idle: number;
  /** Regiments lost by each side. */
  lost: [number, number];
  /** The fleet fires at the ground, and the player gives the orders. */
  bomb?: boolean; hand?: boolean;
}

export interface Oath {
  /** 0 light, 1 fair, 2 heavy. */
  tax: number;
  /** 0 none, 1 when the crown is attacked, 2 every war. */
  duty: number;
  /** May they start wars of their own? */
  wars: boolean;
  /** 0-100, how far along they are with leaving. */
  plot: number;
  asked: number;
  /** Day the oath was sworn. */
  since: number;
  /** Percent on the way to becoming part of the crown's own realm (-1 = not started). */
  merge: number;
  /** Share of what they make that reaches the crown, worked out monthly. */
  dues: number;
}

/** Vassals of one crown who have found each other. */
export interface Bloc { leader: number; members: number[]; heat: number; since: number; asked: number }
/** A road between two markets. `cut` is the world where it is blocked (-1 = open), `tolls` the realms that take a share. */
export interface Route { a: number; b: number; path: number[]; pay: number; cut: number; tolls: number[] }
export interface Trade {
  day: number;
  routes: Route[];
  /** Credits a day per realm, from its own trade and from tolls. */
  pay: Record<string, number>;
  toll: Record<string, number>;
  /** "who:about" to how much their gates annoy (or please) them. */
  grudge: Record<string, number>;
  /** Home market: extra yield for land that is one joined-up realm. */
  market: Record<string, number>;
}

export interface Realm {
  id: number;
  dyn: number;
  name: string;
  color: string;
  ruler: number;
  /** Named heir (0 = eldest child). */
  heir: number;
  seat: number;
  food: number;
  ore: number;
  fuel: number;
  alloy: number;
  credits: number;
  haulers: number;
  renown: number;
  /** War tiredness 0-100. */
  weary: number;
  lords: Record<number, Lord>;
  queue: { cls: number; work: number }[];
  doctrine: string;
  alive: boolean;
  /** Pirates: no politics, no economy. */
  reaver: boolean;
  /** Realm we pay tribute to and until which day. */
  tributeTo: number;
  tributeUntil: number;
  /** Realm whose vassal this is (0 = its own master). A vassal may hold a few vassals of its own, and those none. */
  liege: number;
  /** What a vassal owes its liege (null for a free realm). */
  oath: Oath | null;
  /** Its vassals, banded together (null = they are not). */
  bloc: Bloc | null;
  /** What strangers meet at our gates and ports: 0 open, 1 a toll, 2 shut. */
  toll: number;
  /** Wings ordered but not paid for yet, first in line first. Player only. */
  orders: number[];
  /** Wings per class at the realm's strongest, so a lost fleet can be ordered again. Player only. */
  best: number[];
  /** World with a naval base where new wings gather (-1 = at home). */
  rally: number;
  /** Regiments standing by at home, and in training. */
  army?: number[];
  drill?: { k: number; left: number }[];
  /** How it treats worlds of another people, unless told otherwise (see culture.ts). */
  ways?: 0 | 1 | 2;
  /** Buy haulers without being asked. */
  autoHaul: boolean;
  /** What gets built without being asked. Player only (missing = nothing). */
  autoBuild?: AutoBuild;
  /** Standing orders on the market: buy up to `min` a little every day, sell what is above `max` (0 = off). Player only. */
  keep?: Partial<Record<Ware, { min: number; max: number }>>;
  /** What the stores gain or lose a day by themselves, lately. Player only. */
  flow?: Record<Ware, number>;
  /** The highest rank the realm has reached (see asks.ts). Player only. */
  rank?: number;
  /** Institutions of a free crown: the step reached, and percent to the next. */
  law?: { level: number; grow: number };
  /** Days it began a war of conquest, the last few. */
  began?: number[];
  /** Realms its vassals were told to leave alone. */
  spare?: number[];
  /** Realm this one broke away from. */
  from: number;
  lastWar: number;
  born: number;
  /** Day the current ruler took the chair. */
  reign: number;
  /** Who sits in each council seat (0 = empty). */
  council: Record<Post, number>;
  /** The largest fleet of recent years, slowly forgotten. Yards rush to replace a disaster. */
  peak: number;
}

/** Governors, councillors and teachers are found without being asked unless switched off. */
export interface AutoBuild { worlds: boolean; ships: boolean; lords?: boolean; school?: boolean; council?: boolean }
/** Trade treaties, and guarantees given by a to b. */
export interface Deal { kind: 'trade' | 'guard'; a: number; b: number; since: number }
/** Goods every day from one realm to another, for credits, until a day. */
export interface Supply { id: number; from: number; to: number; good: Ware; rate: number; price: number; until: number; /** Did it arrive yesterday? */ ok: boolean }
/** Pirates who have settled in a system near your lanes. */
export interface Haven { sys: number; fleet: number; since: number }
/** Armed rebels on one of your worlds. `lord` is the governor behind them (0 = nobody). */
export interface Rising { sys: number; fleet: number; lord: number; since: number; until: number }
/** Something one of your people wants from you. It waits quietly in a list. */
export interface Ask { id: number; kind: 'build' | 'goods' | 'fleet' | 'clear'; sys: number; who: number; what: string; n: number; since: number; until: number; got: number; pay: number }

export interface Dyn { id: number; name: string; color: string; /** The people it comes from. */ cult?: string }

export interface Fleet {
  id: number;
  realm: number;
  name: string;
  cmd: number;
  sys: number;
  path: number[];
  /** Days into the current lane. */
  t: number;
  /** Living ships per class id. */
  ships: number[];
  /** Wings per class id the ships belong to. */
  wings: number[];
  supply: number;
  /** Falling back after a defeat: cannot fight or be ordered until it arrives. */
  rout: boolean;
  /** Lord whose guard this is (0 = the realm's own). */
  levy: number;
  auto: boolean;
  /** System this fleet guards (-1 = none). It answers threats nearby by itself and returns. */
  post: number;
  /** 0 fresh to 1 spent. Battles tire crews; time at a base cures it. */
  worn: number;
  /** Reaver raiders give up on this day (0 = never). */
  until: number;
  /** The last open system it stood in: the way out from under a fortress (-1 = none). */
  came: number;
  /** A garrison called out for one battle. */
  fort: boolean;
  /** Banners of several lords in one host: what each of them sent. */
  host?: Record<number, number>;
  /** The enemy fleet it is hunting (0 or missing = none). */
  chase?: number;
  /** Sent to clear a system, and where to go back to after that. */
  errand?: { to: number; back: number };
}

export interface Convoy {
  id: number;
  realm: number;
  good: Good | 'supply';
  amount: number;
  /** out = heading to pick up (or deliver supply), back = heading home. */
  phase: 'out' | 'back';
  sys: number;
  path: number[];
  t: number;
  /** Destination system (pickup, or depot delivery). */
  dest: number;
  /** Fleet being supplied (0 = none). */
  fleet: number;
}

export type Goal =
  | { kind: 'claim'; sys: number }
  | { kind: 'avenge'; who: number }
  | { kind: 'fealty' }
  /** Put somebody with a claim on their throne; `oath` is what they promised (0 client state, 1 full vassal). */
  | { kind: 'throne'; who: number; oath: number }
  | { kind: 'freedom' }
  | { kind: 'league' };

export interface War {
  id: number;
  att: number[];
  def: number[];
  goal: Goal;
  /** -100 (defenders winning) to 100 (attackers winning). */
  score: number;
  start: number;
  battles: { day: number; sys: number; won: number; text: string }[];
}

/** `why`: too big, shutting the lanes, or called together by somebody. */
export interface League { target: number; leader: number; members: number[]; since: number; why: 'size' | 'lanes' | 'call' }

export interface Ev { id: number; kind: string; day: number; d: Record<string, number | string> }
export interface Log { day: number; text: string; kind: 'war' | 'family' | 'realm' | 'station' | 'world'; mine: boolean }

/** One of the people you know by name. */
export interface Resident {
  id: number;
  name: string;
  fem: boolean;
  born: number;
  genes: number[];
  /** What they do for a living. */
  knack: string;
  /** World they live on. */
  at: number;
  mood: number;
  /** Fleet they crew (0 = at home). */
  fleet: number;
  cls: number;
  friend: number;
  rival: number;
  love: number;
  thoughts: { v: number; text: string; until: number }[];
  since: number;
}

/** The people of the realm, and until when they refuse to work. */
export interface Station { people: Resident[]; nextArrival: number; strike: number }

/** `help` lists the fleets that join from next door, and the system each comes from. */
export interface Side { realm: number; fleets: number[]; cmd: number; power: number; help: { id: number; sys: number }[]; /** Out on a lane: the end this side came from. Friends from there are no surprise to anyone. */ from?: number }
export interface Pending {
  /** Where it happens. For a fight out on a lane, the nearer end. */
  sys: number; a: Side; b: Side; day: number;
  /** Both ends of the lane, when the fleets met between systems. */
  lane?: [number, number];
}
/** "at Orun", or "between Orun and Vesh" for a fight out on a lane. */
export const place = (s: State, p: { sys: number; lane?: [number, number] }) => (p.lane ? `between ${s.systems[p.lane[0]].name} and ${s.systems[p.lane[1]].name}` : `at ${s.systems[p.sys].name}`);

export interface State {
  v: number;
  rng: number;
  day: number;
  next: number;
  player: number;
  over: boolean;
  dyns: Record<number, Dyn>;
  systems: Sys[];
  lanes: [number, number][];
  realms: Record<number, Realm>;
  chars: Record<number, Char>;
  fleets: Fleet[];
  convoys: Convoy[];
  wars: War[];
  /** Alliances as realm id pairs. */
  pacts: [number, number][];
  deals?: Deal[];
  supply?: Supply[];
  havens?: Haven[];
  risings?: Rising[];
  asks?: Ask[];
  /** The house each people looks up to. */
  heads?: Record<string, number>;
  league: League | null;
  trade: Trade;
  station: Station;
  events: Ev[];
  log: Log[];
  battle: Pending | null;
  sectors: number;
  /** Houses the galaxy began with. Politics is measured against this. */
  houses: number;
  lastStory: number;
  /** Cooldowns so one-off stories do not repeat. */
  told: Record<string, number>;
  /** Headless tests: the player's realm plays itself. */
  autopilot: boolean;
  goals: Record<string, boolean>;
}

// ---- Random -----------------------------------------------------------------

export function rnd(s: { rng: number }): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const int = (s: { rng: number }, a: number, b: number) => a + Math.floor(rnd(s) * (b - a + 1));
export const pick = <T>(s: { rng: number }, a: readonly T[]): T => a[Math.floor(rnd(s) * a.length)];
export const chance = (s: { rng: number }, p: number) => rnd(s) < p;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

// ---- Lookups ----------------------------------------------------------------

export const age = (s: State, c: Char) => Math.floor(((c.died || s.day) - c.born) / YEAR);
export const adult = (s: State, c: Char) => s.day - c.born >= 16 * YEAR;
export const alive = (c: Char | undefined): c is Char => !!c && !c.died;
export const has = (c: Char, t: Trait) => c.traits.includes(t);
export const me = (s: State) => s.realms[s.player];
export const ruler = (s: State, r: Realm) => s.chars[r.ruler];
export const realmList = (s: State) => Object.values(s.realms).filter(r => r.alive && !r.reaver);
export const fullName = (s: State, c: Char) => `${c.name} ${s.dyns[c.dyn]?.name ?? ''}`.trim();
export const held = (s: State, r: number) => s.systems.filter(y => y.owner === r);
export const direct = (s: State, r: number) => s.systems.filter(y => y.owner === r && !y.lord);
export const isRuler = (s: State, c: Char) => !!s.realms[c.realm] && s.realms[c.realm].alive && s.realms[c.realm].ruler === c.id;
export const isLord = (s: State, c: Char) => !!s.realms[c.realm]?.lords[c.id];

export function yearText(day: number): string {
  return `Y${2400 + Math.floor(day / YEAR)}.${String((Math.floor(day) % YEAR) + 1).padStart(3, '0')}`;
}

export function log(s: State, kind: Log['kind'], text: string, mine = false): void {
  s.log.push({ day: Math.floor(s.day), text, kind, mine });
  if (s.log.length > 400) s.log.splice(0, s.log.length - 400);
}

export function queueEvent(s: State, kind: string, d: Ev['d'] = {}): void {
  s.events.push({ id: s.next++, kind, day: s.day, d });
}

// ---- Lanes ------------------------------------------------------------------

let adjFor: State | null = null;
let adjCount = -1;
let adj: number[][] = [];
let far: (Uint8Array | undefined)[] = [];
/** Neighbouring system ids. Rebuilt when the galaxy grows. */
export function near(s: State, id: number): number[] {
  if (adjFor !== s || adjCount !== s.lanes.length) {
    adjFor = s; adjCount = s.lanes.length; far = [];
    adj = s.systems.map(() => []);
    for (const [a, b] of s.lanes) { adj[a].push(b); adj[b].push(a); }
  }
  return adj[id];
}

/** Jumps between two systems, ignoring who is in the way. 99 = no way. Remembered, so it is cheap. */
export function jumps(s: State, a: number, b: number): number {
  near(s, a);
  let row = far[a];
  if (!row) {
    row = far[a] = new Uint8Array(s.systems.length).fill(99);
    row[a] = 0;
    const open = [a];
    for (let i = 0; i < open.length; i++) for (const v of adj[open[i]]) if (row[v] === 99) { row[v] = Math.min(98, row[open[i]] + 1); open.push(v); }
  }
  return row[b];
}
/** Jumps from a system to the nearest of several. */
export const nearest = (s: State, a: number, list: number[]) => list.reduce((d, b) => Math.min(d, jumps(s, a, b)), 99);

/**
 * Cheapest route, not counting the start. `cost` prices entering a system from the one before.
 * Returns null when there is no route.
 */
export function route(s: State, from: number, to: number, cost: (id: number, from: number) => number = () => 1): number[] | null {
  if (from === to) return [];
  const n = s.systems.length;
  const dist = new Array<number>(n).fill(Infinity), prev = new Array<number>(n).fill(-1);
  const open = [from];
  dist[from] = 0;
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (dist[open[i]] < dist[open[bi]]) bi = i;
    const u = open.splice(bi, 1)[0];
    if (u === to) break;
    for (const v of near(s, u)) {
      const d = dist[u] + cost(v, u);
      if (d < dist[v]) { if (dist[v] === Infinity) open.push(v); dist[v] = d; prev[v] = u; }
    }
  }
  if (dist[to] === Infinity) return null;
  const out: number[] = [];
  for (let v = to; v !== from; v = prev[v]) out.push(v);
  return out.reverse();
}

// ---- War and peace lookups --------------------------------------------------

export function warBetween(s: State, a: number, b: number): War | undefined {
  return s.wars.find(w => (w.att.includes(a) && w.def.includes(b)) || (w.att.includes(b) && w.def.includes(a)));
}
export function hostile(s: State, a: number, b: number): boolean {
  if (a === b) return false;
  if (s.realms[a]?.reaver || s.realms[b]?.reaver) return true;
  return !!warBetween(s, a, b);
}
export const warsOf = (s: State, r: number) => s.wars.filter(w => w.att.includes(r) || w.def.includes(r));
export const pact = (s: State, a: number, b: number) => s.pacts.some(p => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a));
/** The free realm at the top of the tree this one hangs in, or the realm itself. */
export function crown(s: State, r: number): number {
  for (let i = 0; i < 9; i++) { const up = s.realms[r]?.liege; if (!up) break; r = up; }
  return r;
}
/** Oaths between this realm and the top: 0 free, 1 a vassal, 2 a vassal's vassal. */
export function rank(s: State, r: number): number { let n = 0; for (let up = s.realms[r]?.liege; up && n < 9; up = s.realms[up]?.liege) n++; return n; }
/** Is `top` somewhere above this realm? */
export function serves(s: State, r: number, top: number): boolean { for (let i = 0, up = s.realms[r]?.liege; up && i < 9; up = s.realms[up]?.liege, i++) if (up === top) return true; return false; }
/** Everyone below, vassals of vassals included. */
export const under = (s: State, r: number) => Object.values(s.realms).filter(x => x.alive && x.liege && serves(s, x.id, r));
export const vassals = (s: State, r: number) => Object.values(s.realms).filter(x => x.alive && x.liege === r);
export const sameCrown = (s: State, a: number, b: number) => a !== b && a > 0 && b > 0 && crown(s, a) === crown(s, b);
/** Friends: sworn by a pact, or under one crown. */
export const allied = (s: State, a: number, b: number) => sameCrown(s, a, b) || pact(s, a, b);
export function enemiesOf(s: State, r: number): number[] {
  const out = new Set<number>();
  for (const w of s.wars) {
    if (w.att.includes(r)) w.def.forEach(x => out.add(x));
    else if (w.def.includes(r)) w.att.forEach(x => out.add(x));
  }
  return [...out];
}
export function neighbours(s: State, r: number): number[] {
  const out = new Set<number>();
  for (const y of s.systems) if (y.owner === r) {
    for (const n of near(s, y.id)) {
      const o = s.systems[n].owner;
      if (o > 0 && o !== r && !s.realms[o].reaver) out.add(o);
      // One empty system between us still counts as a border.
      if (o <= 0) for (const m of near(s, n)) {
        const p = s.systems[m].owner;
        if (p > 0 && p !== r && !s.realms[p].reaver) out.add(p);
      }
    }
  }
  return [...out];
}

// ---- Ships ------------------------------------------------------------------

// Mirrors battle/sim/defs.ts (checked by a test) so the strategy layer stays light.
export const WING_SIZE = [0, 80, 48, 30, 14, 5, 1, 6, 4, 6];
export const WING_COST = [0, 88, 112, 148, 196, 236, 330, 128, 42, 160];
export const CLS_NAME = ['', 'Frigate', 'Destroyer', 'Cruiser', 'Battleship', 'Dreadnought', 'Titan', 'Carrier', 'Interdictor', 'Repair Tender'];
export const CLS_USE = ['',
  'Fast torpedo boats. Jump behind big ships.', 'Screen. Shreds frigates and strike craft.', 'Solid in any line.',
  'Long guns, poor against small hulls.', 'Slow siege brawler, great armour.', 'Flagship. A lance, and a well screened fleet fights 15% better around it. The bigger the fleet, the more that is worth.',
  'Launches strike craft from far behind.', 'Slows enemies and blocks their jumps.', 'Repairs nearby ships. Keep it back.'];
/** The largest hulls cost more than their guns are worth: you pay for having one at all. */
const DEAR = [0, 1, 1, 1.3, 1.3, 1.6, 4, 1.25, 1, 1];
/** And what a hull eats and earns in pay compared with its guns. */
const EATS = [0, 1, 1, 1, 1.1, 1.5, 4, 1.2, 1, 1];
export const TITAN = 6;
/** Each titan already in service makes the next one a quarter dearer. */
export const titanRate = (have: number) => 1 + 0.25 * have;
export const alloyCost = (cls: number) => Math.round(WING_COST[cls] * 0.36 * DEAR[cls]);
export const creditCost = (cls: number) => Math.round(WING_COST[cls] * 0.22 * DEAR[cls]);
/** Mouths and stores of one wing. A titan eats like nine cruiser wings. */
export const mouths = (c: number) => ((WING_COST[c] || 0) * (EATS[c] || 0)) / 130;
export const bulk = (f: Fleet) => f.wings.reduce((n, w, c) => n + w * mouths(c), 0);
/** Credits a day per unit of bulk. */
export const PAY = 0.1;
/** Titans in dock keep only a skeleton crew. */
export const DOCKED = 0.35;
/** Great ships without enough small ones around them are easy prey: 1 is well screened, down to 0.65. */
export function screened(ships: number[]): number {
  const heavy = ((ships[5] ?? 0) / WING_SIZE[5]) * WING_COST[5] + ((ships[6] ?? 0) / WING_SIZE[6]) * WING_COST[6], q = heavy / Math.max(1, points(ships));
  return q > 0.4 ? 1 - Math.min(0.35, (q - 0.4) * 0.7) : 1;
}

/** What a titan is for: every ship around it fights harder, as long as there are ships around it. */
export function flagship(ships: number[]): number {
  const n = (ships[TITAN] ?? 0) / WING_SIZE[TITAN];
  return n < 0.5 || screened(ships) < 1 ? 1 : 1 + 0.15 * Math.min(1, n) + 0.05 * clamp(n - 1, 0, 1);
}

export const wingCount = (f: Fleet) => f.wings.reduce((a, b) => a + b, 0);
export const shipCount = (f: Fleet) => f.ships.reduce((a, b) => a + b, 0);
export function points(ships: number[]): number {
  let p = 0;
  for (let c = 1; c < WING_COST.length; c++) p += ((ships[c] ?? 0) / WING_SIZE[c]) * WING_COST[c];
  return p;
}
export const supplyCap = (f: Fleet) => Math.max(1, bulk(f) * 3);
export const supplyFrac = (f: Fleet) => clamp(f.supply / supplyCap(f), 0, 1);
/** 0.5 when empty, 1 from a third full upwards. */
export const supplyMod = (f: Fleet) => 0.5 + 0.5 * Math.min(1, supplyFrac(f) * 3);
export function cmdMod(s: State, id: number): number {
  const c = s.chars[id];
  if (!alive(c)) return 0.92;
  return 1 + (c.skills.command - 5) * 0.035 + (has(c, 'bold') ? 0.04 : has(c, 'craven') ? -0.04 : 0);
}
/** Who holds a council seat, if they are fit to serve. */
export function seated(s: State, r: Realm | undefined, p: Post): Char | undefined {
  const c = r && s.chars[r.council[p]];
  return c && !c.died && c.realm === r!.id && !c.heldBy ? c : undefined;
}
export const seatOf = (r: Realm | undefined, id: number): Post | '' => (r && (Object.keys(POSTS) as Post[]).find(p => r.council[p] === id)) || '';
/** Tired crews fight worse: a spent fleet loses 35%. */
export const wornMod = (f: Fleet) => 1 - 0.35 * f.worn;
export const fleetPower = (s: State, f: Fleet) => points(f.ships) * flagship(f.ships) * supplyMod(f) * cmdMod(s, f.cmd) * wornMod(f) * (1 + 0.01 * (seated(s, s.realms[f.realm], 'marshal')?.skills.command ?? 0));

export function realmPower(s: State, r: number): number {
  let p = 0;
  for (const f of s.fleets) if (f.realm === r) p += points(f.ships);
  for (const k in s.realms[r].lords) p += s.realms[r].lords[k].guard * 0.6;
  return p;
}

/** Direct systems a ruler can run without strain. */
export function grip(s: State, r: Realm): number {
  const c = ruler(s, r);
  const st = seated(s, r, 'steward')?.skills.steward ?? 0, courts = Math.min(COURTS, magistrates(s, r.id));
  // Lords who are content take work off the crown.
  let calm = 0;
  for (const k in r.lords) if (r.lords[k].plot < 10) calm++;
  return 3 + Math.min(4, Math.floor(calm / 3)) + Math.floor((c?.skills.steward ?? 4) / 4) + courts + (st >= 8 ? 2 : st ? 1 : 0) + (r.rank ?? 0);
}
/** Magistrates that count. */
export const COURTS = 3;
const magistrates = (s: State, r: number) => { let n = 0; for (const y of s.systems) if (y.extra && y.owner === r && !y.occ && y.extra.includes('court')) n++; return n; };
/** Worlds with a governor a realm can keep an eye on. Past that they pay less and less: that land is better off with a vassal. */
export function reachOf(s: State, r: Realm): number {
  return 5 + Math.floor((ruler(s, r)?.skills.steward ?? 4) / 2) + Math.floor((seated(s, r, 'steward')?.skills.steward ?? 0) / 3) + Math.min(COURTS, magistrates(s, r.id)) + (r.law?.level ?? 0) + (r.rank ?? 0);
}
export const governed = (s: State, r: number) => s.systems.reduce((n, y) => n + (y.owner === r && y.lord ? 1 : 0), 0);
/** What reaches the treasury of what governors owe. */
export const grasp = (s: State, r: Realm) => Math.max(0.45, 1 - 0.06 * Math.max(0, governed(s, r.id) - reachOf(s, r)));
export function strain(s: State, r: Realm): number {
  return Math.max(0, direct(s, r.id).length - grip(s, r));
}

/** How far a fleet's presence is felt: borders within this many jumps count as guarded. */
export const COVER = 3;
/** The share of the galaxy at which everyone else starts to worry. Lower where there are more houses. */
export const towering = (s: State) => clamp(0.1 + 1.7 / Math.max(4, s.houses), 0.17, 0.34);
