// What the other houses want and do: building, wars, fleets, lords' plots,
// the League, small houses kneeling, successions, and far gates.

import {
  YEAR, adult, age, alive, allied, chance, clamp, crown, direct, vassals, under, enemiesOf, fleetPower, fullName, COVER, POSTS, grip, has, held, hostile, log, near, nearest, neighbours, points, queueEvent, realmList, realmPower, rnd, ruler, seatOf, seated, shipCount, supplyFrac, towering, TITAN, WING_COST, WING_SIZE, warBetween, warsOf, wingCount,
  type Char, type Fleet, type Goal, type Realm, type State, type War,
} from './core.ts';
import { CLAIM, HAULER, depotFor, haulersNeeded, jumps, orderFleet, queueWing, trade, wingPrice } from './economy.ts';
import { FORT_MAX, levelOf, buildBlock, buildCost, count, covered, gate, maxOf, nextStep, reach, shields, siegeNeed, startBuild, styleOf, wall } from './worlds.ts';
import { roomUnder, submit, vassalTick } from './vassals.ts';
import { bestPromise, candidate, exileTick, hosted, passedBy } from './claims.ts';
import { guards, hasDeal, signTrade, tradeOffer } from './deals.ts';
import { shock } from './law.ts';
import { LAPSE, PACTS, offLimits, pactHolds, pactsOf, threat } from './pacts.ts';
import { crownReach, crownTick } from './compact.ts';
import { SURVEY, choked, setToll, survey } from './trade.ts';
import { nature, sitsAt, wealthy, type Nature } from './minds.ts';
import { POST_IDS, freeSeats, halve, pactOffer, seat } from './actions.ts';
import { border, exposed, fronts, guardTick, strengthMap } from './fronts.ts';
import { bestCommander, bestFor, buildWings, makeFleet, openSector, wantedClass } from './gen.ts';
import {
  TIE, children, court, family, heirs, inLaw, inherit, loyalty, makeChar, newMinorDyn, opinion, remember, setDeathHooks, sum,
} from './people.ts';

import {
  canKneel, favour, hostOf, hostage, leaveHost, raiseHost, makePeace, spoils, noTerms, peaceReasons, release, secede, sideOf, startWar, termCost, wardFrom,
  type Terms,
} from './war.ts';
import { digger } from './ground.ts';

const auto = (s: State, r: Realm) => r.id !== s.player || s.autopilot;

/** Vassals keep more ships than they need: weak ones get swallowed, strong ones are listened to. */
function armed(s: State, r: Realm): number {
  if (!r.oath) return 1;
  const c = ruler(s, r), sworn = s.realms[r.liege]?.bloc?.members.includes(r.id);
  return 1.1 + (sworn ? 0.25 : 0) + (has(c, 'proud') || has(c, 'ambitious') ? 0.15 : 0);
}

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
  const cap = (450 + 230 * mine.length + 80 * (held(s, r.id).length - mine.length)) * (war ? 1.35 : 1) * armed(s, r);
  for (let i = 0; i < 3 && pts < cap && r.queue.length < 4; i++) {
    const wings = new Array(10).fill(0);
    for (const f of s.fleets) if (f.realm === r.id) f.wings.forEach((n, c) => { wings[c] += n; });
    for (const q of r.queue) wings[q.cls]++;
    // A titan only when there is alloy to burn. Nobody waits years for one with an empty line.
    const room = Math.max(110, cap - pts);
    let c = wantedClass(r.doctrine, wings, room), cost = wingPrice(s, r, c);
    if (c === TITAN && (war || r.alloy < cost.alloy + 60 || r.credits < cost.credits + 60)) { c = wantedClass(r.doctrine, wings, Math.min(room, WING_COST[TITAN] - 1)); cost = wingPrice(s, r, c); }
    if (r.alloy < cost.alloy + 10 || r.credits < cost.credits + 15 || queueWing(s, r, c)) break;
    pts += WING_COST[c];
  }
  if (r.oath) {
    // A vassal builds what its ruler is good at, or what the crown asked for if they are on good terms.
    for (const y of mine.sort((a, b) => (b.plan ? 1 : 0) - (a.plan ? 1 : 0))) {
      const k = !y.job && !y.occ && nextStep(s, y, y.plan || styleOf(ruler(s, r)));
      if (k && r.alloy > buildCost(y, k).alloy + (y.plan ? 25 : 60)) { startBuild(s, r, y, k); break; }
    }
    return;
  }
  if (r.alloy > 85 && r.credits > 60) {
    const y = mine.filter(q => q.works < 3 && !q.occ && !q.job).sort((a, b) => a.works - b.works || b.rich - a.rich)[0];
    if (y && r.alloy > buildCost(y, 'works').alloy + 45) startBuild(s, r, y, 'works');
  }
  // The careful, the proud and the frightened dig in at home first.
  const den = s.systems[r.seat];
  if (r.alloy > 105 && !den.job && !den.occ && !den.siege && levelOf(den, 'deep') < Math.min(3, digger(s, r)) && !buildBlock(s, r, den, 'deep')) startBuild(s, r, den, 'deep');
  if (r.alloy > 110) {
    const edge = mine.filter(y => y.id !== r.seat && near(s, y.id).some(n => s.systems[n].owner > 0 && s.systems[n].owner !== r.id));
    const y = edge.find(q => q.depot < 0);
    if (y && !y.job && !mine.some(q => q.depot >= 0 && jumps(s, q.id, y.id) < 3)) startBuild(s, r, y, 'base');
    else {
      // Walls go where they shut the most land off. The careful build high, the bold hardly at all.
      const m = ruler(s, r).motive, high = m === 'safety' ? FORT_MAX : m === 'glory' || m === 'vengeance' ? 2 : 4;
      const worth = (q: { id: number; bastion: number; hold?: string }) => shields(s, r.id, q.id).length * 2 + q.bastion + (q.hold ? 4 : 0);
      const b = (edge.length ? edge : mine).filter(q => q.bastion < Math.min(maxOf(q, 'fort'), high + (q.hold ? 2 : 0)) && !q.job && !q.occ && !buildBlock(s, r, q, 'fort', true)).sort((p, q) => worth(q) - worth(p))[0];
      // Whoever expects the worst puts something under the walls too.
      const deep = digger(s, r) > 0 ? edge.filter(q => q.bastion > 0 && !q.job && !q.occ && levelOf(q, 'deep') < Math.min(2, digger(s, r)) && !buildBlock(s, r, q, 'deep')).sort((p, q) => worth(q) - worth(p))[0] : undefined;
      if (deep && r.alloy > 130 && worth(deep) >= 3) startBuild(s, r, deep, 'deep');
      else if (b && r.alloy > buildCost(b, 'fort').alloy + (m === 'safety' ? 60 : 120)) startBuild(s, r, b, 'fort');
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
  for (let i = 0; i < 6 && appoint(s, r); i++);
}
/**
 * One world too many gets a governor: whoever already holds the world next door and is content,
 * else the best person free. Neighbouring worlds end up in one hand that way.
 */
export function appoint(s: State, r: Realm): { sys: number; who: number } | null {
  if (direct(s, r.id).length <= grip(s, r)) return null;
  const y = direct(s, r.id).filter(q => q.id !== r.seat && !q.occ).sort((a, b) => jumps(s, r.seat, b.id) - jumps(s, r.seat, a.id))[0];
  if (!y) return null;
  const list = lordCandidates(s, r).filter(c => opinion(s, c, ruler(s, r)) > -10), lands = (id: number) => s.systems.filter(q => q.lord === id);
  const next = list.find(c => { const l = lands(c.id); return l.length > 0 && l.length < 3 && loyalty(s, r, c.id) > 15 && l.some(q => jumps(s, q.id, y.id) <= 2); });
  const c = next ?? list.find(q => !lands(q.id).length && !seatOf(r, q.id)) ?? list.find(q => lands(q.id).length < 3) ?? makeChar(s, { dyn: newMinorDyn(s), realm: r.id, years: 32 });
  grant(s, r, y.id, c.id);
  return { sys: y.id, who: c.id };
}

/** The thing that would most settle an unhappy lord. */
export function lordWish(s: State, r: Realm, id: number): 'tax' | 'council' | 'land' | 'gift' {
  const c = s.chars[id], l = r.lords[id];
  if (l.tax === 2 || (l.tax === 1 && has(c, 'greedy'))) return 'tax';
  const sits = !!seatOf(r, id);
  if (!sits && (has(c, 'ambitious') || has(c, 'proud') || c.skills.charm + c.skills.guile > 11)) return 'council';
  if (l.tax === 1) return 'tax';
  return sits ? 'gift' : 'council';
}
export function satisfy(s: State, r: Realm, id: number, wish: string): void {
  const c = s.chars[id], l = r.lords[id];
  if (wish === 'tax') l.tax = Math.max(0, l.tax - 1);
  if (wish === 'council') { const p = freeSeats(s, r, c)[0] ?? POST_IDS.slice().sort((a, b) => c.skills[POSTS[b].skill] - c.skills[POSTS[a].skill])[0]; seat(s, r, p, id); }
  if (wish === 'gift') r.credits -= 80;
  remember(s, c, ruler(s, r), 20, 'Listened when I spoke up', 8);
  l.plot = Math.min(l.plot, 10);
  l.asked = s.day;
}
export function rebels(s: State, r: Realm, lead: number): number[] {
  // The unhappy, and friends of the leader who are not happy enough to refuse.
  const others = Object.keys(r.lords).map(Number).filter(id => {
    if (id === lead) return false;
    const v = loyalty(s, r, id);
    return v < 0 || r.lords[id].plot > 45 || (v < 35 && opinion(s, s.chars[id], s.chars[lead]) >= TIE);
  });
  return [lead, ...others];
}

function plots(s: State, r: Realm): void {
  const watch = (r.id === s.player ? 1 / (1 + 0.35 * Math.min(3, count(s, r.id, 'watch'))) : 1) * (1 - 0.05 * (seated(s, r, 'spy')?.skills.guile ?? 0)) * (1 - 0.02 * (ruler(s, r)?.skills.guile ?? 0));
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
    inherit(s, dead, next);
    next.claims = next.claims?.filter(x => x.realm !== r.id);
    passedBy(s, r, dead, next);
    // Everyone re-reads the room.
    const eldest = children(s, dead).filter(c => !c.died && adult(s, c)).sort((a, b) => a.born - b.born)[0];
    for (const c of family(s, r.dyn)) {
      if (c.id === next.id || !adult(s, c) || c.realm !== r.id) continue;
      if (eldest?.id === c.id && was === next.id) remember(s, c, next, -30, 'Was named over me', 20);
      else if (has(c, 'ambitious')) remember(s, c, next, -14, 'Sits in the chair I wanted', 12);
    }
    const weak = !adult(s, next) || next.skills.charm + next.skills.steward < 9;
    for (const id in r.lords) { inherit(s, dead, s.chars[id]); r.lords[id].plot = clamp(r.lords[id].plot + (weak ? 32 : 14), 0, 95); }
    // So does everyone who swore to the one who died.
    for (const v of vassals(s, r.id)) { inherit(s, dead, ruler(s, v)); v.oath!.plot = clamp(v.oath!.plot + (weak ? 32 : 12) * shock(r), 0, 95); }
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
    for (const f of s.fleets) if (f.levy && hostOf(f)[dead.id]) {
      const h = { ...hostOf(f) }, n = h[dead.id];
      delete h[dead.id];
      if (kin) h[kin.id] = (h[kin.id] ?? 0) + n;
      if (f.levy === dead.id) f.levy = kin?.id ?? Number(Object.keys(h)[0] ?? 0);
      f.host = h;
    }
    if (kin) {
      const had = r.lords[kin.id];
      r.lords[kin.id] = { guard: l.guard + (had?.guard ?? 0), tax: l.tax, plot: Math.max(20, l.plot * 0.6), asked: 0 };
      inherit(s, dead, kin);
    }
  });
}

// ---- War and peace choices -----------------------------------------------------------

/** Could this realm keep one more vassal without straining for it? */
const freeOath = (s: State, r: Realm) => (r.liege ? roomUnder(s, r) : vassals(s, r.id).length < crownReach(s, r));
export function warGoal(s: State, r: number, n: number): Goal {
  const mine = realmPower(s, r), theirs = realmPower(s, n), room = freeOath(s, s.realms[r]);
  // A friend with a right to their throne is worth more than a world.
  if (n !== s.player && (r !== s.player || s.autopilot) && room) {
    const h = hosted(s, r).filter(x => x.realm.id === n).sort((a, b) => Number(b.strong) - Number(a.strong))[0];
    if (h) return { kind: 'throne', who: h.c.id, oath: bestPromise(s, h.c, s.realms[r]) };
  }
  if ((room && mine > 1.35 * theirs) || (held(s, n).length <= 2 && mine > 2.2 * theirs)) return { kind: 'fealty' };
  let best = -1, bv = -Infinity;
  for (const y of held(s, n)) {
    if (y.id === s.realms[n].seat) continue;
    const v = y.rich * 2 + y.works + (y.kind === 'trade' ? 2 : 0) - Math.min(9, jumps(s, s.realms[r].seat, y.id)) * 1.5;
    if (v > bv) { bv = v; best = y.id; }
  }
  return best < 0 ? { kind: 'fealty' } : { kind: 'claim', sys: best };
}

/** Above about 1.7 they start looking for a day to attack. */
export function warWish(s: State, r: Realm, n: Realm): number {
  const a = ruler(s, r), b = ruler(s, n);
  if (allied(s, r.id, n.id) || offLimits(s, r, n) || hostage(s, r.id, n.id) || warBetween(s, r.id, n.id)) return -99;
  // They count what they can see on this border, and only a little of what is far away.
  const gap = exposed(s, n.id, r.id);
  const mind = nature(s, r, a);
  let side = realmPower(s, n.id) * (1 - 0.6 * gap);
  // And the walls they would have to break first.
  side += wall(s, border(s, n.id, r.id)) * 0.8;
  for (const o of realmList(s)) if (o.id !== n.id && allied(s, o.id, n.id)) side += realmPower(s, o.id) * (crown(s, o.id) === crown(s, n.id) ? 0.8 : 0.5);
  for (const g of guards(s, n.id)) if (g !== r.id && s.realms[g]?.alive) side += realmPower(s, g) * 0.6;
  let own = realmPower(s, r.id);
  for (const v of vassals(s, r.id)) if (v.oath!.duty === 2) own += realmPower(s, v.id) * 0.6;
  // The careful see a stronger enemy than the rash do.
  const ratio = own / Math.max(200, side * (1 + (mind.k - 1) * 0.6));
  let w = clamp((ratio - 1) * 2, -4, 2.2) - opinion(s, a, b) / 24;
  if (a.motive === 'vengeance' && a.mem.some(m => m.dyn === b.dyn && m.v < -20)) w += 1.6;
  if (n.id !== s.player && hosted(s, r.id).some(x => x.realm.id === n.id)) w += 0.6;
  if (hasDeal(s, 'trade', crown(s, r.id), crown(s, n.id))) w -= 0.8;
  if (a.motive === 'crown') w += 0.9;
  if (a.motive === 'glory') w += ratio > 0.7 && ratio < 1.6 ? 1.2 : -0.4;
  if (a.motive === 'wealth') w += held(s, n.id).some(y => y.kind === 'trade' && y.id !== n.seat) ? 0.9 : 0;
  if (a.motive === 'safety') w -= 1.2;
  if (a.motive === 'legacy') w -= 0.7;
  if (wealthy(r) && (has(a, 'proud') || has(a, 'greedy') || has(a, 'ambitious'))) w += 0.4;
  w += (has(a, 'bold') ? 0.6 : 0) - (has(a, 'craven') ? 1 : 0) + (has(a, 'ambitious') ? 0.4 : 0) - (has(a, 'content') ? 0.7 : 0);
  // Long peace breeds restless captains and heirs with something to prove.
  w += Math.min(6, Math.max(0, (s.day - r.lastWar) / YEAR - 3) * 0.17);
  // A house stripped to its station has nothing left worth a war.
  if (n.id === s.player && held(s, n.id).length === 1) w -= 4;
  w -= r.weary / 22 + warsOf(s, r.id).length * 3;
  if (warsOf(s, n.id).length) w += 0.6 * gap + 0.2;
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
  // The small stand together when somebody big lives next to both.
  if (threat(s, a, b)) return true;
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
    if (o.id === s.player && !s.autopilot) {
      // Their word to the player lasts as long as the reasons for it.
      if (pactHolds(s, r) >= LAPSE || enemiesOf(s, r.id).some(e => enemiesOf(s, o.id).includes(e)) || !chance(s, pactHolds(s, r) < -25 ? 0.15 : 0.07)) continue;
      s.pacts = s.pacts.filter(x => x !== p);
      log(s, 'world', `${r.name} ends its pact with you. The reasons for it are gone.`, true);
      continue;
    }
    if (pactReason(s, r, o) || !chance(s, 0.03)) continue;
    s.pacts = s.pacts.filter(x => x !== p);
    log(s, 'world', `${r.name} and ${o.name} let their pact lapse.`);
  }
  const near2 = neighbours(s, r.id).map(id => s.realms[id]).filter(n => n?.alive);
  // Friends: a common threat or real liking.
  for (const n of near2) {
    // The crown speaks for its vassals.
    if (r.liege || n.liege || allied(s, r.id, n.id) || warBetween(s, r.id, n.id)) continue;
    if ((n.id !== s.player || s.autopilot) && chance(s, 0.03) && opinion(s, boss, ruler(s, n)) > 5 && tradeOffer(s, n, r).ok && tradeOffer(s, r, n).ok) signTrade(s, n, r);
    if (n.id === s.player && !s.autopilot) {
      if (opinion(s, boss, ruler(s, n)) > 5 && chance(s, 0.03) && !s.events.length && (s.told.treaty ?? 0) < s.day && tradeOffer(s, r).ok) { s.told.treaty = s.day + 3 * YEAR; queueEvent(s, 'treaty', { realm: r.id }); }
      if ((s.told.pactAsk ?? 0) < s.day && chance(s, 0.05) && !s.events.length && pactOffer(s, r).ok) { s.told.pactAsk = s.day + 3 * YEAR; queueEvent(s, 'pactOffer', { realm: r.id }); }
      continue;
    }
    if (pactsOf(s, r.id).length >= PACTS || pactsOf(s, n.id).length >= PACTS) continue;
    const like = Math.min(opinion(s, boss, ruler(s, n)), opinion(s, ruler(s, n), boss));
    // Fear makes friends of people who are hardly fond of each other.
    if (like > -8 && (like > 22 ? pactReason(s, r, n) : threat(s, r, n)) && chance(s, 0.2)) {
      s.pacts.push([r.id, n.id]);
      log(s, 'world', `${r.name} and ${n.name} swear a pact.`);
    }
  }
  if (r.weary > 45 || warsOf(s, r.id).length > 1 || (r.oath && !r.oath.wars)) return;
  let best: Realm | null = null, bv = 1.7;
  for (const n of near2) {
    if (n.id === s.player && s.day < 77 * YEAR) continue;
    const v = warWish(s, r, n) + rnd(s) * 0.8;
    if (v > bv) { bv = v; best = n; }
  }
  if (best && chance(s, 0.16)) declare(s, r.id, best.id);
}
export function declare(s: State, r: number, n: number, goal = warGoal(s, r, n)): War | null {
  const w = startWar(s, r, n, goal);
  if (!w) return null;
  for (const id of [r, n]) if (auto(s, s.realms[id])) callBanners(s, s.realms[id]);
  return w;
}
export function callBanners(s: State, r: Realm): number {
  const f = raiseHost(s, r, Object.keys(r.lords).map(Number).filter(id => loyalty(s, r, id) > 0));
  return f ? Object.keys(hostOf(f)).length : 0;
}

/** What an AI winner asks for: the most the loser will still sign. */
export function pickTerms(s: State, w: War, winner: number, loser: number): Terms | null {
  const t = noTerms(), l = s.realms[loser];
  const ok = () => sum(peaceReasons(s, w, winner, loser, t)) >= 0;
  if (!ok()) return null;
  if (l.id !== s.player && !l.liege) {
    if (canKneel(s, winner, loser) && (w.goal.kind === 'fealty' || held(s, loser).length <= 2 || (favour(w, winner) > 45 && freeOath(s, s.realms[winner]))) && w.goal.kind !== 'league' && w.goal.kind !== 'throne') { t.kneel = true; if (ok()) return t; t.kneel = false; }
  }
  // The one they came to crown.
  const king = winner === w.att[0] && loser === w.def[0] && l.id !== s.player ? candidate(s, w.goal) : undefined;
  if (king && (king.heldBy ? king.heldBy === winner : king.realm === winner)) { t.install = king.id; if (!ok()) t.install = 0; }
  const mates = favour(w, winner) >= 0 ? (w.att.includes(winner) ? w.att : w.def) : [winner];
  const want = spoils(s, w, loser).filter(y => (mates.includes(y.occ) || (w.goal.kind === 'claim' && w.goal.sys === y.id && w.att[0] === winner)))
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
    // With their last walls surrounded, some would rather see it through than sign for less. Nobody leaves in the last weeks.
    const boss = ruler(s, wr), dug = s.systems.find(y => y.land && y.owner === loser && sideOf(w, y.land.by) === sideOf(w, winner));
    if (dug && dug.land!.stock < 45 && !dug.land!.idle) continue;
    if (tired && f < 25) { makePeace(s, w, winner, loser, noTerms()); continue; }
    if (dug && !tired && boss.motive !== 'safety' && !has(boss, 'craven') && (dug.id === lr.seat || has(boss, 'patient') || has(boss, 'proud'))) continue;
    const t = pickTerms(s, w, winner, loser);
    if (t && (termCost(s, w, t) > 8 || tired || f > 60)) makePeace(s, w, winner, loser, t);
  }
}
/** Terms put to the player: worth about what the war has earned, never the home station. */
function playerTerms(s: State, w: War, winner: number): Terms {
  const t = noTerms(), r = s.realms[s.player];
  const room = favour(w, winner) + 4;
  const want = spoils(s, w, s.player).filter(y => (y.occ || (w.goal.kind === 'claim' && w.goal.sys === y.id)))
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

/** Keep a sensible number of fleets: one per dangerous border, none too small to matter. */
function organise(s: State, r: Realm): void {
  const own = s.fleets.filter(f => f.realm === r.id && !f.levy && !f.rout).sort((a, b) => points(b.ships) - points(a.ships));
  const total = own.reduce((n, f) => n + points(f.ships), 0);
  const want = clamp(Math.floor(total / 550), 1, clamp(fronts(s, r.id).filter(f => f.state !== 'pact').length, 1, 5));
  if (own.length < want) { const f = own.find(x => !x.path.length && wingCount(x) >= 4); if (f) halve(s, f); return; }
  if (own.length <= want) return;
  for (const f of own.slice().reverse()) {
    const o = own.find(x => x !== f && x.sys === f.sys && !x.path.length && !f.path.length);
    if (o) { joinFleets(s, o, f); return; }
  }
  // Nobody to join here: the smallest one goes looking for the largest.
  const f = own[own.length - 1];
  if (points(f.ships) < 300 && !f.path.length) go(s, f, own[0].sys);
}

export function fleetAI(s: State, r: Realm): void {
  const list = s.fleets.filter(f => f.realm === r.id && !f.rout && (auto(s, r) || f.auto));
  if (!list.length) return;
  const foes = enemiesOf(s, r.id), fit = list.filter(f => ready(s, f)), m = strengthMap(s, r.id);
  for (const f of list) if (!fit.includes(f)) go(s, f, base(s, r, f));
  if (!fit.length) return;
  // Handfuls of ships do not go to war alone: they find the main fleet and join it.
  if (auto(s, r) && fit.length > 1) for (const f of gather(s, r, fit)) fit.splice(fit.indexOf(f), 1);
  const free = new Set(fit);
  const send = (f: Fleet, to: number) => { free.delete(f); go(s, f, to); };
  if (!foes.length) {
    // Raiders in our space, then empty systems worth claiming, then a fleet for every border.
    answerRaids(s, r, free, m.at, send);
    if (auto(s, r) && direct(s, r.id).length <= grip(s, r) + 1 && r.alloy > CLAIM.alloy + 25 && r.credits > CLAIM.credits + 10) {
      const open = s.systems.filter(y => !y.owner && !(y.id === s.told.nest && (s.told.nestHold ?? 0) > s.day) && near(s, y.id).some(n => s.systems[n].owner === r.id)).sort((a, b) => b.rich - a.rich);
      // The smallest fleet that can do it goes, so the big ones keep watch.
      const small = [...free].filter(f => !f.levy).sort((a, b) => points(a.ships) - points(b.ships));
      for (const y of open) { const f = small.find(x => fleetPower(s, x) > 1.35 * m.near(y.id)); if (f) { send(f, y.id); break; } }
    }
    stand(s, r, free, send);
    return;
  }
  // At war. Somebody still has to watch the neighbours who would love to see an open border.
  if (fit.length > 1) {
    const lurk = fronts(s, r.id).find(f => !foes.includes(f.foe) && f.state !== 'pact' && f.threat > 500 && opinion(s, ruler(s, s.realms[f.foe]), ruler(s, r)) < 20);
    if (lurk) {
      const small = [...free].filter(f => !f.levy).sort((a, b) => points(a.ships) - points(b.ships))[0];
      if (small && points(small.ships) < fit.reduce((n, f) => n + points(f.ships), 0) * 0.45) { answerRaids(s, r, new Set([small]), m.at, send); if (free.has(small)) send(small, lurk.key); }
    }
  }
  // Some rulers will not be drawn out from behind a good wall; others cannot be held back.
  const mind = nature(s, r, auto(s, r) ? ruler(s, r) : s.chars[fit[0].cmd]), den = auto(s, r) ? sitsAt(s, r, mind) : -1;
  if (den >= 0 && foes.some(id => crown(s, id) === s.player)) tell(s, `sits${warsOf(s, r.id)[0].id}`, `${r.name} pulls its fleet back behind the walls of ${s.systems[den].name}, and waits for you to come.`);
  campaign(s, r, foes, free, m, send, mind, den);
}
/** Say something about a war once. */
function tell(s: State, key: string, text: string): void {
  if (s.told[key]) return;
  s.told[key] = s.day;
  log(s, 'war', text, true);
}

/** Strength below which a fleet has no business being alone. */
const HANDFUL = 330;
/** Small fleets head for the biggest one and merge into it. Returns those that are spoken for. */
function gather(s: State, r: Realm, fit: Fleet[]): Fleet[] {
  const war = enemiesOf(s, r.id).length > 0, big = fit.slice().sort((a, b) => (a.levy ? 1 : 0) - (b.levy ? 1 : 0) || points(b.ships) - points(a.ships))[0], out: Fleet[] = [];
  for (const f of fit) {
    if (f === big || points(f.ships) >= Math.min(HANDFUL, points(big.ships))) continue;
    // In peace one small fleet may stay out: somebody has to claim empty worlds.
    if (!war && !out.length && fit.length < 4) continue;
    out.push(f);
    if (f.sys === big.sys && !f.path.length && !big.path.length && !f.levy && !big.levy) joinFleets(s, big, f);
    else go(s, f, big.path[big.path.length - 1] ?? big.sys);
  }
  return out;
}

function answerRaids(s: State, r: Realm, free: Set<Fleet>, at: Map<number, number>, send: (f: Fleet, to: number) => void): void {
  for (const y of s.systems) {
    if (y.owner !== r.id || !at.get(y.id)) continue;
    const f = [...free].filter(x => fleetPower(s, x) > 1.15 * at.get(y.id)! && jumps(s, x.sys, y.id) <= 5).sort((a, b) => jumps(s, a.sys, y.id) - jumps(s, b.sys, y.id))[0];
    if (f) send(f, y.id);
  }
}
/** Peace: the most exposed border gets the nearest fleet, and so on. */
function stand(s: State, r: Realm, free: Set<Fleet>, send: (f: Fleet, to: number) => void): void {
  for (const f of [...free]) if (f.levy) send(f, r.seat);
  for (const b of fronts(s, r.id).filter(x => x.state !== 'pact').sort((a, c) => c.threat - a.threat)) {
    const f = [...free].sort((a, c) => jumps(s, a.path[a.path.length - 1] ?? a.sys, b.key) - points(a.ships) / 400 - (jumps(s, c.path[c.path.length - 1] ?? c.sys, b.key) - points(c.ships) / 400))[0];
    if (!f) return;
    send(f, b.key);
  }
  for (const f of [...free]) send(f, r.seat);
}

/**
 * War. Every fleet that can win somewhere alone goes and does it, so one big enemy stack
 * is answered in several places at once. What no single fleet can beat is met together:
 * they gather in the systems around it and strike from every side on the same day.
 */
function campaign(s: State, r: Realm, foes: number[], free: Set<Fleet>, m: ReturnType<typeof strengthMap>, send: (f: Fleet, to: number) => void, mind: Nature, den: number): void {
  const wars = warsOf(s, r.id);
  // What they believe is waiting there. The rash hardly count what stands next door.
  const seen = (id: number) => { const at = m.at.get(id) ?? 0; return (at + (m.near(id) - at) * (mind.blind ? 0.25 : 1)) * mind.k; };
  const goals = new Set(wars.map(w => (w.goal.kind === 'claim' ? w.goal.sys : -1)));
  const list: { id: number; there: number; around: number; v: number; ours: boolean; need: number }[] = [];
  // The world we came for may lie behind a wall. Then the wall is what we came for.
  const lead0 = [...free].sort((a, b) => points(b.ships) - points(a.ships))[0], out = reach(s, lead0), barred = [...goals].some(g => g >= 0 && (!out.has(g) || (foes.includes(s.systems[g].owner) && covered(s, s.systems[g], r.id))));
  for (const y of s.systems) {
    const safe = foes.includes(y.owner) && !y.occ && !gate(y) && covered(s, y, r.id), need = foes.includes(y.owner) ? siegeNeed(y) : 0, there = (m.at.get(y.id) ?? 0) + need;
    const ours = y.owner === r.id && (y.occ > 0 || y.siege > 0 || there > 0);
    // Under the guns of a fortress there is nothing to gain but its fleet.
    if (safe && !m.at.get(y.id)) continue;
    const target = foes.includes(y.owner) && y.occ !== r.id && !(y.occ && !hostile(s, y.occ, r.id));
    if (!ours && (den >= 0 || (!target && !(there && y.owner !== 0 && foes.length)))) continue;
    const line = Math.min(8, jumps(s, r.seat, y.id));
    if (line >= 8 && !ours && jumps(s, r.seat, y.id) > 14) continue;
    let v = (ours ? 9 : 4) + (goals.has(y.id) ? 6 : 0) + (y.id === r.seat && there ? 12 : 0) + y.rich - line * 0.6 - need / 500 + (need && gate(y) ? (barred ? 7 : 3) : 0);
    if (foes.includes(y.owner) && s.realms[y.owner].seat === y.id) v -= 3;
    // A blockade only works while somebody stays, and troops on the ground need their fleet.
    if (y.land && hostile(s, r.id, y.owner)) v += y.land.by === r.id ? (y.land.regs.some(u => u.side) ? 10 : 6) : 2;
    list.push({ id: y.id, there, around: seen(y.id) + need * (0.4 + 0.6 * mind.k), v, ours, need });
  }
  const boast = (id: number, p: number) => {
    const real = m.near(id) + (list.find(t => t.id === id)?.need ?? 0);
    if (mind.k < 0.9 && real > p * 1.1 && crown(s, s.systems[id].owner) === s.player) tell(s, `rash${wars[0].id}`, `${ruler(s, r).name} of ${r.name}, ${mind.why.join(' and ')}, throws the fleet at ${s.systems[id].name} against the odds.`);
  };
  const taken = new Set<number>();
  for (const f of [...free].sort((a, b) => points(b.ships) - points(a.ships))) {
    const p = fleetPower(s, f), can = reach(s, f);
    let best = -1, bv = -2;
    for (const t of list) {
      if (taken.has(t.id) || !can.has(t.id) || t.around > p * (t.ours ? 1 : 0.85)) continue;
      const v = t.v - jumps(s, f.path[0] ?? f.sys, t.id) * 1.6 + (f.sys === t.id && s.systems[t.id].siege > 0 ? 6 : 0) + (t.there ? 2 : 0);
      if (v > bv) { bv = v; best = t.id; }
    }
    if (best < 0) continue;
    taken.add(best); boast(best, p); send(f, best);
    // Enemies on the move in our own space are run down, not followed from world to world.
    if (list.some(t => t.id === best && t.ours) && f.worn < 0.6) {
      const g = s.fleets.filter(o => o.path.length && !o.rout && hostile(s, o.realm, r.id) && (o.sys === best || o.path[0] === best)).sort((x, y) => points(y.ships) - points(x.ships))[0];
      if (g) f.chase = g.id;
    }
  }
  if (!free.size) return;
  if (den >= 0 && !list.some(t => t.ours && t.around <= [...free].reduce((n, f) => n + fleetPower(s, f), 0) * 1.1)) { for (const f of [...free]) send(f, den); return; }
  // The rest act as one, coming from different sides.
  const pool = [...free], total = pool.reduce((n, f) => n + fleetPower(s, f), 0) * (pool.length > 1 ? 1.08 : 1);
  const lead = pool.sort((a, b) => points(b.ships) - points(a.ships))[0];
  const open = reach(s, lead);
  const goal = list.filter(t => open.has(t.id) && t.around <= total * (t.ours ? 1.1 : 0.95)).sort((a, b) => b.v - jumps(s, lead.sys, b.id) * 1.8 - (a.v - jumps(s, lead.sys, a.id) * 1.8))[0];
  if (!goal) { for (const f of pool) send(f, s.systems[r.seat].occ ? base(s, r, f) : r.seat); return; }
  boast(goal.id, total);
  const spots = near(s, goal.id).filter(q => !m.at.get(q) && open.has(q) && !(foes.includes(s.systems[q].owner) && gate(s.systems[q]))), used = new Set<number>();
  // Guns against walls: only ships that are there count, so everyone goes in and stays.
  const dug = (goal.need > 0 || !!s.systems[goal.id].land) && s.systems[goal.id].siege > 0 && pool.some(f => f.sys === goal.id && !f.path.length);
  if (!spots.length || pool.length === 1 || dug) { for (const f of pool) send(f, goal.id); return; }
  let ready2 = 0;
  for (const f of pool) if (!f.path.length && (f.sys === goal.id || spots.includes(f.sys))) ready2 += fleetPower(s, f);
  if (goal.need > 0 && ready2 >= Math.min(total * 0.8, goal.around * 1.35)) { for (const f of pool) send(f, goal.id); return; }
  if (ready2 >= Math.min(total * 0.8, goal.around * 1.35)) { const f = pool.find(x => !x.path.length && spots.includes(x.sys)) ?? lead; send(f, goal.id); for (const o of pool) if (o !== f && !(spots.includes(o.sys) && !o.path.length)) send(o, goal.id); return; }
  for (const f of pool) {
    const q = spots.slice().sort((a, b) => jumps(s, f.sys, a) + (used.has(a) ? 2 : 0) - jumps(s, f.sys, b) - (used.has(b) ? 2 : 0))[0];
    used.add(q); send(f, q);
  }
}

/**
 * Raiders look for space nobody is watching: no fleet within three jumps. They burn a
 * works and go. A fleet on guard anywhere near keeps them away without lifting a finger.
 */
function raiders(s: State): void {
  const pirates = Object.values(s.realms).find(r => r.reaver);
  if (!pirates) return;
  for (const f of s.fleets.slice()) {
    if (!f.until || s.day < f.until) continue;
    const y = s.systems[f.sys], r = s.realms[y.owner];
    s.fleets = s.fleets.filter(x => x !== f);
    if (!r || r.reaver || f.path.length) continue;
    y.pile = 0;
    if (y.works > 0) y.works--;
    const c = s.chars[y.lord];
    if (c && r.lords[c.id]) remember(s, c, ruler(s, r), -10, `Raiders burned ${y.name} and nobody came`, 6);
    log(s, 'war', `Raiders strip ${y.name} and vanish. No fleet came.`, r.id === s.player);
  }
  if (!chance(s, Math.min(0.5, s.systems.length / 400))) return;
  const hit = s.systems.filter(y => {
    const r = s.realms[y.owner];
    if (!r?.alive || r.reaver || y.id === r.seat || y.occ || y.garr > 300 || (r.id === s.player && !s.autopilot && (s.day < 78 * YEAR || (s.told.raid ?? 0) > s.day))) return false;
    return !s.fleets.some(f => !f.rout && !s.realms[f.realm].reaver && (f.realm === r.id || allied(s, f.realm, r.id)) && jumps(s, f.sys, y.id) <= COVER);
  });
  if (!hit.length) return;
  const y = hit[Math.floor(rnd(s) * hit.length)];
  const from = s.systems.filter(q => !q.owner && jumps(s, q.id, y.id) <= 5).sort((a, b) => jumps(s, a.id, y.id) - jumps(s, b.id, y.id))[0];
  if (!from) return;
  const f = makeFleet(s, pirates.id, from.id, buildWings('swarm', 260 + rnd(s) * 260), { name: `${from.name} Raiders`, until: s.day + 55 });
  orderFleet(s, f, y.id);
  if (y.owner !== s.player) return;
  s.told.raid = s.day + 2 * YEAR;
  log(s, 'war', `Raiders are heading for ${y.name}. They picked it because no fleet of yours is near.`, true);
}
/** You told a lord a fleet would come. Did it? */
function promises(s: State): void {
  const r = s.realms[s.player];
  for (const k in s.told) {
    if (!k.startsWith('promise') || s.told[k] > s.day) continue;
    const id = Number(k.slice(7)), c = s.chars[id], due = s.told[k];
    delete s.told[k];
    if (!due || !c || !r.lords[id]) continue;
    const lands = s.systems.filter(y => y.lord === id).map(y => y.id);
    const kept = s.fleets.some(f => f.realm === r.id && !f.levy && nearest(s, f.sys, lands) <= COVER);
    remember(s, c, ruler(s, r), kept ? 20 : -26, kept ? 'Sent the fleet you promised' : 'Promised a fleet and sent nothing', 10);
    log(s, 'realm', kept ? `${c.name} sees your ships overhead and believes you.` : `${c.name} waited for the fleet you promised. It never came.`, true);
  }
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
  f.chase = 0;
  if (end !== to) orderFleet(s, f, to);
}
export function joinFleets(s: State, a: Fleet, b: Fleet): void {
  a.wings = a.wings.map((n, c) => n + b.wings[c]);
  a.ships = a.ships.map((n, c) => n + b.ships[c]);
  a.supply += b.supply;
  const pa = points(a.ships), pb = points(b.ships);
  a.worn = (a.worn * (pa - pb) + b.worn * pb) / Math.max(1, pa);
  if (!s.chars[a.cmd]) a.cmd = b.cmd;
  for (const p of s.station.people) if (p.fleet === b.id) p.fleet = a.id;
  s.fleets = s.fleets.filter(f => f !== b);
}

// ---- The League, fealty, far gates -------------------------------------------------------

/** What the others count: your own systems, and three quarters of what your vassals hold. */
export const weight = (s: State, r: number) => held(s, r).length + under(s, r).reduce((n, v) => n + held(s, v.id).length * (v.liege === r ? 0.75 : 0.45), 0);
export const share = (s: State, r: number) => weight(s, r) / Math.max(1, s.systems.filter(y => y.owner > 0).length);

function league(s: State): void {
  const all = realmList(s);
  const top = all.slice().sort((a, b) => weight(s, b.id) - weight(s, a.id))[0];
  if (s.league) {
    const L = s.league, t = s.realms[L.target];
    L.members = L.members.filter(m => s.realms[m]?.alive && !allied(s, m, L.target));
    const over = L.why === 'size' ? share(s, L.target) < towering(s) * 0.72 : L.why === 'lanes' ? t?.toll !== 2 || s.day - L.since > 8 * YEAR : s.day - L.since > 4 * YEAR;
    if (!t?.alive || L.members.length < 2 || over) {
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
  if (all.length < 4 || (s.told.league ?? 0) > s.day) return;
  if (share(s, top.id) < towering(s)) { laneLeague(s, all); return; }
  const next = realmPower(s, all.filter(r => r !== top).sort((a, b) => realmPower(s, b.id) - realmPower(s, a.id))[0].id);
  if (realmPower(s, top.id) < next * 1.15) return;
  const boss = ruler(s, top);
  // Only those close enough to be next.
  const close = new Set(neighbours(s, top.id).flatMap(n => [n, ...neighbours(s, n)]));
  const afraid = all.filter(r => r !== top && !r.liege && close.has(r.id) && !allied(s, r.id, top.id) && !hostage(s, r.id, top.id) && (r.id !== s.player || s.autopilot) && opinion(s, ruler(s, r), boss) < 25);
  if (afraid.length < 2) return;
  const lead = afraid.sort((a, b) => ruler(s, b).skills.guile * 3 - opinion(s, ruler(s, b), boss) - (ruler(s, a).skills.guile * 3 - opinion(s, ruler(s, a), boss)))[0];
  s.league = { target: top.id, leader: lead.id, members: afraid.map(r => r.id), since: s.day, why: 'size' };
  log(s, 'world', `${fullName(s, ruler(s, lead))} gathers a League against ${top.name}: ${afraid.map(r => r.name).join(', ')}.`, true);
  if (s.autopilot) return;
  if (top.id === s.player) queueEvent(s, 'leagueAgainst', { leader: lead.id });
  else if (close.has(s.player)) queueEvent(s, 'leagueInvite', { leader: lead.id, target: top.id });
}

/** Nobody has to be big to be hated: three houses cut off by the same gates will do. */
function laneLeague(s: State, all: Realm[]): void {
  for (const t of all) {
    if (t.toll !== 2 || t.liege) continue;
    const hurt = choked(s, t.id).filter(r => !r.liege && !allied(s, r.id, t.id) && !hostage(s, r.id, t.id) && (r.id !== s.player || s.autopilot));
    if (hurt.length < 3 || !chance(s, 0.35)) continue;
    const lead = hurt.sort((a, b) => ruler(s, b).skills.guile + ruler(s, b).skills.charm - ruler(s, a).skills.guile - ruler(s, a).skills.charm)[0];
    s.league = { target: t.id, leader: lead.id, members: hurt.map(r => r.id), since: s.day, why: 'lanes' };
    log(s, 'world', `${fullName(s, ruler(s, lead))} calls a coalition to open the lanes of ${t.name}: ${hurt.map(r => r.name).join(', ')}.`, t.id === s.player);
    if (t.id === s.player && !s.autopilot) queueEvent(s, 'lanesAsk', { leader: lead.id });
    else {
      const c = ruler(s, t), force = hurt.reduce((n, r) => n + realmPower(s, r.id), 0);
      if (force > realmPower(s, t.id) * (has(c, 'proud') ? 1.6 : 1)) { s.told[`gates${t.id}`] = s.day + 25 * YEAR; setToll(s, t, 1); log(s, 'world', `${t.name} opens its gates again, for a toll.`); }
      if (!s.autopilot && choked(s, t.id).some(r => r.id === s.player)) queueEvent(s, 'leagueInvite', { leader: lead.id, target: t.id });
    }
    return;
  }
}
/** Greedy rulers live off the road, a few proud ones shut it. */
function tolls(s: State, r: Realm): void {
  const c = ruler(s, r), hard = (has(c, 'proud') || has(c, 'cruel')) && (c.motive === 'crown' || c.motive === 'vengeance') && c.id % 3 === 0;
  const want = hard && !(s.league?.target === r.id) && (s.told[`gates${r.id}`] ?? 0) < s.day ? 2 : c.motive === 'wealth' || has(c, 'greedy') || has(c, 'ambitious') ? 1 : 0;
  if (r.toll !== want && chance(s, 0.15)) r.toll = want;
}

function smallHouses(s: State): void {
  for (const r of realmList(s)) {
    if (r.id === s.player || r.liege || held(s, r.id).length > 2 || warsOf(s, r.id).length || s.day - r.born < 4 * YEAR) continue;
    if (realmList(s).filter(x => !x.liege).length <= Math.max(4, s.houses * 0.55)) return;
    const boss = ruler(s, r), mine = realmPower(s, r.id);
    const big = neighbours(s, r.id).map(id => s.realms[id]).filter(n => !n.liege && realmPower(s, n.id) > 2.6 * mine && vassals(s, n.id).length < crownReach(s, n) && opinion(s, boss, ruler(s, n)) > -25)
      .sort((a, b) => opinion(s, boss, ruler(s, b)) - opinion(s, boss, ruler(s, a)))[0];
    if (!big || !chance(s, has(boss, 'proud') ? 0.06 : 0.16)) continue;
    if (big.id === s.player && !s.autopilot) {
      if ((s.told[`kneel${r.id}`] ?? 0) < s.day) { s.told[`kneel${r.id}`] = s.day + 6 * YEAR; queueEvent(s, 'fealty', { realm: r.id }); }
    } else submit(s, r, big, true);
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
    for (const f of s.fleets.slice()) if (f.levy && hostOf(f)[id]) { const g = leaveHost(s, f, [id]); if (g) { l.guard += points(g.ships); s.fleets = s.fleets.filter(x => x !== g); } }
    const c = s.chars[id];
    for (const o of court(s, old.id)) if (o.id === id || (o.spouse === id && !old.lords[o.id] && old.ruler !== o.id) || ((o.father === id || o.mother === id) && !old.lords[o.id] && old.ruler !== o.id)) { o.realm = me.id; }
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
  const all = realmList(s).filter(r => !r.liege);
  const top = all.slice().sort((a, b) => realmPower(s, b.id) - realmPower(s, a.id))[0];
  const second = all.filter(r => r !== top).reduce((n, r) => Math.max(n, realmPower(s, r.id)), 0);
  const big = share(s, top.id);
  // There is always somebody out there of your own size, so there is always somewhere to go next.
  const mine = top.id === s.player && !s.autopilot && big > 0.22 && realmPower(s, top.id) > 1.5 * second;
  if (!(big > 0.46 || all.length < 4 || mine || (big > 0.36 && realmPower(s, top.id) > 2.4 * second))) return;
  s.told.gate = s.day + (mine ? 10 : 14) * YEAR;
  const r = openSector(s, Math.max(1100, realmPower(s, top.id) * 0.95));
  if (!s.autopilot) queueEvent(s, 'farGate', { realm: r.id });
}

// ---- Clock ------------------------------------------------------------------------------

export function politicsTick(s: State): void {
  const day = Math.floor(s.day);
  for (const r of realmList(s)) {
    if (day % 3 === r.id % 3) fleetAI(s, r);
    if (day % 30 === r.id % 30) {
      if (auto(s, r)) { delegate(s, r); organise(s, r); build(s, r); foreign(s, r); tuneTaxes(s, r); if (!r.liege) tolls(s, r); }
      if (r.alive) plots(s, r);
      if (r.alive && r.liege) vassalTick(s, r);
      if (r.alive) crownTick(s, r, auto(s, r));
    }
  }
  if (day % SURVEY === 13) survey(s);
  if (day % 2 === 0) guardTick(s);
  if (day % 30 === 19) { raiders(s); promises(s); }
  if (day % 10 === 0) peaceTalks(s);
  if (day % 30 === 11) league(s);
  if (day % 30 === 27) exileTick(s);
  if (day % 60 === 23) { smallHouses(s); comeback(s); }
  if (day % YEAR === 57) farGate(s);
  if (day % 20 === 7) wards(s);
}
/** Anyone who died, was taken or changed sides gives up their command. Runs last each day. */
export function commandTick(s: State): void {
  const day = Math.floor(s.day);
  for (const id in s.realms) {
    const r = s.realms[id];
    if (!r.alive || r.reaver) continue;
    for (const p of POST_IDS) {
      const c = seated(s, r, p);
      if (r.council[p] && (!c || c.id === r.ruler || !adult(s, c))) r.council[p] = 0;
      // Other houses fill their seats by themselves.
      if (!r.council[p] && day % 30 === r.id % 30 && (auto(s, r) || r.autoBuild?.council !== false)) { const b = bestFor(s, r, p); if (b) { if (auto(s, r)) r.council[p] = b.id; else seat(s, r, p, b.id); } }
    }
  }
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

