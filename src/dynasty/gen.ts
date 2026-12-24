// The galaxy: systems, lanes, starting houses, and new sectors behind far gates.

import {
  OPPOSITE, YEAR, POSTS, chance, fullName, int, jumps, log, near, pick, rnd, bulk, WING_COST, WING_SIZE,
  type Char, type Dyn, type Fleet, type Good, type Motive, type Post, type Realm, type Skill, type State, type Sys,
} from './core.ts';
import { survey } from './trade.ts';
import { giveClaim } from './claims.ts';
import { birth, makeChar, marry, newDyn, newMinorDyn, remember } from './people.ts';
import { startStation } from './station.ts';
import { rootHouses, seedPeoples } from './culture.ts';

const NAMES = 'Kessar Tyndal Orrery Halcyon Brask Vantor Ninefold Selene Marrow Corvane Lumen Ashfall Perdita Quorn Sable Tethys Ulmar Vigil Wending Xanthe Yonder Zephon Arden Belisar Cinder Dunmark Eddra Fathom Gallow Harrow Inkwell Jossa Kiln Lantern Mirefall Novgard Oxide Paragon Rime Sorrow Threnody Umber Verge Wick Anvil Barrow Caldera Drift Ember Foundry Glasswater Hollow Icarus Juniper Keel Longwake Meridian Nacre Obol Pallas Quill Ransom Salter Tarnish Undertow Vesper Whitlock Aldermere Ashkelon Bastow Bellwether Bitterroot Blackmere Bramble Brightwater Cairn Calloway Candle Carrion Cassiter Chalice Cobalt Coldharbour Copperline Crane Crosswind Dawnmere Deepwell Dovetail Dray Dustfall Eastreach Elmsgate Everdark Farrier Fennick Flint Frostbourne Gatewick Gilt Gloam Greywater Halberd Hearth Heron Highmark Hobb Hourglass Ironmonger Isolde Ivory Jackdaw Jasper Karst Kestrel Kingsway Knell Larkspur Lodestar Lowmoor Magpie Mallory Marl Mistral Mothlight Nettle Nightjar Northing Oakum Onyx Orchard Osprey Ossuary Palisade Paxton Pewter Pinnacle Plover Quarry Quicksilver Rampart Raven Redoubt Reliquary Rook Rosette Rust Saltmarsh Sanctum Scrimshaw Sedge Shale Sickle Silt Slate Solace Spindle Starling Stonecrop Sundial Tallow Tarn Temperance Thistle Thornwell Tidewater Tinder Torchlight Trellis Turnstone Underhill Vantage Vellum Verdigris Wainwright Warden Waypoint Wether Whisper Windrow Winterhold Wolfram Woodbine Wraith Yarrow Yew Zenith Acre Alcove Amberley Antler Barque Bellows Birch Bracken Brine Burrow Cantle Chime Cloister Corrie Damson Dirge Drystone Dunlin Fallow Fetlock Fjord Gannet Garnet Grist Hallow Hawthorn Hemlock Husk Isthmus Kettle Lacuna Lichen Linden Loom Maelstrom Mortar Moss Myrtle Orison Parapet Peat Petrel Pyre Rowan Sallow Scree Sextant Shoal Skein Sorrel Spar Tempest Thole Tor Umbra Vane Wherry Yoke'.split(' ');
const ORD = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];

/** Fleet recipes by house style: class weights. */
export const DOCTRINE: Record<string, { name: string; w: Partial<Record<number, number>> }> = {
  balanced: { name: 'Combined arms', w: { 1: 0.12, 2: 0.14, 3: 0.27, 4: 0.24, 5: 0.08, 7: 0.1, 8: 0.03, 9: 0.02 } },
  swarm: { name: 'Swarm', w: { 1: 0.34, 2: 0.26, 3: 0.24, 4: 0.06, 7: 0.06, 8: 0.04 } },
  battleline: { name: 'Battle line', w: { 1: 0.04, 2: 0.1, 3: 0.24, 4: 0.44, 5: 0.12, 8: 0.03, 9: 0.03 } },
  carrier: { name: 'Carrier strike', w: { 1: 0.08, 2: 0.18, 3: 0.26, 4: 0.14, 7: 0.3, 8: 0.03, 9: 0.01 } },
  spearhead: { name: 'Titan spearhead', w: { 1: 0.06, 2: 0.18, 3: 0.16, 4: 0.18, 5: 0.18, 6: 0.18, 8: 0.03, 9: 0.03 } },
};

/** The class a house style is most short of. */
export function wantedClass(doctrine: string, wings: number[], room: number): number {
  const w = DOCTRINE[doctrine]?.w ?? DOCTRINE.balanced.w;
  const total = wings.reduce((a, n, c) => a + n * (WING_COST[c] || 0), 0) + 200;
  let best = 1, gap = -Infinity;
  for (const k in w) {
    const c = Number(k);
    if (WING_COST[c] > room) continue;
    const g = (w[c]! * total - wings[c] * WING_COST[c]) / WING_COST[c];
    if (g > gap) { gap = g; best = c; }
  }
  return best;
}
export function buildWings(doctrine: string, pts: number): number[] {
  const wings = new Array(10).fill(0);
  let left = pts;
  while (left >= 110) { const c = wantedClass(doctrine, wings, left); wings[c]++; left -= WING_COST[c]; }
  return wings;
}
export function makeFleet(s: State, realm: number, sys: number, wings: number[], o: Partial<Fleet> = {}): Fleet {
  const f: Fleet = {
    id: s.next++, realm, name: '', cmd: 0, sys, path: [], t: 0,
    ships: wings.map((n, c) => n * WING_SIZE[c]), wings: wings.slice(), supply: 0, rout: false, levy: 0, auto: false, post: -1, worn: 0, until: 0, came: -1, fort: false, ...o,
  };
  if (!f.name) {
    const used = new Set(s.fleets.filter(x => x.realm === realm).map(x => x.name));
    f.name = ORD.map(n => `${n} Fleet`).find(n => !used.has(n)) ?? `Fleet ${f.id}`;
  }
  f.supply = bulk(f) * 3;
  s.fleets.push(f);
  return f;
}

export function makeRealm(s: State, dyn: Dyn, o: Partial<Realm> = {}): Realm {
  const r: Realm = {
    id: s.next++, dyn: dyn.id, name: `House ${dyn.name}`, color: dyn.color || '#9aa2ad', ruler: 0, heir: 0, seat: -1,
    food: 60, ore: 40, fuel: 60, alloy: 60, credits: 160, haulers: 4, renown: 20, weary: 0, lords: {}, queue: [],
    doctrine: pick(s, Object.keys(DOCTRINE)), alive: true, reaver: false, tributeTo: 0, tributeUntil: 0, from: 0, liege: 0, oath: null, bloc: null, toll: 0, orders: [], best: [], rally: -1, autoHaul: true,
    lastWar: -9999, born: s.day, reign: s.day, council: { marshal: 0, steward: 0, envoy: 0, spy: 0 }, peak: 0, ...o,
  };
  s.realms[r.id] = r;
  return r;
}

/** A ruler with a spouse, children and a sibling. */
export function makeFamily(s: State, r: Realm, motive?: Motive, years = int(s, 32, 46)): Char {
  const boss = makeChar(s, { dyn: r.dyn, realm: r.id, years, ...(motive ? { motive } : {}) });
  r.ruler = boss.id;
  const partner = makeChar(s, { dyn: newMinorDyn(s), realm: r.id, fem: !boss.fem, years: years - int(s, 0, 4) });
  marry(s, boss, partner);
  const [mo, fa] = boss.fem ? [boss, partner] : [partner, boss];
  const room = Math.max(1, Math.floor((s.day - mo.born) / YEAR) - 20);
  for (let i = 0, kids = int(s, 1, 3); i < kids; i++) {
    const k = birth(s, mo, fa, s.day - int(s, 0, room) * YEAR - int(s, 1, 110));
    if (s.day - k.born >= 16 * YEAR) k.traits = [...new Set([pick(s, boss.traits), pick(s, partner.traits)])];
  }
  // Shared parents, dead a few years, so the family tree knows who is a sibling.
  const pa = makeChar(s, { dyn: r.dyn, realm: r.id, fem: false, years: 74 });
  const ma = makeChar(s, { dyn: newMinorDyn(s), realm: r.id, fem: true, years: 72 });
  for (const p of [pa, ma]) { p.died = s.day - int(s, 1, 6) * YEAR; p.cause = 'died of old age'; }
  const sib = makeChar(s, { dyn: r.dyn, realm: r.id, years: Math.max(19, years - int(s, 2, 9)) });
  for (const c of [boss, sib]) { c.father = pa.id; c.mother = ma.id; }
  // Some thrones were not come by honestly, and everybody has a brother who remembers it.
  const robbed = r.id !== s.player && r.id % 3 === 0;
  giveClaim(sib, r.id, s.day, robbed ? 'Named heir by the last ruler, and pushed aside' : `${sib.fem ? 'Sister' : 'Brother'} of ${boss.name}, a child of the last ruler`, robbed);
  sib.genes = sib.genes.map((g, i) => (chance(s, 0.6) ? boss.genes[i] : g));
  return boss;
}

function addSystems(s: State, n: number, cx: number, cy: number, radius: number, sector: number): Sys[] {
  const used = new Set(s.systems.map(y => y.name));
  const pool = NAMES.filter(x => !used.has(x));
  const out: Sys[] = [];
  const kinds: Good[] = [];
  while (kinds.length < n) kinds.push('food', 'ore', 'fuel', 'ore', 'trade');
  let gap = 120, tries = 0;
  while (out.length < n) {
    // Pack loosely, and squeeze only when nothing fits.
    if (++tries % 80 === 79) gap *= 0.97;
    const a = rnd(s) * Math.PI * 2, r = Math.sqrt(rnd(s)) * radius;
    const x = cx + Math.cos(a) * r * 1.35, y = cy + Math.sin(a) * r * 0.95;
    if (s.systems.some(o => Math.hypot(o.x - x, o.y - y) < gap)) continue;
    const name = pool.length ? pool.splice(Math.floor(rnd(s) * pool.length), 1)[0] : `New ${pick(s, NAMES)} ${s.systems.length}`;
    const sys: Sys = {
      id: s.systems.length, name, x, y, kind: kinds.splice(Math.floor(rnd(s) * kinds.length), 1)[0],
      rich: chance(s, 0.25) ? 3 : chance(s, 0.6) ? 2 : 1, works: 0, bastion: 0, garr: 0, port: 0, job: null, plan: '', depot: -1,
      owner: 0, lord: 0, occ: 0, siege: 0, pile: 0, sector,
    };
    s.systems.push(sys); out.push(sys);
  }
  return out;
}

function cross(a: Sys, b: Sys, c: Sys, d: Sys): boolean {
  const o = (p: Sys, q: Sys, r: Sys) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}
/**
 * Spanning tree plus short extra lanes that do not cross. Systems fall into regions of about
 * eight, and few lanes run between two regions: those crossings are the chokepoints worth a wall.
 */
function linkUp(s: State, list: Sys[]): void {
  const pairs: [number, Sys, Sys][] = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    pairs.push([Math.hypot(list[i].x - list[j].x, list[i].y - list[j].y), list[i], list[j]]);
  }
  pairs.sort((a, b) => a[0] - b[0]);
  const root = new Map(list.map(y => [y.id, y.id]));
  const find = (x: number): number => (root.get(x) === x ? x : find(root.get(x)!));
  const deg = new Map(list.map(y => [y.id, 0]));
  const add = (a: Sys, b: Sys) => { s.lanes.push([a.id, b.id]); deg.set(a.id, deg.get(a.id)! + 1); deg.set(b.id, deg.get(b.id)! + 1); };
  const extra: typeof pairs = [], hearts: Sys[] = [list[0]];
  const away = (y: Sys) => Math.min(...hearts.map(h => Math.hypot(h.x - y.x, h.y - y.y)));
  while (hearts.length < Math.max(1, Math.round(list.length / 8))) hearts.push(list.slice().sort((a, b) => away(b) - away(a))[0]);
  const region = new Map(list.map(y => [y.id, hearts.reduce((b, h, i) => (Math.hypot(h.x - y.x, h.y - y.y) < Math.hypot(hearts[b].x - y.x, hearts[b].y - y.y) ? i : b), 0)]));
  const first = Math.max(0, ...s.systems.map(y => (y.region ?? -1) + 1));
  for (const y of list) y.region = first + region.get(y.id)!;
  const bridges = new Map<string, number>(), pair = (a: Sys, b: Sys) => [region.get(a.id)!, region.get(b.id)!].sort((x, y) => x - y).join();
  for (const p of pairs) {
    const [, a, b] = p;
    if (find(a.id) !== find(b.id)) { root.set(find(a.id), find(b.id)); add(a, b); if (region.get(a.id) !== region.get(b.id)) bridges.set(pair(a, b), (bridges.get(pair(a, b)) ?? 0) + 1); } else extra.push(p);
  }
  for (const [d, a, b] of extra) {
    const far = region.get(a.id) !== region.get(b.id);
    if (d > 260 || deg.get(a.id)! >= 4 || deg.get(b.id)! >= 4 || (far && bridges.get(pair(a, b)))) continue;
    if (s.lanes.some(([p, q]) => {
      const c = s.systems[p], e = s.systems[q];
      return c !== a && c !== b && e !== a && e !== b && cross(a, b, c, e);
    })) continue;
    if (far) { bridges.set(pair(a, b), 1); if (chance(s, 0.4)) continue; }
    add(a, b);
  }
}

/** Places nature built for walls, and what is there. */
export const HOLDS: Record<string, string> = {
  'Shattered moon': 'A broken moon hides more guns than any yard could mount.',
  'Ion narrows': 'Storms on both sides leave one safe channel in.',
  'Black reef': 'Dark rock everywhere. Only the locals know the way through.',
  'Iron ring': 'A ring of solid metal around the star, a wall before anyone lays a stone.',
  'Drowned giant': 'The lane skims a gas giant, and everything that hides in it.',
  'Pulsar gap': 'Sensors go blind here every nine seconds. Gunners who grew up here do not need them.',
};
/** One natural stronghold for about every region, on the lanes that lead out of it. */
export function markHolds(s: State, list: Sys[], not = new Set<number>()): void {
  const names = Object.keys(HOLDS), groups = new Map<number, Sys[]>();
  for (const y of list) { const k = y.region ?? Math.floor(y.id / 8); groups.set(k, [...(groups.get(k) ?? []), y]); }
  for (const all of groups.values()) {
    if (all.some(y => y.hold)) continue;
    const out = (y: Sys) => near(s, y.id).filter(n => (s.systems[n].region ?? Math.floor(n / 8)) !== (y.region ?? Math.floor(y.id / 8))).length;
    const y = all.filter(q => !not.has(q.id) && out(q) > 0 && near(s, q.id).length > 1 && !near(s, q.id).some(n => s.systems[n].hold)).sort((a, b) => out(b) - out(a) || near(s, b.id).length - near(s, a.id).length || a.id - b.id)[0];
    if (y) y.hold = names[(y.id * 7 + 3) % names.length];
  }
}

/** Claim a seat and up to `extra` empty systems around it. */
function settle(s: State, r: Realm, seat: Sys, extra: number, sector: number, taken: Sys[] = []): void {
  r.seat = seat.id;
  seat.owner = r.id; seat.rich = Math.max(2, seat.rich); seat.works = 1; seat.bastion = 1; seat.garr = 200;
  const edge = near(s, seat.id).slice();
  while (extra > 0 && edge.length) {
    // Fill the home region first, so borders fall on the crossings between regions.
    const i = Math.max(0, edge.findIndex(id => s.systems[id].region === seat.region && !s.systems[id].owner));
    const y = s.systems[edge.splice(i, 1)[0]];
    if (y.owner !== 0 || y.sector !== sector || taken.includes(y)) continue; // homes of houses still to come stay free
    y.owner = r.id; y.works = 1; y.garr = 100; extra--;
    edge.push(...near(s, y.id));
  }
}

export const SIZES = {
  small: { name: 'Small', systems: 80, houses: 12 },
  large: { name: 'Large', systems: 150, houses: 20 },
  vast: { name: 'Vast', systems: 240, houses: 30 },
  huge: { name: 'Huge', systems: 400, houses: 46 },
} as const;
export type Size = keyof typeof SIZES;
export interface NewGame { seed: number; house?: string; color?: string; autopilot?: boolean; size?: Size }

export function newState(o: NewGame): State {
  const z = SIZES[o.size ?? 'vast'];
  const s: State = {
    v: 8, rng: o.seed | 0 || 1, day: 75 * YEAR, next: 1, player: 0, over: false, dyns: {}, systems: [], lanes: [], realms: {}, chars: {},
    fleets: [], convoys: [], wars: [], pacts: [], league: null, trade: { day: 0, routes: [], pay: {}, toll: {}, grudge: {}, market: {} }, station: { people: [], nextArrival: 0, strike: 0 },
    events: [], log: [], battle: null, sectors: 1, houses: z.houses, lastStory: 0, told: {}, autopilot: !!o.autopilot, goals: {},
  };
  const wide = 92 * Math.sqrt(z.systems);
  addSystems(s, z.systems, 0, 0, wide, 0);
  linkUp(s, s.systems);

  // Seats: the player off centre but well inside, everyone else as far apart as possible.
  const off = (y: Sys) => Math.abs(Math.hypot(y.x, y.y) - wide * 0.45);
  const seats: Sys[] = [s.systems.filter(y => near(s, y.id).length >= 3).sort((a, b) => off(a) - off(b))[0] ?? s.systems[0]];
  const gapTo = (y: Sys) => Math.min(...seats.map(q => Math.hypot(q.x - y.x, q.y - y.y)));
  while (seats.length < z.houses) {
    const c = s.systems.filter(y => !seats.includes(y) && near(s, y.id).length >= 2 && !seats.some(q => near(s, q.id).includes(y.id)));
    const pool = c.length ? c : s.systems.filter(y => !seats.includes(y));
    seats.push(pool.sort((a, b) => gapTo(b) - gapTo(a))[0]);
  }

  markHolds(s, s.systems, new Set(seats.map(y => y.id)));
  const reaver = makeRealm(s, { id: 0, name: 'Reavers', color: '#8a847a' }, { reaver: true, name: 'Reavers', doctrine: 'swarm' });
  const pd = s.dyns[newDyn(s, o.color ?? '#d97757', o.house?.trim() || 'Aurelin')];
  const p = makeRealm(s, pd, { haulers: 4, alloy: 130, credits: 240, food: 90, fuel: 90, ore: 60, renown: 30, doctrine: 'balanced' });
  s.player = p.id;
  settle(s, p, seats[0], 5, 0, seats);
  // Something to smelt and something to eat, close to home.
  Object.assign(s.systems[p.seat], { kind: 'fuel', extra: ['foundry', 'farm', 'commons', 'yard'], tier: { foundry: 2, farm: 2 } });
  const mine = s.systems.filter(y => y.owner === p.id && y.id !== p.seat);
  if (mine[0]) { mine[0].kind = 'ore'; mine[0].rich = 3; }
  if (mine[1]) { mine[1].kind = 'food'; mine[1].rich = Math.max(2, mine[1].rich); }

  const boss = makeFamily(s, p, undefined, 31);
  startStation(s);
  startCourt(s, p);

  // The grudge and the match both live close by, so the story starts early.
  const motives: Motive[] = ['vengeance', 'legacy', pick(s, ['wealth', 'glory'] as const), 'crown', 'safety'];
  const dist = (y: Sys) => Math.hypot(y.x - seats[0].x, y.y - seats[0].y);
  // The nearest five are written for the player. Beyond them the houses come in every size.
  seats.slice(1).sort((a, b) => dist(a) - dist(b)).forEach((seat, i) => {
    motives[i] ??= pick(s, ['vengeance', 'wealth', 'glory', 'safety', 'legacy', 'crown'] as const);
    const land = i < 5 ? [2, 3, 4, 5, 3][i] : int(s, 2, 8);
    const d = s.dyns[newDyn(s)];
    const r = makeRealm(s, d);
    settle(s, r, seat, land, 0, seats);
    const b = makeFamily(s, r, motives[i]);
    const pts = 620 + 170 * land, own = s.systems.filter(y => y.owner === r.id);
    makeFleet(s, r.id, seat.id, buildWings(r.doctrine, land > 3 ? pts * 0.6 : pts)).cmd = bestCommander(s, r)?.id ?? 0;
    if (land > 3) makeFleet(s, r.id, own[own.length - 1].id, buildWings(r.doctrine, pts * 0.4)).cmd = bestCommander(s, r)?.id ?? 0;
    if (i === 0) {
      const late = s.chars[boss.father];
      late.cause = `died of wounds from ${s.systems[seat.id].name}, fighting House ${d.name}`;
      const lost = makeChar(s, { dyn: d.id, realm: r.id, years: 44, father: b.father, mother: b.mother });
      lost.died = late.died; lost.cause = `was killed by ${late.name} at ${s.systems[seat.id].name}`;
      b.mem.push({ who: late.id, dyn: boss.dyn, v: -55, text: `Killed my ${lost.fem ? 'sister' : 'brother'} ${lost.name}`, day: s.day - 2 * YEAR, years: 30 });
      s.told.nemesis = r.id;
      log(s, 'world', `${fullName(s, b)} has not forgotten ${lost.name}, who died fighting your father.`, true);
    }
    if (i === 1) {
      remember(s, b, boss, 14, 'Knew your father as an honest host');
      // Make sure there is somebody to marry.
      const mySingle = Object.values(s.chars).find(c => c.realm === p.id && c.dyn === p.dyn && !c.spouse && !c.died && s.day - c.born > 16 * YEAR);
      s.told.brideHold = s.autopilot ? 0 : s.day + 3 * YEAR;
      s.told.bride = makeChar(s, { dyn: d.id, realm: r.id, fem: !mySingle?.fem, years: int(s, 19, 25), father: b.father, mother: b.mother }).id;
      s.told.suitor = r.id;
    }
  });

  // Two fleets from day one: one to move, one already standing where the grudge lives.
  const pf = makeFleet(s, p.id, p.seat, [0, 2, 2, 2, 1, 0, 0, 0, 1, 0], { name: 'Home Fleet' });
  pf.cmd = bestCommander(s, p)?.id ?? 0;
  const foe = s.realms[s.told.nemesis];
  const edge = s.systems.filter(y => y.owner === p.id && y.id !== p.seat).sort((a, b) => jumps(s, a.id, foe.seat) - jumps(s, b.id, foe.seat))[0] ?? s.systems[p.seat];
  const watch = makeFleet(s, p.id, edge.id, [0, 1, 1, 1, 0, 0, 0, 0, 0, 0], { name: 'Border Watch', post: edge.id });
  watch.cmd = bestCommander(s, p)?.id ?? 0;
  const crew = s.station.people.slice();
  for (const f of [pf, watch]) f.wings.forEach((n, c) => { for (let k = 0; k < n; k++) { const q = crew.shift(); if (q) { q.fleet = f.id; q.cls = c; } } });
  s.lastStory = s.day - 8;
  survey(s);

  // Reavers squat on empty systems, weakest next to the player.
  const empty = s.systems.filter(y => y.owner === 0).sort((a, b) => b.rich - a.rich);
  const ours = empty.filter(y => near(s, y.id).some(n => s.systems[n].owner === p.id));
  const close = ours.find(y => !near(s, y.id).some(n => s.systems[n].owner > 0 && s.systems[n].owner !== p.id)) ?? ours[0] ?? empty[0];
  for (const y of [close, ...empty.filter(x => x !== close).slice(0, Math.round(z.systems / 10))]) if (y) {
    makeFleet(s, reaver.id, y.id, y === close ? [0, 2, 1, 0, 0, 0, 0, 0, 0, 0] : buildWings('swarm', int(s, 300, 700)), { name: `${y.name} Reavers` });
  }
  if (close) { s.told.nest = close.id; s.told.nestHold = s.autopilot ? 0 : s.day + 2 * YEAR; close.rich = Math.max(2, close.rich); }
  seedPeoples(s); rootHouses(s);
  log(s, 'realm', `${fullName(s, boss)} takes the chair of House ${pd.name} at ${s.systems[p.seat].name}.`, true);
  return s;
}

/**
 * The player's own court on day one: two lords with families who do not get on, and officers
 * who could fill the council. Everything the Court screen is about exists from the start.
 */
function startCourt(s: State, p: Realm): void {
  const boss = s.chars[p.ruler];
  const lands = s.systems.filter(y => y.owner === p.id && y.id !== p.seat).slice(2).sort((a, b) => jumps(s, p.seat, b.id) - jumps(s, p.seat, a.id));
  const house = (years: number, traits: Char['traits']): Char => {
    const c = makeChar(s, { dyn: newMinorDyn(s), realm: p.id, years, traits });
    const w = makeChar(s, { dyn: newMinorDyn(s), realm: p.id, fem: !c.fem, years: years - int(s, 1, 5) });
    marry(s, c, w);
    const [mo, fa] = c.fem ? [c, w] : [w, c];
    for (let i = 0; i < 2; i++) { const k = birth(s, mo, fa, s.day - (years - 21 - i * 3) * YEAR); if (s.day - k.born >= 16 * YEAR) k.traits = [c.traits[i], w.traits[i]]; }
    return c;
  };
  const [a, b] = [house(47, ['proud', 'patient', 'honest']), house(39, ['ambitious', 'sly', 'generous'])];
  [a, b].forEach((c, i) => { if (lands[i]) { lands[i].lord = c.id; p.lords[c.id] = { guard: 150 + 40 * i, tax: 1, plot: 0, asked: 0 }; } });
  remember(s, a, boss, 14, 'Served your father for twenty years', 20);
  remember(s, a, b, -24, 'Got lands I was promised', 20);
  remember(s, b, a, -20, 'Talks down to me in the hall', 20);
  for (const [k, t] of [['command', 'bold'], ['steward', 'greedy'], ['charm', 'kind'], ['guile', 'sly']] as [Skill, Char['traits'][number]][]) {
    const c = makeChar(s, { dyn: newMinorDyn(s), realm: p.id, years: int(s, 24, 44) });
    c.skills[k] = int(s, 6, 8);
    if (!c.traits.includes(t)) c.traits = [t, ...c.traits.filter(x => x !== OPPOSITE[t])].slice(0, 3);
  }
}

/** The best person for an empty council seat. */
export function bestFor(s: State, r: Realm, p: Post): Char | undefined {
  const taken = new Set(Object.values(r.council)), k = POSTS[p].skill;
  return Object.values(s.chars).filter(c => !c.died && c.realm === r.id && !c.heldBy && c.id !== r.ruler && !taken.has(c.id) && s.day - c.born >= 16 * YEAR)
    .sort((a, b) => b.skills[k] + (r.lords[b.id] ? 1.5 : 0) - b.born / 1e9 - (a.skills[k] + (r.lords[a.id] ? 1.5 : 0) - a.born / 1e9))[0];
}

export function bestCommander(s: State, r: Realm): Char | undefined {
  const busy = new Set(s.fleets.map(f => f.cmd));
  const list = Object.values(s.chars).filter(c => !c.died && c.realm === r.id && !c.heldBy && !busy.has(c.id)
    && s.day - c.born >= 17 * YEAR && s.day - c.born < 68 * YEAR && !r.lords[c.id]);
  // Rulers lead only if clearly the best: losing one is a crisis.
  const val = (c: Char) => c.skills.command - (c.id === r.ruler ? 3 : 0) + (c.dyn === r.dyn ? 0.5 : 0);
  return list.sort((a, b) => val(b) - val(a))[0];
}

/** A far gate opens: a new arm of systems holding a peer realm. */
export function openSector(s: State, strength: number): Realm {
  const k = s.sectors++;
  const old = s.systems.slice();
  const cx = old.reduce((a, y) => a + y.x, 0) / old.length, cy = old.reduce((a, y) => a + y.y, 0) / old.length;
  // Aim for the emptiest direction around the known map.
  let best = 0, reachBest = Infinity;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rnd(s) * 0.2;
    let reach = 0;
    for (const y of old) reach = Math.max(reach, (y.x - cx) * Math.cos(a) + (y.y - cy) * Math.sin(a));
    if (reach < reachBest) { reachBest = reach; best = a; }
  }
  const dist = reachBest + 400;
  const fresh = addSystems(s, 14, cx + Math.cos(best) * dist, cy + Math.sin(best) * dist, 300, k);
  linkUp(s, fresh);
  // Two gates back to the old map.
  const links = fresh.flatMap(a => old.map(b => [Math.hypot(a.x - b.x, a.y - b.y), a, b] as [number, Sys, Sys])).sort((a, b) => a[0] - b[0]);
  s.lanes.push([links[0][1].id, links[0][2].id]);
  const second = links.find(l => l[1] !== links[0][1] && l[2] !== links[0][2]);
  if (second) s.lanes.push([second[1].id, second[2].id]);

  const depth = (y: Sys) => links.find(l => l[1] === y)![0];
  const seat = fresh.slice().sort((a, b) => depth(b) - depth(a))[0];
  const r = makeRealm(s, s.dyns[newDyn(s)], { alloy: 200, credits: 400, haulers: 7 });
  markHolds(s, fresh, new Set([seat.id]));
  settle(s, r, seat, 8, k);
  makeFamily(s, r, pick(s, ['crown', 'glory', 'wealth'] as const));
  const n = Math.max(1, Math.min(3, Math.round(strength / 1500)));
  for (let i = 0; i < n; i++) {
    makeFleet(s, r.id, seat.id, buildWings(r.doctrine, Math.max(700, strength / n))).cmd = bestCommander(s, r)?.id ?? 0;
  }
  seedPeoples(s);
  s.dyns[r.dyn].cult = seat.cult;
  log(s, 'world', `A far gate wakes at ${links[0][2].name}. Beyond it: fourteen systems and ${r.name}, who have never heard of anyone here.`, true);
  return r;
}
