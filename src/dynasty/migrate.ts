// Brings saves from the first version up to date. The old galaxy stays its old size.
import { garrCap } from './worlds.ts';
import { points, type Char, type Post, type State } from './core.ts';

export function migrate(s: State): State {
  if (s.v < 2) first(s);
  if (s.v < 3) worlds(s);
  return s;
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
