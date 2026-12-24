// Order in your own house. Worlds taken by force stay angry for years, pirates settle where nobody
// looks, and people with a grudge take up arms. A garrison or a fleet nearby stops most of it
// before it starts; a governor who wants your chair is what makes a riot into an army.

import {
  COVER, WING_SIZE, YEAR, alive, chance, fleetPower, has, held, hostile, jumps, log, near, points, queueEvent, rnd, ruler, shipCount, under,
  type Fleet, type Haven, type Realm, type Rising, type State, type Sys,
} from './core.ts';
import { orderFleet } from './economy.ts';
import { buildWings, makeFleet } from './gen.ts';
import { loyalty, remember } from './people.ts';
import { give, secede } from './war.ts';
import { has as built } from './worlds.ts';
import { floorOf, isHead, bond, strangers } from './culture.ts';

// ---- Unrest ------------------------------------------------------------------------------------

/** What a world feels right after it changed hands: by force, by sale or as a gift. */
export const ANGER = { taken: 70, bought: 25, given: 12 };
/** Above this a world still counts as unsettled, and every one of them past the second slows all the others down. */
export const RESTLESS = 20;
export const restless = (s: State, r: number) => s.systems.filter(y => y.owner === r && stirred(s, y));
/** Angry about something that can still pass. What strangers feel about a foreign house does not count. */
const stirred = (s: State, y: Sys) => (y.unrest ?? 0) > RESTLESS && y.unrest! > floorOf(s, y) + 3;
/** Points of unrest that go away in ten days, and why. */
export function settling(s: State, y: Sys, crowd = restless(s, y.owner).length): { v: number; text: string }[] {
  const out = [{ v: 1, text: 'Time' }], gov = s.chars[y.lord], g = y.garr / 1200;
  if (y.garr > 150) out.push({ v: Math.min(0.5, g), text: 'Garrison' });
  if (built(y, 'barracks')) out.push({ v: 0.3, text: 'Barracks' });
  if (built(y, 'commons')) out.push({ v: 0.3, text: 'Commons' });
  if (built(y, 'watch')) out.push({ v: 0.4, text: 'Watch house' });
  if (s.fleets.some(f => f.sys === y.id && f.realm === y.owner && !f.path.length)) out.push({ v: 0.5, text: 'A fleet overhead' });
  if (alive(gov)) { const v = (gov.skills.steward - 4) * 0.08 + (has(gov, 'kind') ? 0.2 : has(gov, 'cruel') ? -0.3 : 0); if (v) out.push({ v, text: `Governor ${gov.name}` }); }
  if (y.troops) out.push({ v: Math.min(0.6, 0.2 * y.troops.n.reduce((a, b) => a + b, 0)), text: 'Regiments in the streets' });
  if (isHead(s, s.realms[y.owner]) && bond(s, y) === 2) out.push({ v: 0.3, text: 'You are the head of their people' });
  if (y.was && s.realms[y.was]?.alive && near(s, y.id).some(n => s.systems[n].owner === y.was)) out.push({ v: -0.3, text: 'Their old rulers live next door' });
  const all = out.reduce((n, x) => n + x.v, 0);
  if (crowd > 2) out.push({ v: -all * (1 - 1 / (1 + 0.14 * (crowd - 2))), text: `${crowd} restless worlds at once` });
  return out;
}
export const settleRate = (s: State, y: Sys, crowd?: number) => Math.max(0.15, settling(s, y, crowd).reduce((n, x) => n + x.v, 0));
/** Years until it is quiet, at today's pace. */
export const settleYears = (s: State, y: Sys) => (Math.max(0, (y.unrest ?? 0) - floorOf(s, y)) / settleRate(s, y)) * (10 / YEAR);

// ---- Rebels -------------------------------------------------------------------------------------

/** Days rebels need to take a world for good. */
export const HOLD_OUT = 90;
/** People alone find a few hulls. A governor behind them brings a guard. */
export const mob = (y: Sys) => 70 + 25 * y.rich + (y.unrest ?? 0) * 1.1;
const watched = (s: State, r: number, id: number, d: number) => s.fleets.some(f => f.realm === r && !f.rout && !f.levy && jumps(s, f.sys, id) <= d);
/** Strangers rise sooner than your own people. */
export const breaking = (s: State, y: Sys) => (strangers(s, y).length ? (bond(s, y) ? 35 : 28) : 40);
const watchers = (y: Sys) => y.garr + 120 * (y.troops?.n.reduce((a, b) => a + b, 0) ?? 0);
/** Is this world close to taking up arms? */
export const simmering = (s: State, y: Sys) => (y.unrest ?? 0) >= breaking(s, y) && watchers(y) < mob(y) * 0.8;
const pirates = (s: State): Realm | undefined => Object.values(s.realms).find(r => r.reaver);
const fleetOf = (s: State, id: number) => s.fleets.find(f => f.id === id && shipCount(f) >= 1);

function rise(s: State, r: Realm, y: Sys): void {
  const l = r.lords[y.lord], gov = s.chars[y.lord], backs = !!l && alive(gov) && !gov.heldBy && l.plot > 40 && loyalty(s, r, y.lord) < 0;
  if (!backs && (watched(s, r.id, y.id, 1) || (s.told.rising ?? 0) > s.day)) return;
  const p = pirates(s);
  if (!p) return;
  let pts = mob(y);
  if (backs) { pts += l.guard * 0.9; l.guard = 0; }
  const f = makeFleet(s, p.id, y.id, buildWings('swarm', Math.max(115, pts)), { name: `${y.name} Rebels` });
  (s.risings ??= []).push({ sys: y.id, fleet: f.id, lord: backs ? y.lord : 0, since: s.day, until: s.day + HOLD_OUT });
  s.told.rising = s.day + (1.2 + rnd(s)) * YEAR;
  log(s, 'war', backs ? `${y.name} rises against you, and ${gov.name}, its governor, leads the way with the whole guard.` : `Rebels seize ships at ${y.name}. Left alone, they will have the world in ${HOLD_OUT} days.`, true);
}
function risingTick(s: State, r: Realm): void {
  if (!s.risings?.length) return;
  s.risings = s.risings.filter(x => {
    const y = s.systems[x.sys], f = fleetOf(s, x.fleet), gov = s.chars[x.lord];
    if (y.owner !== r.id) { if (f) s.fleets = s.fleets.filter(q => q !== f); return false; }
    if (!f) {
      y.unrest = Math.max(0, (y.unrest ?? 0) - 25);
      log(s, 'realm', `The rising at ${y.name} is over.`, true);
      if (x.lord && alive(gov) && r.lords[x.lord]) { r.lords[x.lord].plot = 20; if (s.autopilot) remember(s, gov, ruler(s, r), 5, 'Let me keep my head', 5); else queueEvent(s, 'backer', { who: x.lord, sys: y.id }); }
      return false;
    }
    y.unrest = Math.min(100, Math.max(60, (y.unrest ?? 0) + 0.2)); y.pile = 0;
    if (s.day < x.until) return true;
    lose(s, r, y, f, x);
    return false;
  });
}
/** Nobody came. The world goes its own way. */
function lose(s: State, r: Realm, y: Sys, f: Fleet, x: Rising): void {
  const pts = points(f.ships), old = s.realms[y.was ?? 0];
  s.fleets = s.fleets.filter(q => q !== f);
  if (x.lord && r.lords[x.lord] && y.lord === x.lord) { r.lords[x.lord].guard += pts; if (secede(s, r, [x.lord])) return; }
  if (old?.alive && old.id !== r.id && !under(s, r.id).includes(old)) {
    give(s, y.id, old.id); y.unrest = 0;
    remember(s, ruler(s, old), ruler(s, r), 6, `${y.name} came home by itself`, 5);
    log(s, 'realm', `${y.name} throws your people out and goes back to ${old.name}.`, true);
    return;
  }
  give(s, y.id, 0); y.unrest = 0; y.garr = 0;
  const p = pirates(s);
  if (p) { const g = makeFleet(s, p.id, y.id, buildWings('swarm', Math.max(200, pts)), { name: `${y.name} Free Fleet` }); (s.havens ??= []).push({ sys: y.id, fleet: g.id, since: s.day }); }
  log(s, 'realm', `${y.name} throws your people out. It belongs to nobody now, and pirates are welcome there.`, true);
}

// ---- Pirate havens -------------------------------------------------------------------------------

/** How many can trouble a realm of this size at once. */
export const havenMax = (n: number) => Math.min(3, 1 + Math.floor(n / 14));
/** Credits a day a haven takes out of the trade around it. */
export function skim(s: State, h: Haven): number {
  const f = fleetOf(s, h.fleet);
  return f ? 0.2 + 0.04 * s.systems.filter(y => y.owner === s.player && jumps(s, y.id, h.sys) <= COVER).length + points(f.ships) / 1500 : 0;
}
export const bounty = (f: Fleet) => Math.round(35 + points(f.ships) * 0.12);
function havenTick(s: State, r: Realm): void {
  const mine = held(s, r.id), n = mine.length + under(s, r.id).length;
  s.havens = (s.havens ?? []).filter(h => {
    const f = fleetOf(s, h.fleet), y = s.systems[h.sys];
    if (f) { if (r.credits > 0) r.credits -= skim(s, h); return true; }
    const by = s.fleets.find(q => q.sys === h.sys && q.realm === r.id);
    if (by) { r.credits += 40; r.alloy += 30; r.renown += 4; log(s, 'war', `${by.name} clears out the pirates at ${y.name}. The lanes are safe again: 40 credits and 30 alloy in stolen goods.`, true); }
    s.told.haven = Math.max(s.told.haven ?? 0, s.day + (0.8 + rnd(s) * 0.8) * YEAR);
    return false;
  });
  const day = Math.floor(s.day);
  if (day % 30 !== 22) return;
  // Left alone they grow, up to a point.
  for (const h of s.havens) { const f = fleetOf(s, h.fleet), top = 320 + 10 * n; if (f && points(f.ships) < top) { const k = 1.05; f.ships = f.ships.map(v => v * k); f.wings = f.wings.map((w, c) => (w ? Math.max(w, Math.ceil(f.ships[c] / WING_SIZE[c] - 0.01)) : 0)); } }
  if (s.day < 76.5 * YEAR || (s.told.haven ?? 0) > s.day || s.havens.length >= havenMax(n) || !chance(s, 0.35)) return;
  const p = pirates(s);
  if (!p) return;
  const quiet = (y: Sys) => !watched(s, r.id, y.id, 1) && !s.fleets.some(f => f.sys === y.id) && !s.havens!.some(h => h.sys === y.id);
  const close = (y: Sys) => mine.reduce((d, q) => Math.min(d, jumps(s, q.id, y.id)), 99);
  let spots = s.systems.filter(y => !y.owner && y.id !== s.told.nest && close(y) <= 3 && quiet(y));
  // With no empty space left they hide in the belts of a world no fleet looks after.
  if (!spots.length) spots = mine.filter(y => y.id !== r.seat && !y.occ && y.bastion < 2 && quiet(y));
  if (!spots.length) return;
  const y = spots[Math.floor(rnd(s) * spots.length)], f = makeFleet(s, p.id, y.id, buildWings('swarm', 170 + Math.min(300, 7 * n) + rnd(s) * 60), { name: `${y.name} Pirates` });
  s.havens.push({ sys: y.id, fleet: f.id, since: s.day });
  s.told.haven = s.day + (1.2 + rnd(s)) * YEAR;
  log(s, 'war', `Pirates have made a home at ${y.name}. They live off your trade, and grow while they do.`, true);
}

// ---- One click: somebody deal with it ----------------------------------------------------------------

/** The nearest fleet of yours that can win there, and is not needed more elsewhere. */
export function fitFleet(s: State, sys: number): Fleet | undefined {
  const foe = s.fleets.filter(f => f.sys === sys && !f.path.length && hostile(s, f.realm, s.player)).reduce((n, f) => n + fleetPower(s, f), 0);
  const list = s.fleets.filter(f => f.realm === s.player && !f.levy && !f.rout && !f.errand && f.worn < 0.7 && fleetPower(s, f) > foe * 1.25);
  const v = (f: Fleet) => jumps(s, f.sys, sys) + (f.path.length ? 3 : 0) + points(f.ships) / 1500;
  return list.sort((a, b) => v(a) - v(b))[0];
}
export function sendBlock(s: State, sys: number): string {
  if (s.fleets.some(f => f.realm === s.player && f.errand?.to === sys)) return 'A fleet is on its way';
  return fitFleet(s, sys) ? '' : 'No rested fleet is strong enough';
}
export function sendFleet(s: State, sys: number): Fleet | null {
  const f = sendBlock(s, sys) ? undefined : fitFleet(s, sys);
  if (!f) return null;
  const back = f.post >= 0 ? f.post : f.path.length ? f.path[f.path.length - 1] : f.sys;
  if (!orderFleet(s, f, sys)) return null;
  f.errand = { to: sys, back };
  return f;
}
/** Fleets on an errand go home when the job is done. */
function errandTick(s: State): void {
  for (const f of s.fleets) {
    if (!f.errand) continue;
    const { to, back } = f.errand;
    if (f.rout) { delete f.errand; continue; }
    if (f.sys === to && !f.path.length) { if (!s.fleets.some(o => o.sys === to && !o.path.length && hostile(s, o.realm, f.realm))) { delete f.errand; orderFleet(s, f, back); } continue; }
    if (f.path[f.path.length - 1] !== to) delete f.errand;
  }
}

export function orderTick(s: State): void {
  const day = Math.floor(s.day), r = s.realms[s.player];
  if (day % 10 === 6) {
    const crowd = new Map<number, number>();
    for (const y of s.systems) if (stirred(s, y)) crowd.set(y.owner, (crowd.get(y.owner) ?? 0) + 1);
    for (const y of s.systems) {
      if (y.owner <= 0) { delete y.unrest; continue; }
      if (y.occ || y.land || s.risings?.some(x => x.sys === y.id)) continue;
      // It sinks to what these people feel about your house anyway, and creeps back up to it.
      const low = floorOf(s, y), u = y.unrest ?? 0;
      y.unrest = u > low ? Math.max(low, u - settleRate(s, y, crowd.get(y.owner) ?? 0)) : Math.min(low, u + 1);
      if (y.unrest < 0.05) delete y.unrest;
    }
  }
  if (!r?.alive) return;
  errandTick(s);
  risingTick(s, r);
  havenTick(s, r);
  if (day % 30 === 16 && s.day > 76 * YEAR) for (const y of held(s, r.id)) {
    if (y.occ || y.siege || y.id === r.seat || !simmering(s, y) || s.risings?.some(x => x.sys === y.id)) continue;
    if (chance(s, 0.07 + Math.max(0, (y.unrest ?? 0) - 40) / 500 + (bond(s, y) ? 0 : 0.03))) { rise(s, r, y); break; }
  }
}
/** Worlds that could rise, worst first, and what would stop it. */
export const boiling = (s: State) => held(s, s.player).filter(y => !y.occ && simmering(s, y) && !watched(s, s.player, y.id, 1)).sort((a, b) => (b.unrest ?? 0) - (a.unrest ?? 0));
