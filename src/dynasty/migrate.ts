// Brings saves from the first version up to date. The old galaxy stays its old size.
import { BUILD, finishBuild, garrCap, levelOf, maxOf, opener, sites, used } from './worlds.ts';
import { markHolds } from './gen.ts';
import { giveClaim } from './claims.ts';
import { newOath } from './vassals.ts';
import { survey } from './trade.ts';
import { YEAR, points, type Build, type Char, type Post, type State } from './core.ts';
import { rootHouses, seedPeoples } from './culture.ts';

export function migrate(s: State): State {
  if (s.v < 2) first(s);
  if (s.v < 3) worlds(s);
  if (s.v < 4) oaths(s);
  if (s.v < 5) lanes(s);
  if (s.v < 6) holds(s);
  if (s.v < 7) ground(s);
  // Version 8: every world has a people. What the houses hold today counts as theirs, except what is still angry.
  if (s.v < 8) { seedPeoples(s); const sore = s.systems.filter(y => (y.unrest ?? 0) > 5).map(y => [y, y.cult] as const); rootHouses(s); for (const [y, c] of sore) y.cult = c; s.v = 8; }
  return s;
}
/** Version 7: the rooms of the old station become buildings on your home world, and a station in orbit of every world. */
function ground(s: State): void {
  type Old = { mods?: { kind: string }[]; rates?: unknown };
  const old = s.station as Old, r = s.realms[s.player], home = s.systems[r.seat], n = (k: string) => old.mods?.filter(m => m.kind === k).length ?? 0;
  const put = (k: Build, lvl = 1) => { while (levelOf(home, k) < Math.min(lvl, maxOf(home, k))) finishBuild(home, k); };
  if (n('smelter')) put('foundry', n('smelter') + 1);
  if (n('farm')) put('farm', n('farm') + 1);
  if (n('yard')) put('yard');
  if (n('commons')) put('commons');
  if (n('clinic')) put('clinic');
  if (n('guard')) put('watch');
  if (n('office')) put('court');
  if (n('vault')) put('store');
  if (n('dock') > 1) put('port');
  // Room enough for what stood there before, everywhere.
  for (const y of s.systems) for (const z of ['ground', 'orbit'] as const) while (used(y, z) > sites(s, y, z) && levelOf(y, opener(z)) < BUILD[opener(z)].max) finishBuild(y, opener(z));
  while (levelOf(home, 'city') < Math.min(3, Math.ceil(n('quarters') / 2) - 1)) finishBuild(home, 'city');
  delete old.mods; delete old.rates;
  for (const p of s.station.people) { p.at = r.seat; delete (p as { job?: number }).job; delete (p as { pinned?: boolean }).pinned; }
  if (r.autoBuild) delete (r.autoBuild as { rooms?: boolean }).rooms;
  s.v = 7;
}
/** Version 6: building slots, natural strongholds, militia. */
function holds(s: State): void {
  for (const y of s.systems) if (y.bastion > 4) y.hold = 'Iron ring';
  markHolds(s, s.systems, new Set(Object.values(s.realms).map(r => r.seat)));
  for (const y of s.systems) if (y.owner > 0 && !y.occ) y.garr = Math.min(garrCap(y), Math.max(y.garr, 100));
  s.deals ??= [];
  for (const r of Object.values(s.realms)) {
    if (!r.alive || r.reaver) continue;
    const boss = s.chars[r.ruler], sib = Object.values(s.chars).find(c => !c.died && c.id !== r.ruler && c.dyn === r.dyn && !!boss.father && c.father === boss.father);
    if (sib) giveClaim(sib, r.id, s.day, `${sib.fem ? 'Sister' : 'Brother'} of ${boss.name}, a child of the last ruler`, r.id !== s.player && r.id % 3 === 0);
  }
  s.v = 6;
}
/** Version 5: trade roads, compacts of vassals, and drawing vassals into the realm. */
function lanes(s: State): void {
  for (const r of Object.values(s.realms)) {
    r.bloc = null; r.toll = 0;
    if (r.oath) { r.oath.since ??= s.day - 5 * YEAR; r.oath.merge ??= -1; r.oath.dues ??= 0.22; }
    // Big ships are worth more points now: the yardstick for a lost fleet has to follow.
    r.peak = Math.max(r.peak, s.fleets.filter(f => f.realm === r.id && !f.levy).reduce((n, f) => n + points(f.ships), 0));
  }
  if (s.league) s.league.why = 'size';
  s.trade = { day: s.day, routes: [], pay: {}, toll: {}, grudge: {}, market: {} };
  survey(s);
  s.v = 5;
}
/** Version 4: client houses become vassals with an oath, and ships can be ordered ahead. */
function oaths(s: State): void {
  const all = Object.values(s.realms);
  for (const r of all) {
    r.orders = []; r.best = []; r.oath = null;
    if (!r.liege) continue;
    s.pacts = s.pacts.filter(p => !(p.includes(r.id) && p.includes(r.liege)));
    if (r.tributeTo === r.liege) r.tributeTo = 0;
  }
  // A vassal of a vassal serves the one at the top.
  for (const r of all) for (let i = 0; i < 9 && r.liege && s.realms[r.liege]?.liege; i++) r.liege = s.realms[r.liege].liege === r.id ? 0 : s.realms[r.liege].liege;
  for (const r of all) if (r.liege) r.oath = newOath(s.day - 5 * YEAR);
  // Some old starts gave a lord's world to another house: tidy what that left behind.
  for (const y of s.systems) if (y.lord && !s.realms[y.owner]?.lords[y.lord]) y.lord = 0;
  for (const r of all) for (const id of Object.keys(r.lords).map(Number)) if (!s.systems.some(y => y.owner === r.id && y.lord === id)) delete r.lords[id];
  s.v = 4;
}
/** Version 3: worlds that can be built up, garrisons, client houses. */
function worlds(s: State): void {
  for (const y of s.systems) { y.port = 0; y.job = null; y.plan = ''; y.garr = garrCap(y); }
  for (const r of Object.values(s.realms)) { r.liege = 0; r.rally = -1; r.autoHaul = true; }
  for (const f of s.fleets) { f.came = -1; f.fort = false; }
  s.v = 3;
}
/** Version 2: council seats, borders, tired crews. */
function first(s: State): void {
  const seats: Post[] = ['marshal', 'steward', 'envoy', 'spy'];
  type Old = Char & { council?: boolean };
  s.houses = 6;
  for (const r of Object.values(s.realms)) {
    r.council = { marshal: 0, steward: 0, envoy: 0, spy: 0 };
    r.peak = s.fleets.filter(f => f.realm === r.id && !f.levy).reduce((n, f) => n + points(f.ships), 0);
    Object.values(s.chars).filter(c => !c.died && c.realm === r.id && (c as Old).council).slice(0, 4).forEach((c, i) => { r.council[seats[i]] = c.id; });
  }
  for (const c of Object.values(s.chars)) delete (c as Old).council;
  for (const f of s.fleets) { f.post = -1; f.worn = 0; f.until = 0; }
  if (s.battle) { s.battle.a.help = []; s.battle.b.help = []; }
  s.v = 2;
}
