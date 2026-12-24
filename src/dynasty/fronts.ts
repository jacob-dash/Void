// Borders and what stands on them. Nobody fears a fleet on the far side of your
// realm: neighbours judge the border they can see, so where your fleets are
// matters as much as how many you have.

import {
  COVER, JUMP, allied, clamp, enemiesOf, fleetPower, held, hostile, jumps, near, nearest, neighbours, realmPower, type Fleet, type State,
} from './core.ts';
import { orderFleet } from './economy.ts';
import { wall } from './worlds.ts';

/** Our systems within two jumps of theirs. */
export function border(s: State, r: number, n: number): number[] {
  return held(s, r).filter(y => near(s, y.id).some(a => s.systems[a].owner === n || (s.systems[a].owner <= 0 && near(s, a).some(b => s.systems[b].owner === n)))).map(y => y.id);
}
/** Strength that could stand on this border in time: all of what is close, little of what is not. */
export function cover(s: State, r: number, sys: number[]): number {
  let p = 0;
  for (const f of s.fleets) {
    if (f.realm !== r || f.rout) continue;
    const d = nearest(s, f.sys, sys);
    p += fleetPower(s, f) * (d <= COVER ? 1 : d <= COVER * 2 ? 0.4 : 0.1);
  }
  const l = s.realms[r].lords;
  for (const id in l) p += l[id].guard * (sys.some(y => s.systems[y].lord === Number(id)) ? 0.6 : 0.15);
  return p + wall(s, sys);
}
export interface Front {
  foe: number;
  sys: number[];
  /** Where a fleet should stand to hold it. */
  key: number;
  cover: number;
  /** The part of it that is garrison. */
  wall: number;
  threat: number;
  state: 'war' | 'pact' | 'held' | 'thin' | 'open';
}
export function front(s: State, r: number, n: number): Front {
  const sys = border(s, r, n), c = cover(s, r, sys), threat = realmPower(s, n), q = c / Math.max(1, threat);
  const key = sys.slice().sort((a, b) => worth(s, b) - worth(s, a))[0] ?? s.realms[r].seat;
  return { foe: n, sys, key, cover: c, wall: wall(s, sys), threat, state: hostile(s, r, n) ? 'war' : allied(s, r, n) ? 'pact' : q >= 0.75 ? 'held' : q >= 0.4 ? 'thin' : 'open' };
}
const worth = (s: State, id: number) => { const y = s.systems[id]; return y.rich + y.bastion * 2 + (y.depot >= 0 ? 4 : 0); };
export const fronts = (s: State, r: number): Front[] => neighbours(s, r).map(n => front(s, r, n)).sort((a, b) => b.threat - b.cover - (a.threat - a.cover));

/** How exposed a realm looks to a neighbour: 0 fully guarded, 1 nobody home. */
export const exposed = (s: State, r: number, by: number): number => {
  const f = front(s, r, by), total = Math.max(1, realmPower(s, r));
  return f.sys.length ? clamp(1 - (f.cover - f.wall) / total, 0, 1) : 0;
};

/** Enemy strength in a system, plus most of what could join it from next door. */
export function strengthMap(s: State, r: number): { at: Map<number, number>; near: (id: number) => number } {
  const at = new Map<number, number>();
  // A fleet more than halfway down a lane counts where it is going, not where it left.
  for (const f of s.fleets) if (!f.rout && hostile(s, f.realm, r)) { const id = f.path.length && f.t >= JUMP / 2 ? f.path[0] : f.sys; at.set(id, (at.get(id) ?? 0) + fleetPower(s, f)); }
  return { at, near: id => (at.get(id) ?? 0) + near(s, id).reduce((n, q) => n + (at.get(q) ?? 0), 0) * 0.85 };
}

/** How far a fleet on guard will go to answer trouble. */
export const GUARD = 2;
/** Fleets on guard act alone: meet raiders and sieges nearby if they can win, then go back to their post. */
export function guardTick(s: State): void {
  for (const f of s.fleets) {
    if (f.post < 0 || f.auto || f.rout || f.levy || f.errand) continue;
    const end = f.path[f.path.length - 1] ?? f.sys;
    const foe = answer(s, f);
    const to = foe >= 0 ? foe : f.post;
    if (end !== to && !(f.sys === to && !f.path.length)) orderFleet(s, f, to);
  }
}
function answer(s: State, f: Fleet): number {
  if (f.worn > 0.7) return -1;
  const m = strengthMap(s, f.realm), foes = enemiesOf(s, f.realm);
  // Friends on guard within a jump of the trouble will join in.
  const help = (id: number) => s.fleets.reduce((n, o) => n + (o !== f && o.realm === f.realm && !o.rout && !o.path.length && jumps(s, o.sys, id) <= 1 ? fleetPower(s, o) : 0), 0);
  let best = -1, bv = -Infinity;
  for (const y of s.systems) {
    const d = jumps(s, f.post, y.id);
    if (d > GUARD) continue;
    // In peace they also clear out pirates who settled close by.
    const ours = y.owner === f.realm || allied(s, y.owner, f.realm) || (!foes.length && f.realm === s.player && !!s.havens?.some(h => h.sys === y.id));
    if (!ours) continue;
    const there = m.at.get(y.id) ?? 0, lost = y.occ > 0 && foes.includes(y.occ);
    if (!there && !lost) continue;
    if (there > (fleetPower(s, f) + help(y.id)) * 1.05) continue;
    const v = 10 - d - jumps(s, f.sys, y.id) + (there ? 3 : 0);
    if (v > bv) { bv = v; best = y.id; }
  }
  return best;
}

