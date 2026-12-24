// Trade between stations and ports. Goods take the easiest road, so whoever holds a crossing on
// it can let them pass, take a toll, or shut the road. The houses at both ends remember which.
// Land that is one realm, joined up lane by lane, is also a market of its own.

import { allied, clamp, crown, held, hostile, jumps, log, near, realmList, route, type Realm, type Route, type State, type Sys } from './core.ts';
import { gate } from './worlds.ts';

export const TOLLS = ['Open', 'Toll', 'Shut'];
/** Days between surveys of the lanes. */
export const SURVEY = 20;
const BLOCKED = 40;
/** Credits a day per point of road value. */
const ROAD = 0.07;

const market = (s: State, y: Sys) => y.owner > 0 && !y.occ && !s.realms[y.owner].reaver && (y.port > 0 || s.realms[y.owner].seat === y.id);
const treaty = (s: State, a: number, b: number) => !!s.deals?.some(d => d.kind === 'trade' && ((d.a === a && d.b === b) || (d.a === b && d.b === a)));
const friend = (s: State, a: number, b: number) => a === b || allied(s, a, b) || treaty(s, a, b);
/** What a treaty makes of every road between the two. */
export const TREATY = 1.4;

/** Does whoever holds this world control what passes through? */
export const controls = (y: Sys) => y.owner > 0 && !y.occ && (gate(y) || y.port > 0);

/** Look at every lane again: who trades with whom, along which road, and who is paid. */
export function survey(s: State): void {
  const t = s.trade, all = s.systems.filter(y => market(s, y)), lands = new Map<number, number>();
  for (const y of s.systems) if (y.owner > 0) lands.set(y.owner, (lands.get(y.owner) ?? 0) + 1);
  t.day = s.day; t.routes = []; t.pay = {}; t.toll = {}; t.grudge = {}; t.market = {};
  const size = (y: Sys) => (s.realms[y.owner].seat === y.id ? 0.9 + 0.05 * Math.min(14, lands.get(y.owner)!) : 0.3) + (y.port ? 0.4 + 0.1 * near(s, y.id).length : 0);
  const camped = new Map<number, number[]>();
  for (const f of s.fleets) if (!f.path.length && !f.rout) camped.set(f.sys, [...(camped.get(f.sys) ?? []), f.realm]);
  const add = (o: Record<string, number>, k: number | string, v: number) => { o[k] = (o[k] ?? 0) + v; };
  const done = new Set<string>(), closed = realmList(s).some(r => r.toll === 2);
  for (const a of all) {
    const want = all.filter(b => b !== a && jumps(s, a.id, b.id) >= 2 && jumps(s, a.id, b.id) <= 12 && !hostile(s, a.owner, b.owner))
      .map(b => ({ b, v: (size(a) + size(b)) * (0.5 + 0.1 * Math.min(6, jumps(s, a.id, b.id)) - 0.06 * Math.max(0, jumps(s, a.id, b.id) - 6)) })).sort((p, q) => q.v - p.v || p.b.id - q.b.id).slice(0, a.port ? 4 : 3);
    for (const { b, v } of want) {
      const key = a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`;
      if (done.has(key)) continue;
      done.add(key);
      const ends = [a.owner, b.owner];
      let strict = true;
      const cost = (id: number) => {
        const y = s.systems[id], o = y.owner;
        const foe = camped.get(id)?.filter(r => ends.some(e => hostile(s, r, e))) ?? [];
        // Traders pay Reavers off or go round them; an enemy fleet stops everything.
        if (foe.some(r => !s.realms[r].reaver)) return BLOCKED;
        if (foe.length) return 4;
        if (controls(y) && !ends.includes(o)) {
          if (ends.some(e => hostile(s, o, e))) return gate(y) ? BLOCKED : 4;
          if (strict && gate(y) && s.realms[o].toll === 2 && !ends.every(e => friend(s, o, e))) return BLOCKED;
          if (strict && s.realms[o].toll) return 1.6;
        }
        return 1;
      };
      const path = route(s, a.id, b.id, cost);
      if (!path) continue;
      const mid = path.slice(0, -1), stop = mid.find(id => cost(id) >= BLOCKED) ?? -1;
      const r: Route = { a: a.id, b: b.id, path: [a.id, ...path], pay: 0, cut: stop, tolls: [] };
      t.routes.push(r);
      if (stop >= 0) {
        // A shut gate is somebody's decision; an enemy fleet is just the war.
        const y = s.systems[stop], o = y.owner;
        if (o > 0 && s.realms[o].toll === 2 && gate(y)) for (const e of ends) if (!friend(s, o, e)) add(t.grudge, `${e}:${o}`, 9);
        continue;
      }
      // The long way round costs both ends, and they know who sent them on it.
      let left = v * ROAD * (treaty(s, a.owner, b.owner) ? TREATY : 1) * Math.min(1, (jumps(s, a.id, b.id) + 1) / path.length);
      if (closed) {
        strict = false;
        for (const id of route(s, a.id, b.id, cost)?.slice(0, -1) ?? []) {
          const y = s.systems[id], o = y.owner;
          if (o > 0 && s.realms[o].toll === 2 && gate(y) && !ends.includes(o) && !mid.includes(id)) for (const e of ends) if (!friend(s, o, e)) add(t.grudge, `${e}:${o}`, 5);
        }
      }
      for (const id of mid) {
        const y = s.systems[id], o = y.owner;
        if (!controls(y) || ends.includes(o) || r.tolls.includes(o)) continue;
        if (s.realms[o].toll && !ends.every(e => friend(s, o, e)) && r.tolls.length < 4) {
          const cutOf = v * ROAD * 0.16;
          left -= cutOf; r.tolls.push(o); add(t.toll, o, cutOf);
          for (const e of ends) if (!friend(s, o, e)) add(t.grudge, `${e}:${o}`, 2.5);
        } else if (!s.realms[o].toll && gate(y)) for (const e of ends) add(t.grudge, `${e}:${o}`, -1.5);
      }
      r.pay = left;
      add(t.pay, a.owner, left / 2); add(t.pay, b.owner, left / 2);
    }
  }
  for (const r of realmList(s)) t.market[r.id] = clamp(0.012 * (joined(s, r) - 6), 0, 0.36);
}
/** Worlds of this realm itself (lords included, vassals not) that hang together with its seat. */
export function joined(s: State, r: Realm): number {
  if (s.systems[r.seat]?.owner !== r.id) return 0;
  const seen = new Set([r.seat]), open = [r.seat];
  while (open.length) for (const n of near(s, open.pop()!)) if (!seen.has(n) && s.systems[n].owner === r.id && !s.systems[n].occ) { seen.add(n); open.push(n); }
  return seen.size;
}
/** Extra yield of every world from being one realm rather than many. */
export const tradeIncome = (s: State, r: number) => (s.trade.pay[r] ?? 0) + (s.trade.toll[r] ?? 0);
/** Roads that pass through this world, not counting those that end there. */
export const passing = (s: State, id: number) => s.trade.routes.filter(r => r.path.includes(id) && r.a !== id && r.b !== id);
/** What closing the gates to strangers would do right now: roads that would have to stop or go round. */
export const strangers = (s: State, r: number) => s.trade.routes.filter(x => x.path.some(id => { const y = s.systems[id]; return y.owner === r && gate(y); }) && [x.a, x.b].some(e => !friend(s, r, s.systems[e].owner)));

export function setToll(s: State, r: Realm, n: number): void {
  if (r.toll === n) return;
  r.toll = n;
  survey(s);
  if (r.id === s.player) log(s, 'world', n === 2 ? 'You shut your gates to strangers.' : n ? 'You take a toll from everyone who passes your gates and ports.' : 'Your lanes are open to all.', true);
}
/** Houses with a real grievance over a realm's gates. */
export const choked = (s: State, r: number, least = 8) => realmList(s).filter(x => x.id !== r && crown(s, x.id) !== crown(s, r) && (s.trade.grudge[`${x.id}:${r}`] ?? 0) >= least);
export const biggestMarket = (s: State, r: Realm) => `${Math.round((s.trade.market[r.id] ?? 0) * 100)}%`;
export const ownLand = (s: State, r: Realm) => held(s, r.id).length;
