// What the other houses want and do: building, wars, fleets, lords' plots,
// the League, small houses kneeling, successions, and far gates.

import {
  YEAR, adult, age, alive, allied, chance, clamp, creditCost, alloyCost, direct, enemiesOf, fleetPower, fullName, grip, has, held, hostile, log, near, neighbours, points, queueEvent, realmList, realmPower, rnd, route, ruler, shipCount, supplyFrac, WING_COST, WING_SIZE, warBetween, warsOf,
  type Char, type Fleet, type Goal, type Realm, type State, type War,
} from './core.ts';
import { BASTION, DEPOT, HAULER, WORKS, depotFor, haulersNeeded, jumps, orderFleet, queueWing, trade } from './economy.ts';
import { bestCommander, openSector, wantedClass } from './gen.ts';
import {
  children, court, family, heirs, inLaw, inherit, loyalty, makeChar, newMinorDyn, opinion, remember, setDeathHooks, sum,
} from './people.ts';
import { doneMods } from './station.ts';
import {
  canKneel, favour, hostage, kneel, makePeace, noTerms, peaceReasons, raiseLevy, release, secede, startWar, termCost, wardFrom,
  type Terms,
} from './war.ts';

const auto = (s: State, r: Realm) => r.id !== s.player || s.autopilot;

// ---- Monthly: building ----------------------------------------------------------

function build(s: State, r: Realm): void {
  // Never sit on full stores with an empty purse, or the other way round.
  while (r.credits < 60 && r.alloy > 120 && !trade(s, r, 'alloy', false));
  while (r.credits > 260 && r.alloy < 120 && !trade(s, r, 'alloy', true));
  const mine = direct(s, r.id), war = enemiesOf(s, r.id).length > 0;
  const want = Math.ceil(haulersNeeded(s, r)) + 2;
  while (r.haulers < want && r.haulers < 14 && r.alloy > HAULER.alloy + 10 && r.credits > HAULER.credits + 10) {
    r.haulers++; r.alloy -= HAULER.alloy; r.credits -= HAULER.credits;
  }
  let pts = r.queue.reduce((n, q) => n + WING_COST[q.cls], 0);
  for (const f of s.fleets) if (f.realm === r.id && !f.levy) f.wings.forEach((n, c) => { pts += n * (WING_COST[c] || 0); });
  const cap = (450 + 230 * mine.length + 80 * (held(s, r.id).length - mine.length)) * (war ? 1.35 : 1);
  for (let i = 0; i < 3 && pts < cap && r.queue.length < 4; i++) {
    const wings = new Array(10).fill(0);
    for (const f of s.fleets) if (f.realm === r.id) f.wings.forEach((n, c) => { wings[c] += n; });
    for (const q of r.queue) wings[q.cls]++;
    const c = wantedClass(r.doctrine, wings, Math.max(110, cap - pts));
    if (r.alloy < alloyCost(c) + 10 || r.credits < creditCost(c) + 15 || queueWing(s, r, c)) break;
    pts += WING_COST[c];
  }
  if (r.alloy > 85 && r.credits > WORKS.credits + 30) {
    const y = mine.filter(q => q.works < WORKS.max && !q.occ).sort((a, b) => a.works - b.works || b.rich - a.rich)[0];
    if (y) { y.works++; r.alloy -= WORKS.alloy; r.credits -= WORKS.credits; }
  }
  if (r.alloy > 110) {
    const edge = mine.filter(y => y.id !== r.seat && near(s, y.id).some(n => s.systems[n].owner > 0 && s.systems[n].owner !== r.id));
    const y = edge.find(q => q.depot < 0);
    if (y && !mine.some(q => q.depot >= 0 && jumps(s, q.id, y.id) < 2)) { y.depot = 0; r.alloy -= DEPOT.alloy; r.credits -= DEPOT.credits; }
    else if (ruler(s, r).motive === 'safety' || r.alloy > 200) {
      const b = (edge.length ? edge : mine).find(q => q.bastion < BASTION.max);
      if (b) { b.bastion++; r.alloy -= BASTION.alloy; r.credits -= BASTION.credits; }
    }
  }
}

// ---- Lords ------------------------------------------------------------------------

/** Who could hold land, best first. */
export function lordCandidates(s: State, r: Realm): Char[] {
  const score = (c: Char) => (c.dyn === r.dyn ? 20 : 0) + opinion(s, c, ruler(s, r)) * 0.4 + c.skills.steward * 2 - s.systems.filter(y => y.lord === c.id).length * 16;
  return court(s, r.id).filter(c => adult(s, c) && !c.heldBy && c.id !== r.ruler && s.chars[r.ruler].spouse !== c.id && age(s, c) < 70
    && !(r.id === s.player && s.fleets.some(f => f.cmd === c.id && !f.levy))).sort((a, b) => score(b) - score(a));
}
export function grant(s: State, r: Realm, sys: number, id: number): void {
  const y = s.systems[sys], c = s.chars[id];
  const old = y.lord;
  y.lord = id;
  if (old && old !== id) {
    remember(s, s.chars[old], ruler(s, r), -30, `Took ${y.name} from me`, 12);
    if (!s.systems.some(q => q.lord === old)) delete r.lords[old];
  }
  r.lords[id] ??= { guard: 60, tax: 1, plot: 0, asked: 0 };
  remember(s, c, ruler(s, r), 18, `Gave me ${y.name}`, 12);
  y.pile = 0;
}
export function revoke(s: State, r: Realm, sys: number): void {
  const y = s.systems[sys], c = s.chars[y.lord];
  y.lord = 0;
  if (!c) return;
  remember(s, c, ruler(s, r), -40, `Took ${y.name} from me`, 15);
  for (const id in r.lords) if (Number(id) !== c.id) remember(s, s.chars[id], ruler(s, r), -8, `Took land from ${c.name}`, 6);
  const l = r.lords[c.id];
  if (l) l.plot += 30;
  if (!s.systems.some(q => q.lord === c.id)) delete r.lords[c.id];
}

function delegate(s: State, r: Realm): void {
  for (let i = 0; i < 6 && direct(s, r.id).length > grip(s, r); i++) {
    const y = direct(s, r.id).filter(q => q.id !== r.seat).sort((a, b) => jumps(s, r.seat, b.id) - jumps(s, r.seat, a.id))[0];
    if (!y) return;
    const c = lordCandidates(s, r)[0] ?? makeChar(s, { dyn: newMinorDyn(s), realm: r.id, years: 32 });
    grant(s, r, y.id, c.id);
  }
}

/** The thing that would most settle an unhappy lord. */
export function lordWish(s: State, r: Realm, id: number): 'tax' | 'council' | 'land' | 'gift' {
  const c = s.chars[id], l = r.lords[id];
  if (l.tax === 2 || (l.tax === 1 && has(c, 'greedy'))) return 'tax';
  if (!c.council && (has(c, 'ambitious') || has(c, 'proud') || c.skills.charm + c.skills.guile > 11)) return 'council';
  if (l.tax === 1) return 'tax';
  return c.council ? 'gift' : 'council';
}
export function satisfy(s: State, r: Realm, id: number, wish: string): void {
  const c = s.chars[id], l = r.lords[id];
  if (wish === 'tax') l.tax = Math.max(0, l.tax - 1);
  if (wish === 'council') c.council = true;
  if (wish === 'gift') r.credits -= 80;
  remember(s, c, ruler(s, r), 20, 'Listened when I spoke up', 8);
  l.plot = Math.min(l.plot, 10);
  l.asked = s.day;
}
export function rebels(s: State, r: Realm, lead: number): number[] {
  const others = Object.keys(r.lords).map(Number).filter(id => id !== lead && (loyalty(s, r, id) < 0 || r.lords[id].plot > 45));
  return [lead, ...others];
}

function plots(s: State, r: Realm): void {
  const watch = r.id === s.player ? 1 / (1 + 0.35 * doneMods(s, 'guard')) : 1;
  for (const key in r.lords) {
    const id = Number(key), l = r.lords[id], c = s.chars[id];
    if (!alive(c) || !l) continue;
    if (c.heldBy) continue;
    const v = loyalty(s, r, id);
    const mult = (has(c, 'sly') ? 1.3 : 1) * (has(c, 'honest') ? 0.7 : 1) * (has(c, 'ambitious') ? 1.3 : 1);
    l.plot = clamp(l.plot + (v < 0 ? (3 + -v / 6) * mult * watch : -7), 0, 100);
    if (l.plot < 100) continue;
    const gang = rebels(s, r, id);
    let guard = 0;
    for (const g of gang) guard += r.lords[g].guard;
    // No point rising alone against a rested giant.
    let field = 0;
    for (const f of s.fleets) if (f.realm === r.id && !gang.includes(f.levy)) field += points(f.ships);
    if (guard < field * 0.22 && !enemiesOf(s, r.id).length && !has(c, 'bold')) { l.plot = 88; continue; }
    if (auto(s, r)) {
      const boss = ruler(s, r);
      const soft = 0.3 + (has(boss, 'kind') ? 0.15 : 0) + (has(boss, 'craven') ? 0.2 : 0) - (has(boss, 'proud') ? 0.15 : 0) - (gang.length > 2 ? 0.15 : 0);
      if (s.day - l.asked > 4 * YEAR && chance(s, soft)) satisfy(s, r, id, lordWish(s, r, id));
      else secede(s, r, gang);
    } else if (s.day - l.asked < 2 * YEAR && l.asked) secede(s, r, gang);
    else if (!s.events.some(e => e.kind === 'demand')) { l.asked = s.day; l.plot = 70; queueEvent(s, 'demand', { who: id, wish: lordWish(s, r, id) }); }
    return;
  }
}

// ---- Succession -------------------------------------------------------------------

export function installHooks(): void {
  setDeathHooks((s, dead) => {
    const r = s.realms[dead.realm];
    let next: Char | undefined = heirs(s, r).find(c => c.realm === r.id) ?? heirs(s, r)[0];
    if (!next) {
      // No blood left: the strongest hand at court takes the chair and the name.
      next = court(s, r.id).filter(c => adult(s, c) && !c.heldBy).sort((a, b) => b.skills.charm + b.skills.steward - a.skills.charm - a.skills.steward)[0]
        ?? makeChar(s, { dyn: r.dyn, realm: r.id, years: 28 });
      next.dyn = r.dyn;
      log(s, 'family', `With no heir left, ${next.name} is adopted into ${r.name} and takes the chair.`, r.id === s.player);
    }
    if (next.realm !== r.id) {
      const old = s.realms[next.realm];
      if (old?.lords[next.id]) { for (const y of s.systems) if (y.lord === next.id) y.lord = 0; delete old.lords[next.id]; }
      next.realm = r.id;
    }
    if (r.lords[next.id]) { for (const y of s.systems) if (y.lord === next.id) y.lord = 0; delete r.lords[next.id]; }
    if (next.heldBy && next.ward) release(s, next);
    r.ruler = next.id;
    const was = r.heir;
    r.heir = 0;
    r.reign = s.day;
    next.council = false;
    inherit(s, dead, next);
    // Everyone re-reads the room.
    const eldest = children(s, dead).filter(c => !c.died && adult(s, c)).sort((a, b) => a.born - b.born)[0];
    for (const c of family(s, r.dyn)) {
      if (c.id === next.id || !adult(s, c) || c.realm !== r.id) continue;
      if (eldest?.id === c.id && was === next.id) remember(s, c, next, -30, 'Was named over me', 20);
      else if (has(c, 'ambitious')) remember(s, c, next, -14, 'Sits in the chair I wanted', 12);
    }
    const weak = !adult(s, next) || next.skills.charm + next.skills.steward < 9;
    for (const id in r.lords) { inherit(s, dead, s.chars[id]); r.lords[id].plot = clamp(r.lords[id].plot + (weak ? 32 : 14), 0, 95); }
    // Pacts are between people.
    for (const p of s.pacts.slice()) {
      if (!p.includes(r.id)) continue;
      const o = s.realms[p[0] === r.id ? p[1] : p[0]];
      if (opinion(s, ruler(s, o), next) < 25) {
        s.pacts = s.pacts.filter(x => x !== p);
        if (o.id === s.player || r.id === s.player) log(s, 'world', `The pact between ${r.name} and ${o.name} dies with ${dead.name}.`, true);
      }
    }
    log(s, 'realm', `${fullName(s, next)}, ${age(s, next)}, takes the chair of ${r.name}.`, r.id === s.player);
    if (r.id === s.player && !s.autopilot) queueEvent(s, 'succession', { dead: dead.id, next: next.id });
    else if (!s.autopilot && neighbours(s, s.player).includes(r.id) && s.told.nemesis === r.id) queueEvent(s, 'newRival', { realm: r.id, next: next.id });
  }, (s, dead) => {
    const r = s.realms[dead.realm], l = r.lords[dead.id];
    const kin = children(s, dead).filter(c => !c.died && c.realm === r.id && !c.heldBy && c.id !== r.ruler).sort((a, b) => a.born - b.born)[0]
      ?? family(s, dead.dyn).find(c => c.realm === r.id && c.id !== r.ruler && !c.heldBy && !r.lords[c.id]);
    delete r.lords[dead.id];
    for (const y of s.systems) if (y.lord === dead.id) y.lord = kin?.id ?? 0;
    for (const f of s.fleets) if (f.levy === dead.id) f.levy = kin?.id ?? 0;
    if (kin) {
      const had = r.lords[kin.id];
      r.lords[kin.id] = { guard: l.guard + (had?.guard ?? 0), tax: l.tax, plot: Math.max(20, l.plot * 0.6), asked: 0 };
      inherit(s, dead, kin);
    }
  });
}

// ---- War and peace choices -----------------------------------------------------------

export function warGoal(s: State, r: number, n: number): Goal {
  const mine = realmPower(s, r), theirs = realmPower(s, n);
  if (held(s, n).length <= 2 && mine > 2.2 * theirs) return { kind: 'fealty' };
  let best = -1, bv = -Infinity;
  for (const y of held(s, n)) {
    if (y.id === s.realms[n].seat) continue;
    const v = y.rich * 2 + y.works + (y.kind === 'trade' ? 2 : 0) - Math.min(9, jumps(s, s.realms[r].seat, y.id)) * 1.5;
    if (v > bv) { bv = v; best = y.id; }
  }
  return best < 0 ? { kind: 'fealty' } : { kind: 'claim', sys: best };
}

export function warWish(s: State, r: Realm, n: Realm): number {
  const a = ruler(s, r), b = ruler(s, n);
  if (allied(s, r.id, n.id) || hostage(s, r.id, n.id) || warBetween(s, r.id, n.id)) return -99;
  let side = realmPower(s, n.id);
  for (const o of realmList(s)) if (o.id !== n.id && allied(s, o.id, n.id)) side += realmPower(s, o.id) * 0.5;
  const ratio = realmPower(s, r.id) / Math.max(200, side);
  let w = clamp((ratio - 1) * 2, -4, 2.2) - opinion(s, a, b) / 24;
  if (a.motive === 'vengeance' && a.mem.some(m => m.dyn === b.dyn && m.v < -20)) w += 1.6;
  if (a.motive === 'crown') w += 0.9;
  if (a.motive === 'glory') w += ratio > 0.7 && ratio < 1.6 ? 1.2 : -0.4;
  if (a.motive === 'wealth') w += held(s, n.id).some(y => y.kind === 'trade' && y.id !== n.seat) ? 0.9 : 0;
  if (a.motive === 'safety') w -= 1.2;
  if (a.motive === 'legacy') w -= 0.7;
  w += (has(a, 'bold') ? 0.6 : 0) - (has(a, 'craven') ? 1 : 0) + (has(a, 'ambitious') ? 0.4 : 0) - (has(a, 'content') ? 0.7 : 0);
  // Long peace breeds restless captains and heirs with something to prove.
  w += Math.min(6, Math.max(0, (s.day - r.lastWar) / YEAR - 3) * 0.17);
  // A house stripped to its station has nothing left worth a war.
  if (n.id === s.player && held(s, n.id).length === 1) w -= 4;
  w -= r.weary / 22 + warsOf(s, r.id).length * 3;
  if (warsOf(s, n.id).length) w += 0.6;
  if (r.food + r.fuel < 60) w -= 1;
  const fit = s.fleets.filter(f => f.realm === r.id && !f.levy);
  if (!fit.length || fit.some(f => f.rout)) w -= 2;
  return w;
}

/** What still holds two houses together: a shared enemy, a marriage, a League, or real affection. */
export function pactReason(s: State, a: Realm, b: Realm): boolean {
  if (enemiesOf(s, a.id).some(e => enemiesOf(s, b.id).includes(e))) return true;
  if (s.league && s.league.members.includes(a.id) && s.league.members.includes(b.id)) return true;
  if (inLaw(s, ruler(s, a), ruler(s, b))) return true;
  // Liking alone holds only while somebody remembers what the pact was for.
  if (s.day - Math.max(a.lastWar, b.lastWar) > 10 * YEAR) return false;
  return opinion(s, ruler(s, a), ruler(s, b)) > 48 && opinion(s, ruler(s, b), ruler(s, a)) > 48;
}
function foreign(s: State, r: Realm): void {
  const boss = ruler(s, r);
  if (!adult(s, boss)) return;
  for (const p of s.pacts.slice()) {
    if (p[0] !== r.id && p[1] !== r.id) continue;
    const o = s.realms[p[0] === r.id ? p[1] : p[0]];
    if ((o.id === s.player && !s.autopilot) || pactReason(s, r, o) || !chance(s, 0.03)) continue;
    s.pacts = s.pacts.filter(x => x !== p);
    log(s, 'world', `${r.name} and ${o.name} let their pact lapse.`);
  }
  const near2 = neighbours(s, r.id).map(id => s.realms[id]).filter(n => n?.alive);
  // Friends: a common threat or real liking.
  for (const n of near2) {
    if (allied(s, r.id, n.id) || warBetween(s, r.id, n.id) || s.pacts.filter(p => p.includes(r.id)).length >= 2) continue;
    const why = pactReason(s, r, n);
    if (n.id === s.player && !s.autopilot) {
      if (opinion(s, boss, ruler(s, n)) > 35 && chance(s, 0.05) && !s.events.length) queueEvent(s, 'pactOffer', { realm: r.id });
      continue;
    }
    if (why && opinion(s, boss, ruler(s, n)) > 22 && opinion(s, ruler(s, n), boss) > 22 && chance(s, 0.12)) {
      s.pacts.push([r.id, n.id]);
      log(s, 'world', `${r.name} and ${n.name} swear a pact.`);
    }
  }
  if (r.weary > 45 || warsOf(s, r.id).length > 1) return;
  let best: Realm | null = null, bv = 1.7;
  for (const n of near2) {
    if (n.id === s.player && s.day < 77 * YEAR) continue;
    const v = warWish(s, r, n) + rnd(s) * 0.8;
    if (v > bv) { bv = v; best = n; }
  }
  if (best && chance(s, 0.22)) declare(s, r.id, best.id);
}
export function declare(s: State, r: number, n: number, goal = warGoal(s, r, n)): War | null {
  const w = startWar(s, r, n, goal);
  if (!w) return null;
  for (const id of [r, n]) if (auto(s, s.realms[id])) callBanners(s, s.realms[id]);
  return w;
}
export function callBanners(s: State, r: Realm): number {
  let n = 0;
  for (const id in r.lords) if (loyalty(s, r, Number(id)) > 0 && raiseLevy(s, r, Number(id))) n++;
  return n;
}

/** What an AI winner asks for: the most the loser will still sign. */
export function pickTerms(s: State, w: War, winner: number, loser: number): Terms | null {
  const t = noTerms(), l = s.realms[loser];
  const ok = () => sum(peaceReasons(s, w, winner, loser, t)) >= 0;
  if (!ok()) return null;
  if (l.id !== s.player) {
    if (canKneel(s, winner, loser) && (w.goal.kind === 'fealty' || held(s, loser).length <= 2) && w.goal.kind !== 'league') { t.kneel = true; if (ok()) return t; t.kneel = false; }
  }
  const mates = favour(w, winner) >= 0 ? (w.att.includes(winner) ? w.att : w.def) : [winner];
  const want = s.systems.filter(y => y.owner === loser && y.id !== l.seat && (mates.includes(y.occ) || (w.goal.kind === 'claim' && w.goal.sys === y.id && w.att[0] === winner)))
    .sort((a, b) => (w.goal.kind === 'claim' && w.goal.sys === b.id ? 1 : 0) - (w.goal.kind === 'claim' && w.goal.sys === a.id ? 1 : 0) || b.rich - a.rich);
  for (const y of want) { t.systems.push(y.id); if (!ok()) t.systems.pop(); }
  for (const k of ['ward', 'tribute', 'gold'] as const) {
    if (k === 'ward' && !wardFrom(s, l)) continue;
    t[k] = true;
    if (!ok()) t[k] = false;
  }
  return t;
}

function peaceTalks(s: State): void {
  for (const w of s.wars.slice()) {
    if (!s.wars.includes(w)) continue;
    const a = w.att[0], d = w.def[0];
    const winner = w.score >= 0 ? a : d, loser = w.score >= 0 ? d : a;
    const f = Math.abs(w.score), years = (s.day - w.start) / YEAR;
    const wr = s.realms[winner], lr = s.realms[loser];
    const tired = wr.weary + lr.weary > 95 || years > 4;
    const ripe = f >= 32 + (ruler(s, wr).motive === 'crown' ? 12 : 0) - wr.weary * 0.25 - years * 5;
    if (!ripe && !tired) continue;
    if (s.day - w.start < 40) continue;
    const human = !s.autopilot && (winner === s.player || loser === s.player);
    if (human) {
      const key = `talk${w.id}`;
      if ((s.told[key] ?? 0) > s.day || s.events.some(e => e.kind === 'peace' || e.kind === 'terms')) continue;
      if (winner === s.player) {
        // They come to you, once they would accept at least something.
        if (sum(peaceReasons(s, w, winner, loser, noTerms())) >= 12) { s.told[key] = s.day + 90; queueEvent(s, 'peace', { war: w.id, realm: loser }); }
      } else if (f > 20) {
        const t = playerTerms(s, w, winner);
        s.told[key] = s.day + 90;
        queueEvent(s, 'terms', { war: w.id, realm: winner, terms: JSON.stringify(t) });
      } else if (tired) { s.told[key] = s.day + 90; queueEvent(s, 'terms', { war: w.id, realm: winner, terms: JSON.stringify(noTerms()) }); }
      continue;
    }
    if (tired && f < 25) { makePeace(s, w, winner, loser, noTerms()); continue; }
    const t = pickTerms(s, w, winner, loser);
    if (t && (termCost(s, w, t) > 8 || tired || f > 60)) makePeace(s, w, winner, loser, t);
  }
}
/** Terms put to the player: worth about what the war has earned, never the home station. */
function playerTerms(s: State, w: War, winner: number): Terms {
  const t = noTerms(), r = s.realms[s.player];
  const room = favour(w, winner) + 4;
  const want = s.systems.filter(y => y.owner === s.player && y.id !== r.seat && (y.occ || (w.goal.kind === 'claim' && w.goal.sys === y.id)))
    .sort((a, b) => (w.goal.kind === 'claim' && w.goal.sys === b.id ? 1 : 0) - (w.goal.kind === 'claim' && w.goal.sys === a.id ? 1 : 0));
  for (const y of want) { t.systems.push(y.id); if (termCost(s, w, t) > room) t.systems.pop(); }
  for (const k of ['gold', 'tribute', 'ward'] as const) {
    if (k === 'ward' && !wardFrom(s, r)) continue;
    t[k] = true;
    if (termCost(s, w, t) > room) t[k] = false;
  }
  return t;
}

// ---- Fleets ---------------------------------------------------------------------------

const foesAt = (s: State, r: number, sys: number) => {
  let p = 0;
  for (const f of s.fleets) if (f.sys === sys && !f.rout && hostile(s, f.realm, r)) p += fleetPower(s, f);
  return p;
};

export function fleetAI(s: State, r: Realm): void {
  const list = s.fleets.filter(f => f.realm === r.id && !f.rout && (auto(s, r) || f.auto));
  if (!list.length) return;
  const foes = enemiesOf(s, r.id);
  if (!foes.length) {
    // Everyone home, one fleet out to claim empty space within reach.
    const main = list.filter(f => !f.levy).sort((a, b) => points(b.ships) - points(a.ships))[0];
    if (main && auto(s, r) && direct(s, r.id).length <= grip(s, r) + 1 && ready(s, main)) {
      const open = s.systems.filter(y => !y.owner && !(y.id === s.told.nest && (s.told.nestHold ?? 0) > s.day) && near(s, y.id).some(n => s.systems[n].owner === r.id) && fleetPower(s, main) > 1.35 * foesAt(s, r.id, y.id));
      const y = open.sort((a, b) => b.rich - a.rich || jumps(s, main.sys, a.id) - jumps(s, main.sys, b.id))[0];
      if (y) { if (main.sys !== y.id || main.path.length) go(s, main, y.id); for (const f of list) if (f !== main) go(s, f, r.seat); return; }
    }
    for (const f of list) go(s, f, r.seat);
    merge(s, r);
    return;
  }
  const fit = list.filter(f => ready(s, f));
  for (const f of list) if (!fit.includes(f)) go(s, f, base(s, r, f));
  if (!fit.length) return;
  const total = fit.reduce((n, f) => n + fleetPower(s, f), 0);
  const wars = warsOf(s, r.id);
  const lead = fit.sort((a, b) => points(b.ships) - points(a.ships))[0];
  let best = -1, bv = -Infinity;
  for (const y of s.systems) {
    const there = foesAt(s, r.id, y.id);
    const mineLost = y.owner === r.id && (y.occ > 0 || y.siege > 0 || there > 0);
    const target = foes.includes(y.owner) && y.occ !== r.id && !(y.occ && !hostile(s, y.occ, r.id));
    if (!mineLost && !target && !there) continue;
    if (there > total * (mineLost ? 1.15 : 0.95)) continue;
    const goal = wars.some(w => w.goal.kind === 'claim' && w.goal.sys === y.id);
    const d = route(s, lead.path[0] ?? lead.sys, y.id)?.length ?? 99;
    const supplyLine = Math.min(6, jumps(s, r.seat, y.id));
    let v = (mineLost ? 9 : 4) + (goal ? 6 : 0) + (y.id === r.seat && there ? 12 : 0) + y.rich - d * 1.8 - supplyLine * 0.6 - y.bastion * 1.2;
    if (there) v += 3 * clamp(total / there - 1, 0, 1);
    if (foes.includes(y.owner) && s.realms[y.owner].seat === y.id) v += total > 2 * realmPower(s, y.owner) ? 3 : -4;
    if (lead.sys === y.id && y.siege > 0) v += 5;
    if (v > bv) { bv = v; best = y.id; }
  }
  // Nothing we can win: stand on the home station and refit.
  for (const f of fit) go(s, f, best >= 0 ? best : r.seat);
}
const ready = (s: State, f: Fleet) => {
  let full = 0;
  f.wings.forEach((n, c) => { full += n * (WING_SIZE[c] ? WING_COST[c] : 0); });
  const here = depotFor(s, f) || f.sys === s.realms[f.realm].seat;
  const hurt = points(f.ships) < full * (f.levy ? 0.3 : here ? 0.8 : 0.5);
  return !hurt && supplyFrac(f) > (here ? 0.6 : 0.22) && shipCount(f) > 0;
};
function base(s: State, r: Realm, f: Fleet): number {
  let best = r.seat, bd = jumps(s, f.sys, r.seat);
  for (const y of s.systems) if (y.owner === r.id && y.depot > 20 && !y.occ) { const d = jumps(s, f.sys, y.id); if (d < bd - 1) { bd = d; best = y.id; } }
  return best;
}
function go(s: State, f: Fleet, to: number): void {
  const end = f.path.length ? f.path[f.path.length - 1] : f.sys;
  if (end !== to) orderFleet(s, f, to);
}
function merge(s: State, r: Realm): void {
  const home = s.fleets.filter(f => f.realm === r.id && !f.levy && !f.path.length && f.sys === r.seat);
  if (home.length < 3 && !(home.length === 2 && points(home[1].ships) < 400)) return;
  joinFleets(s, home[0], home[home.length - 1]);
}
export function joinFleets(s: State, a: Fleet, b: Fleet): void {
  a.wings = a.wings.map((n, c) => n + b.wings[c]);
  a.ships = a.ships.map((n, c) => n + b.ships[c]);
  a.supply += b.supply;
  if (!s.chars[a.cmd]) a.cmd = b.cmd;
  for (const p of s.station.people) if (p.fleet === b.id) p.fleet = a.id;
  s.fleets = s.fleets.filter(f => f !== b);
}

// ---- The League, fealty, far gates -------------------------------------------------------

export const share = (s: State, r: number) => held(s, r).length / Math.max(1, s.systems.filter(y => y.owner > 0).length);

function league(s: State): void {
  const all = realmList(s);
  const top = all.slice().sort((a, b) => held(s, b.id).length - held(s, a.id).length)[0];
  if (s.league) {
    const L = s.league, t = s.realms[L.target];
    L.members = L.members.filter(m => s.realms[m]?.alive && !allied(s, m, L.target));
    if (!t?.alive || L.members.length < 2 || share(s, L.target) < 0.24) {
      if (!s.wars.some(w => w.goal.kind === 'league')) { log(s, 'world', `The League against ${t.name} comes apart.`, true); s.league = null; s.told.league = s.day + 3 * YEAR; }
      return;
    }
    if (!L.members.includes(L.leader)) L.leader = L.members[0];
    if (s.wars.some(w => w.goal.kind === 'league')) return;
    if (L.leader === s.player && !s.autopilot) return;
    const force = L.members.reduce((n, m) => n + realmPower(s, m), 0);
    if (s.day - L.since > 60 && force > 0.85 * realmPower(s, L.target) && s.realms[L.leader].weary < 40 && !hostage(s, L.leader, L.target)
      && !warBetween(s, L.leader, L.target) && chance(s, 0.3)) declare(s, L.leader, L.target, { kind: 'league' });
    return;
  }
  if (all.length < 4 || share(s, top.id) < 0.34 || (s.told.league ?? 0) > s.day) return;
  const next = realmPower(s, all.filter(r => r !== top).sort((a, b) => realmPower(s, b.id) - realmPower(s, a.id))[0].id);
  if (realmPower(s, top.id) < next * 1.15) return;
  const boss = ruler(s, top);
  const afraid = all.filter(r => r !== top && !allied(s, r.id, top.id) && !hostage(s, r.id, top.id) && (r.id !== s.player || s.autopilot) && opinion(s, ruler(s, r), boss) < 25);
  if (afraid.length < 2) return;
  const lead = afraid.sort((a, b) => ruler(s, b).skills.guile * 3 - opinion(s, ruler(s, b), boss) - (ruler(s, a).skills.guile * 3 - opinion(s, ruler(s, a), boss)))[0];
  s.league = { target: top.id, leader: lead.id, members: afraid.map(r => r.id), since: s.day };
  log(s, 'world', `${fullName(s, ruler(s, lead))} gathers a League against ${top.name}: ${afraid.map(r => r.name).join(', ')}.`, true);
  if (s.autopilot) return;
  if (top.id === s.player) queueEvent(s, 'leagueAgainst', { leader: lead.id });
  else queueEvent(s, 'leagueInvite', { leader: lead.id, target: top.id });
}

function smallHouses(s: State): void {
  for (const r of realmList(s)) {
    if (r.id === s.player || held(s, r.id).length > 2 || warsOf(s, r.id).length || s.day - r.born < 4 * YEAR) continue;
    if (realmList(s).length <= 4) return;
    const boss = ruler(s, r), mine = realmPower(s, r.id);
    const big = neighbours(s, r.id).map(id => s.realms[id]).filter(n => realmPower(s, n.id) > 2.6 * mine && opinion(s, boss, ruler(s, n)) > -25)
      .sort((a, b) => opinion(s, boss, ruler(s, b)) - opinion(s, boss, ruler(s, a)))[0];
    if (!big || !chance(s, has(boss, 'proud') ? 0.06 : 0.16)) continue;
    if (big.id === s.player && !s.autopilot) {
      if ((s.told[`kneel${r.id}`] ?? 0) < s.day) { s.told[`kneel${r.id}`] = s.day + 6 * YEAR; queueEvent(s, 'fealty', { realm: r.id }); }
    } else kneel(s, r, big, true);
    return;
  }
}

/**
 * Nobody is ever just stuck. When the player is down to scraps, a lord next door who
 * is unhappy (or whose liege rules more than they can hold) may change sides.
 */
export function turncoat(s: State): { sys: number; lord: number } | null {
  const mine = held(s, s.player);
  if (mine.length > 2) return null;
  let best: { sys: number; lord: number } | null = null, bv = -Infinity;
  for (const y of s.systems) {
    const r = s.realms[y.owner];
    if (!r?.alive || r.reaver || r.id === s.player || r.seat === y.id || y.occ || allied(s, r.id, s.player)) continue;
    if (!y.lord && held(s, r.id).length < 4) continue;
    const d = Math.min(...mine.map(m => jumps(s, m.id, y.id)));
    const v = -d * 14 - (y.lord ? loyalty(s, r, y.lord) : 10) + (y.lord ? r.lords[y.lord].plot * 0.3 : 0);
    if (d <= 3 && v > bv) { bv = v; best = { sys: y.id, lord: y.lord }; }
  }
  return best;
}
export function defect(s: State, sys: number): void {
  const y = s.systems[sys], old = s.realms[y.owner], me = s.realms[s.player], id = y.lord;
  const lands = id ? s.systems.filter(q => q.lord === id && q.owner === old.id && !q.occ) : [y];
  const l = id ? old.lords[id] : undefined;
  for (const q of lands) { q.owner = me.id; q.lord = id; q.siege = 0; q.pile = 0; }
  if (id && l) {
    delete old.lords[id];
    for (const q of s.systems) if (q.lord === id && q.owner !== me.id) q.lord = 0;
    for (const f of s.fleets.slice()) if (f.levy === id) { l.guard += points(f.ships); s.fleets = s.fleets.filter(x => x !== f); }
    const c = s.chars[id];
    for (const o of court(s, old.id)) if (o.id === id || (o.spouse === id && !old.lords[o.id] && old.ruler !== o.id) || ((o.father === id || o.mother === id) && !old.lords[o.id] && old.ruler !== o.id)) { o.realm = me.id; o.council = false; }
    me.lords[id] = { ...l, plot: 0, asked: 0 };
    remember(s, c, ruler(s, me), 25, 'Took me in against my old liege', 15);
    remember(s, ruler(s, old), c, -30, 'Went over to another house', 15);
  }
  remember(s, ruler(s, old), ruler(s, me), -22, `Took ${y.name} without a shot`, 12);
  log(s, 'realm', `${id ? fullName(s, s.chars[id]) : y.name} leaves ${old.name} for ${me.name}.`, true);
}
function comeback(s: State): void {
  if ((s.told.turncoat ?? 0) > s.day || warsOf(s, s.player).length) return;
  const t = turncoat(s);
  if (!t || !chance(s, 0.3)) return;
  s.told.turncoat = s.day + 4 * YEAR;
  if (s.autopilot) defect(s, t.sys); else queueEvent(s, 'turncoat', { sys: t.sys });
}

function farGate(s: State): void {
  if ((s.told.gate ?? 0) > s.day) return;
  const all = realmList(s);
  const top = all.slice().sort((a, b) => realmPower(s, b.id) - realmPower(s, a.id))[0];
  const second = all.filter(r => r !== top).reduce((n, r) => Math.max(n, realmPower(s, r.id)), 0);
  const big = share(s, top.id);
  if (!(big > 0.46 || all.length < 4 || (big > 0.36 && realmPower(s, top.id) > 2.4 * second))) return;
  s.told.gate = s.day + 14 * YEAR;
  const r = openSector(s, Math.max(1100, realmPower(s, top.id) * 0.95));
  if (!s.autopilot) queueEvent(s, 'farGate', { realm: r.id });
}

// ---- Clock ------------------------------------------------------------------------------

export function politicsTick(s: State): void {
  const day = Math.floor(s.day);
  for (const r of realmList(s)) {
    if (day % 3 === r.id % 3) fleetAI(s, r);
    if (day % 30 === r.id % 30) {
      if (auto(s, r)) { delegate(s, r); build(s, r); foreign(s, r); tuneTaxes(s, r); }
      if (r.alive) plots(s, r);
    }
  }
  if (day % 10 === 0) peaceTalks(s);
  if (day % 30 === 11) league(s);
  if (day % 60 === 23) { smallHouses(s); comeback(s); }
  if (day % YEAR === 57) farGate(s);
  if (day % 20 === 7) wards(s);
}
/** Anyone who died, was taken or changed sides gives up their command. Runs last each day. */
export function commandTick(s: State): void {
  const day = Math.floor(s.day);
  for (const f of s.fleets) {
    const c = s.chars[f.cmd], r = s.realms[f.realm];
    const fit = (x: Char | undefined) => alive(x) && x.realm === f.realm && !x.heldBy && adult(s, x);
    if (f.cmd && !fit(c)) f.cmd = 0;
    if (!f.cmd && !r.reaver && (day % 5 === 0)) f.cmd = (f.levy && fit(s.chars[f.levy]) ? f.levy : bestCommander(s, r)?.id) ?? 0;
  }
}
function tuneTaxes(s: State, r: Realm): void {
  for (const id in r.lords) {
    const l = r.lords[id], v = loyalty(s, r, Number(id));
    if (v < -5 && l.tax > 0 && !has(ruler(s, r), 'greedy')) l.tax--;
    else if (v > 45 && l.tax < 2 && r.credits < 60) l.tax++;
  }
}
function wards(s: State): void {
  for (const id in s.chars) {
    const c = s.chars[id];
    if (c.died || !c.ward || (s.told[`ward${c.id}`] ?? 0) > s.day) continue;
    const host = s.realms[c.heldBy];
    release(s, c);
    if (host?.alive) remember(s, c, ruler(s, host), 24, 'Raised me with kindness', 25);
    if (c.realm === s.player || host?.id === s.player) log(s, 'family', `${fullName(s, c)} goes home, grown up in another house's halls.`, true);
  }
}

