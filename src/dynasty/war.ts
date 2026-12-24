// Wars, sieges, battles and their consequences, peace terms, and realms
// splitting or joining. Nothing here has a cooldown on conquest: what limits a
// winner is supply, lords, and the League (see politics.ts).

import {
  JUMP, YEAR, adult, alive, allied, chance, clamp, crown, enemiesOf, serves, pact, place, vassals, TITAN, alloyCost, screened, WING_SIZE, fleetPower, fullName, has, held, hostile, isLord, isRuler, jumps, log,
  near, points, queueEvent, realmPower, rnd, ruler, shipCount, supplyCap, supplyFrac, warBetween,
  type Char, type Fleet, type Goal, type Pending, type Realm, type Side, type State, type Sys, type War,
  neighbours,
} from './core.ts';
import { CLAIM, laneKey, tidy } from './economy.ts';
import { bestCommander, buildWings, makeFleet, makeRealm } from './gen.ts';
import { COLORS, children, court, kill, remember, type Reason } from './people.ts';
import { stationThought } from './station.ts';
import { bombard, callGarrison, covered, coverFort, fleetRoute, foldGarrisons, gate, siegeForecast } from './worlds.ts';
import { ANGER } from './order.ts';
import { installRuler } from './houses.ts';
import { answers, submit, unbind } from './vassals.ts';
import { turnVassals } from './compact.ts';
import { bestPromise, claimOn, throneCost } from './claims.ts';
import { dropDeals, guards } from './deals.ts';
import { fearful, raids, takeNote, torn } from './pacts.ts';
import { welcome } from './culture.ts';
import { digIn, holdout, digger, yearsText } from './ground.ts';

export const sideOf = (w: War, r: number): 1 | -1 | 0 => (w.att.includes(r) ? 1 : w.def.includes(r) ? -1 : 0);
/** War score from realm r's point of view. */
export const favour = (w: War, r: number) => w.score * sideOf(w, r);

export function goalText(s: State, w: War): string {
  const g = w.goal;
  if (g.kind === 'claim') return `for ${s.systems[g.sys].name}`;
  if (g.kind === 'avenge') return `to avenge ${s.chars[g.who]?.name ?? 'the dead'}`;
  if (g.kind === 'fealty') return 'to make them kneel';
  if (g.kind === 'throne') return `to put ${s.chars[g.who]?.name ?? 'somebody else'} on the throne`;
  if (g.kind === 'freedom') return 'for independence';
  return 'of the League';
}
export const warName = (s: State, w: War) => `${s.realms[w.att[0]].name} against ${s.realms[w.def[0]].name}, ${goalText(s, w)}`;

export function startWar(s: State, att: number, def: number, goal: Goal): War | null {
  if (att === def || warBetween(s, att, def)) return null;
  const a = s.realms[att], d = s.realms[def];
  if (!a.alive || !d.alive) return null;
  if (serves(s, att, def)) unbind(a);
  else if (serves(s, def, att)) {
    unbind(d);
    for (const r of vassals(s, att)) remember(s, ruler(s, r), ruler(s, a), -25, `Turned on ${d.name}, who was sworn to them`, 12);
  } else if (crown(s, att) === crown(s, def)) return null;
  const w: War = { id: s.next++, att: [att], def: [def], goal, score: 0, start: s.day, battles: [] };
  if (pact(s, att, def)) {
    s.pacts = s.pacts.filter(p => !(p.includes(att) && p.includes(def)));
    for (const r of Object.values(s.realms)) if (r.alive && !r.reaver && r.id !== att) remember(s, ruler(s, r), ruler(s, a), -25, `Broke a sworn pact with ${d.name}`, 15);
  }
  s.wars.push(w);
  if (goal.kind === 'claim' || goal.kind === 'fealty' || goal.kind === 'throne') { a.began = [...(a.began ?? []).slice(-5), s.day]; takeNote(s, a, d); }
  dropDeals(s, att, def);
  a.lastWar = d.lastWar = s.day;
  if (goal.kind !== 'freedom') remember(s, ruler(s, d), ruler(s, a), -15, 'Declared war on us', 8);
  log(s, 'war', `War: ${warName(s, w)}.`, att === s.player || def === s.player);
  // A coalition finds friends under the target's own crown.
  if (goal.kind === 'league') for (const id of turnVassals(s, d)) joinWar(s, w, id, 1);
  // Vassals follow their oath, and whoever holds the attacked house's oath has to protect it.
  callVassals(s, w, att, 1); callVassals(s, w, def, -1);
  for (let top = s.realms[d.liege]; top?.alive; top = s.realms[top.liege]) { if (top.id === s.player && !s.autopilot) queueEvent(s, 'callToArms', { war: w.id, ally: def, foe: att }); else if (!hostage(s, top.id, att)) joinWar(s, w, top.id, -1); }
  for (const g of guards(s, def)) {
    if (!s.realms[g]?.alive || sideOf(w, g) || crown(s, g) === crown(s, att)) continue;
    if (g === s.player && !s.autopilot) queueEvent(s, 'callToArms', { war: w.id, ally: def, foe: att }); else joinWar(s, w, g, -1);
  }
  // A strong claimant in the enemy's camp: vassals change sides, governors start to think.
  if (goal.kind === 'throne') {
    const strong = !!claimOn(s.chars[goal.who], def)?.strong;
    for (const id in d.lords) d.lords[id].plot = clamp(d.lords[id].plot + (strong ? 26 : 14), 0, 95);
    if (strong) for (const id of turnVassals(s, d)) joinWar(s, w, id, 1);
  }
  // Friends of the defender come first; the attacker's only if they truly like them.
  for (const r of Object.values(s.realms)) {
    if (!r.alive || r.reaver || w.att.includes(r.id) || w.def.includes(r.id) || crown(s, r.id) === crown(s, att) || crown(s, r.id) === crown(s, def)) continue;
    if (s.league && s.league.target === def && s.league.members.includes(att) && s.league.members.includes(r.id)) { joinWar(s, w, r.id, 1); continue; }
    // A vassal's quarrel does not set its crown's friends against it.
    if (a.liege && pact(s, r.id, crown(s, att))) continue;
    // Sworn to both: whoever attacks one friend loses the other, or shows what the pact was worth.
    if (pact(s, r.id, def) && pact(s, r.id, att)) {
      if (r.id === s.player && !s.autopilot) queueEvent(s, 'callToArms', { war: w.id, ally: def, foe: att });
      else if (goal.kind !== 'freedom' && torn(s, r, a, d) && !hostage(s, r.id, att)) { joinWar(s, w, r.id, -1); remember(s, ruler(s, r), ruler(s, a), -20, `Attacked ${d.name}, who was sworn to us both`, 10); }
      else { s.pacts = s.pacts.filter(p => !(p.includes(r.id) && p.includes(def))); remember(s, ruler(s, d), ruler(s, r), -20, 'Left me to fight alone', 10); }
      continue;
    }
    if (allied(s, r.id, def) && !allied(s, r.id, att) && !hostage(s, r.id, att)) {
      if (r.id === s.player && !s.autopilot) queueEvent(s, 'callToArms', { war: w.id, ally: def, foe: att });
      else if (r.weary < 60) joinWar(s, w, r.id, -1);
    } else if (allied(s, r.id, att) && !allied(s, r.id, def) && goal.kind !== 'freedom' && !hostage(s, r.id, def)) {
      if (r.id === s.player && !s.autopilot) queueEvent(s, 'callToArms', { war: w.id, ally: att, foe: def });
      else if (r.weary < 30 && chance(s, 0.4)) joinWar(s, w, r.id, 1);
    }
  }
  // The next in line does not always wait for its turn.
  if ((goal.kind === 'claim' || goal.kind === 'fealty') && raids(s, a) > 1) for (const r of fearful(s, a, d)) if (!sideOf(w, r.id) && !hostage(s, r.id, att) && chance(s, FEAR)) { log(s, 'war', `${r.name} fears to be next.`, att === s.player); joinWar(s, w, r.id, -1); }
  // Nobody finds out from a line in a list that they are at war.
  if (sideOf(w, s.player) && (att !== s.player || w.def.length > 1)) news(s, w, 0);
  return w;
}
/** Tell the player about a war of theirs: that it began (0), or who came into it. */
function news(s: State, w: War, who: number): void {
  if (!s.autopilot && !s.events.some(e => e.kind === 'warNews' && e.d.war === w.id)) queueEvent(s, 'warNews', { war: w.id, who });
}
/** Chance that a realm which could be next comes to the help of its neighbour. */
export const FEAR = 0.4;
function callVassals(s: State, w: War, r: number, side: 1 | -1): void {
  for (const v of vassals(s, r)) if (!sideOf(w, v.id) && answers(s, v, side === -1)) joinWar(s, w, v.id, side);
}
export function joinWar(s: State, w: War, r: number, side: 1 | -1): void {
  if (sideOf(w, r)) return;
  const foes = side === 1 ? w.def : w.att, mates = side === 1 ? w.att : w.def;
  if (mates.some(m => warBetween(s, m, r)) || foes.some(f => crown(s, f) === crown(s, r))) return;
  // A vassal does not fight its crown's friends in somebody else's war.
  const top = crown(s, r);
  if (top !== r && !sideOf(w, top) && foes.some(f => pact(s, top, crown(s, f)))) return;
  s.pacts = s.pacts.filter(p => !(p.includes(r) && foes.some(f => p.includes(f))));
  for (const f of foes) dropDeals(s, r, f);
  // The crown speaks for its vassals, at the peace table too.
  if (s.realms[mates[0]]?.liege === r) mates.unshift(r); else mates.push(r);
  s.realms[r].lastWar = s.day;
  log(s, 'war', `${s.realms[r].name} joins on the side of ${s.realms[mates[0] === r ? mates[1] : mates[0]].name}.`, w.att.concat(w.def).includes(s.player));
  // Vassals of somebody already in it come with their crown, and are not news.
  if (w.start < s.day && r !== s.player && sideOf(w, s.player) === -side && !mates.includes(crown(s, r))) news(s, w, r);
  callVassals(s, w, r, side);
}
/** One realm steps out of a war. If nobody is left on a side, it is over. */
export function quitWar(s: State, w: War, r: number): void {
  w.att = w.att.filter(x => x !== r); w.def = w.def.filter(x => x !== r);
  if (!w.att.length || !w.def.length) s.wars = s.wars.filter(x => x !== w);
  for (const y of s.systems) if (y.occ && y.owner && !hostile(s, y.occ, y.owner)) y.occ = 0;
  for (const f of s.fleets.slice()) if (f.levy && !enemiesOf(s, f.realm).length) disband(s, f);
}

/** Is someone of realm `a`'s ruling house a ward of realm `b`? Then a will not attack b. */
export function hostage(s: State, a: number, b: number): Char | undefined {
  for (const id in s.chars) {
    const c = s.chars[id];
    if (!c.died && c.heldBy === b && c.dyn === s.realms[a].dyn) return c;
  }
  return undefined;
}

// ---- Lords' banners ---------------------------------------------------------

/** What each lord sent to this fleet. */
export const hostOf = (f: Fleet): Record<number, number> => f.host ?? (f.levy ? { [f.levy]: 1 } : {});
export const raised = (s: State, id: number) => s.fleets.some(f => f.levy && hostOf(f)[id]);
/** The banners of many lords ride as one host, not as ten little ones. */
export function raiseHost(s: State, r: Realm, ids: number[]): Fleet | null {
  const come = ids.filter(id => r.lords[id]?.guard >= 60 && !raised(s, id) && s.systems.some(y => y.lord === id && y.owner === r.id && !y.occ)).sort((a, b) => r.lords[b].guard - r.lords[a].guard);
  const total = come.reduce((n, id) => n + r.lords[id].guard, 0);
  if (total < 110) return null;
  const lead = come[0], c = s.chars[lead], at = s.systems.filter(y => y.lord === lead && y.owner === r.id && !y.occ).sort((a, b) => b.rich - a.rich)[0];
  const f = makeFleet(s, r.id, at.id, buildWings(r.doctrine, total), {
    name: come.length > 1 ? 'The Banners' : `${s.dyns[c.dyn].name} Banners`, levy: lead, host: Object.fromEntries(come.map(id => [id, r.lords[id].guard])),
    cmd: adult(s, c) && !c.heldBy && !s.fleets.some(q => q.cmd === lead) ? lead : 0,
  });
  for (const id of come) r.lords[id].guard = 0;
  return f;
}
/** Some lords take their part of a host and go. Returns their ships as a fleet of their own (null = none there). */
export function leaveHost(s: State, f: Fleet, ids: number[]): Fleet | null {
  const h = hostOf(f), all = Object.values(h).reduce((a, b) => a + b, 0), part = ids.reduce((n, id) => n + (h[id] ?? 0), 0) / Math.max(1e-9, all);
  if (part <= 0) return null;
  if (part > 0.999) return f;
  const g = makeFleet(s, f.realm, f.sys, new Array(10).fill(0), { levy: ids.find(id => h[id])!, name: f.name, path: f.path.slice(), t: f.t, came: f.came, worn: f.worn });
  for (let c = 1; c < f.wings.length; c++) {
    const k = Math.round(f.wings[c] * part), n = f.wings[c] ? (f.ships[c] * k) / f.wings[c] : 0;
    g.wings[c] = k; g.ships[c] = n; f.wings[c] -= k; f.ships[c] -= n;
  }
  g.supply = f.supply * part; f.supply -= g.supply;
  g.host = {};
  for (const id of ids) if (h[id]) { g.host[id] = h[id]; delete h[id]; }
  if (!f.host || !h[f.levy]) f.levy = Number(Object.keys(h)[0]);
  f.host = h;
  if (ids.includes(f.cmd)) f.cmd = 0;
  s.fleets = s.fleets.filter(x => shipCount(x) >= 0.5 || (x !== f && x !== g));
  return s.fleets.includes(g) ? g : null;
}
export function raiseLevy(s: State, r: Realm, id: number): Fleet | null {
  const l = r.lords[id], c = s.chars[id];
  if (!l || l.guard < 110 || raised(s, id)) return null;
  const lands = s.systems.filter(y => y.lord === id && y.owner === r.id && !y.occ);
  if (!lands.length) return null;
  const at = lands.sort((a, b) => b.rich - a.rich)[0];
  const wings = buildWings(r.doctrine, l.guard);
  l.guard = 0;
  return makeFleet(s, r.id, at.id, wings, {
    name: `${s.dyns[c.dyn].name} Banners`, levy: id, cmd: adult(s, c) && !c.heldBy && !s.fleets.some(f => f.cmd === id) ? id : 0,
  });
}
export function disband(s: State, f: Fleet): void {
  const h = hostOf(f), all = Object.values(h).reduce((a, b) => a + b, 0), r = s.realms[f.realm];
  for (const id in h) { const l = r?.lords[Number(id)]; if (l) l.guard += (points(f.ships) * h[id]) / Math.max(1e-9, all); }
  s.fleets = s.fleets.filter(x => x !== f);
}

// ---- Sieges and claims --------------------------------------------------------

export const siegeDays = (s: State, id: number) => {
  const y = s.systems[id], r = s.realms[y.owner];
  if (y.occ) return 5;
  return y.owner ? 8 + 2 * y.bastion + (r?.seat === id ? 12 : 0) : 6;
};

/** Days until a fortress takes back an occupied world nobody guards. */
export const RETAKE = 10;
export function siegeTick(s: State): void {
  for (const y of s.systems) {
    const here = s.fleets.filter(f => f.sys === y.id && !f.path.length && !f.rout);
    if (!here.length) {
      // An occupied world under the guns of our own fortress does not stay lost once nobody guards it.
      if (y.occ && y.owner > 0 && covered(s, { ...y, occ: 0, bastion: 0 }, y.occ)) {
        if (++y.siege < RETAKE) continue;
        if (y.owner === s.player || y.occ === s.player) log(s, 'war', `Troops from the fortress next door take ${y.name} back.`, true);
        y.occ = 0; y.siege = 0; continue;
      }
      if (y.siege && y.garr > 0 && y.owner === s.player && !y.occ) log(s, 'war', `The siege of ${y.name} is broken off. ${Math.round(y.garr)} of the garrison still stand.`, true);
      y.siege = y.garr > 0 ? 0 : Math.max(0, y.siege - 2); continue;
    }
    const holder = y.occ || y.owner;
    const mates = here.filter(f => holder && !hostile(s, f.realm, holder) );
    const foes = here.filter(f => (holder ? hostile(s, f.realm, holder) && !s.realms[f.realm].reaver : !s.realms[f.realm].reaver));
    if (!foes.length || (holder && mates.some(m => foes.some(f => hostile(s, m.realm, f.realm)))) || here.some(f => foes.some(g => hostile(s, f.realm, g.realm)))) {
      y.siege = Math.max(0, y.siege - 2); continue;
    }
    // A lord under attack raises whatever they have.
    if (!y.occ && y.lord && y.siege === 0) {
      const f = raiseLevy(s, s.realms[y.owner], y.lord);
      if (f) { f.sys = y.id; continue; }
    }
    // Walls first: nothing falls while its garrison stands, and every day costs the besiegers ships.
    if (y.owner && !y.occ && y.garr > 0) {
      const by = s.realms[foes[0].realm];
      const come = foes.reduce((n, f) => n + fleetPower(s, f), 0), real = come > y.garr * 0.2;
      if (real && !y.siege && (y.owner === s.player || by.id === s.player)) {
        const q = siegeForecast(y, come);
        log(s, 'war', `${by.name} lays siege to ${y.name}. ${q.wins ? `The garrison can hold about ${q.days} days.` : 'The garrison should hold.'}`, true);
      }
      // A few stragglers are shot down without anyone calling it a siege.
      y.siege = real ? 1 : 0;
      const before = foes.reduce((n, f) => n + points(f.ships), 0), loss = bombard(s, y, foes), w = warBetween(s, by.id, y.owner);
      const pain = (before * loss) / Math.max(500, realmPower(s, by.id));
      if (w) w.score = clamp(w.score + pain * 26 * sideOf(w, y.owner), -100, 100);
      by.weary = clamp(by.weary + pain * 20, 0, 100);
      for (const f of foes) { f.worn = Math.min(1, f.worn + 0.004); tidy(s, f); }
      if (!y.garr && (y.owner === s.player || by.id === s.player)) { const h = holdout(s, y); if (!h) log(s, 'war', `The garrison of ${y.name} is spent. It falls within ${siegeDays(s, y.id)} days unless a fleet comes.`, true); }
      continue;
    }
    // The fortress next door has to be broken first.
    if (y.owner && !y.occ && covered(s, y, foes[0].realm)) { y.siege = 0; continue; }
    // Capitals, and worlds that prepared for it, go on without an orbit.
    if (y.owner && !y.occ && digIn(s, y, foes)) {
      y.siege = 1; y.job = null;
      for (const f of foes) { const r = s.realms[f.realm]; r.weary = clamp(r.weary + (points(f.ships) / Math.max(500, realmPower(s, r.id))) * 0.012, 0, 100); }
      continue;
    }
    y.siege++;
    if (y.siege < siegeDays(s, y.id)) continue;
    y.siege = 0;
    const by = foes[0].realm, mine = by === s.player || y.owner === s.player;
    if (!y.owner) {
      // An outpost has to be paid for. Until then the fleet just sits there.
      const r = s.realms[by];
      if (r.alloy < CLAIM.alloy || r.credits < CLAIM.credits) { y.siege = siegeDays(s, y.id) - 1; continue; }
      r.alloy -= CLAIM.alloy; r.credits -= CLAIM.credits;
      y.owner = by;
      log(s, 'realm', `${s.realms[by].name} claims ${y.name}.`, mine);
    } else if (y.occ) {
      const free = by === y.owner || !hostile(s, by, y.owner);
      y.occ = free ? 0 : by;
      log(s, 'war', free ? `${y.name} is liberated.` : `${s.realms[by].name} takes over the occupation of ${y.name}.`, mine);
    } else fallWorld(s, y, by);
  }
}
/** An enemy moves in. It stays theirs only if the peace says so. */
export function fallWorld(s: State, y: Sys, by: number, how = ''): void {
  y.occ = by; y.siege = 0;
  y.pile = 0; y.garr = 0; y.job = null;
  if (y.bastion > 1) y.bastion--;
  if (y.depot > 0) y.depot = Math.floor(y.depot / 2);
  log(s, 'war', how ? `${y.name} ${how}. ${s.realms[by].name} moves in.` : `${y.name} falls to ${s.realms[by].name}.`, by === s.player || y.owner === s.player);
  const w = warBetween(s, by, y.owner);
  if (w) w.score = clamp(w.score + (how ? 14 : 6) * sideOf(w, by), -100, 100);
}

// ---- Battles ------------------------------------------------------------------

/** Each extra direction a side attacks from is worth this much. */
export const CROSSFIRE = 0.1;
export const crossfire = (d: Side) => Math.min(2, new Set(d.help.map(h => h.sys).filter(id => id !== d.from)).size) * CROSSFIRE;

/**
 * Fleets that march to the sound of the guns: friends standing next door, or already on
 * their way in, fight in this battle too. Anyone facing an enemy of their own stays put.
 */
function helpers(s: State, realm: number, foe: number, sys: number, lane?: [number, number]): Fleet[] {
  // Out on a lane, help comes from either end of it.
  const close = (f: Fleet) => (lane ? lane.includes(f.sys) && (!f.path.length || lane.includes(f.path[0])) : f.sys !== sys && jumps(s, f.sys, sys) === 1 && (!f.path.length || f.path[0] === sys));
  return s.fleets.filter(f => !f.rout && close(f) && shipCount(f) >= 1
    && !s.realms[f.realm].reaver && supplyFrac(f) > 0.1 && f.worn < 0.85
    && (f.realm === realm || (allied(s, f.realm, realm) && !!warBetween(s, f.realm, foe)))
    && !s.fleets.some(o => o.sys === f.sys && !o.rout && (!lane || o.t === 0) && hostile(s, o.realm, f.realm)));
}
function makeSide(s: State, realm: number, main: Fleet[], sys: number, foe: number, lane?: [number, number]): Side {
  const extra = helpers(s, realm, foe, sys, lane).filter(f => !main.includes(f)), fleets = [...main, ...extra], help = extra.map(f => ({ id: f.id, sys: f.sys }));
  const lead = fleets.slice().sort((a, b) => (a.fort ? 1 : 0) - (b.fort ? 1 : 0) || (alive(s.chars[b.cmd]) ? 1 : 0) - (alive(s.chars[a.cmd]) ? 1 : 0) || points(b.ships) - points(a.ships))[0];
  const y = s.systems[sys];
  const home = !lane && y.owner && !y.occ && fleets.some(f => f.realm === y.owner) ? 1 + 0.04 * y.bastion : 1;
  const d: Side = { realm, fleets: fleets.map(f => f.id), cmd: lead.cmd, power: 0, help, ...(lane ? { from: main[0].sys } : {}) };
  d.power = fleets.reduce((n, f) => n + fleetPower(s, f), 0) * home * (1 + crossfire(d));
  return d;
}

/** Find the next clash. The player's own battles pause the world instead of resolving. */
export function battleTick(s: State): void {
  const bySys = new Map<number, Fleet[]>();
  for (const f of s.fleets) if (!f.rout && f.t === 0 && shipCount(f) >= 1) bySys.set(f.sys, [...(bySys.get(f.sys) ?? []), f]);
  for (const [sys, list] of bySys) {
    if (list.length < 2) continue;
    let pair: [Fleet, Fleet] | null = null;
    for (const f of list) { const g = list.find(o => hostile(s, f.realm, o.realm)); if (g) { pair = [f, g]; break; } }
    if (!pair) continue;
    const [f, g] = pair[1].realm === s.player ? [pair[1], pair[0]] : pair;
    const [a, b] = split(s, f, g, list);
    // Under the guns of a wall its garrison fights too.
    const y = s.systems[sys], ours = (x: Fleet) => x.realm === y.owner || allied(s, x.realm, y.owner);
    const hold = [a, b].find(d => d.some(ours));
    if (y.owner > 0 && hold && (hold === a ? b : a).some(x => hostile(s, x.realm, y.owner))) { const c = callGarrison(s, y); if (c) hold.push(c); }
    if (clash(s, sys, a, b, f.realm, g.realm)) return;
  }
  // Then the fleets that ran into each other between systems.
  const lanes = new Map<string, Fleet[]>();
  for (const f of s.fleets) if (!f.rout && f.path.length && shipCount(f) >= 1) { const k = laneKey(f); lanes.set(k, [...(lanes.get(k) ?? []), f]); }
  for (const all of lanes.values()) {
    // An earlier fight today may have changed who is still here.
    const list = all.filter(f => !f.rout && f.path.length && s.fleets.includes(f));
    const pair = list.flatMap(f => list.filter(g => touch(f, g) && hostile(s, f.realm, g.realm)).map(g => [f, g]))[0];
    if (!pair) continue;
    const [f, g] = pair[1].realm === s.player ? [pair[1], pair[0]] : pair;
    const lane: [number, number] = [f.sys, f.path[0]], pos = (x: Fleet) => (x.sys === lane[0] ? x.t : JUMP - x.t);
    // Whoever is within a day and a half of the spot is in it from the start.
    const [a, b] = split(s, f, g, [f, g, ...list.filter(x => x !== f && x !== g && Math.abs(pos(x) - pos(f)) <= 1.5)]);
    if (clash(s, pos(f) < JUMP / 2 ? lane[0] : lane[1], a, b, f.realm, g.realm, lane)) return;
  }
}
/** Two fleets on the same lane that are close enough to shoot. */
const touch = (f: Fleet, g: Fleet) => f !== g && f.t > 0 && g.t > 0 && (f.sys === g.sys ? Math.abs(f.t - g.t) < 0.2 : f.t + g.t > JUMP - 0.01);
/** Who stands with f and who with g. */
function split(s: State, f: Fleet, g: Fleet, list: Fleet[]): [Fleet[], Fleet[]] {
  const a = list.filter(x => x.realm === f.realm || (hostile(s, x.realm, g.realm) && !hostile(s, x.realm, f.realm) && x.realm !== g.realm));
  return [a, list.filter(x => !a.includes(x) && (x.realm === g.realm || (hostile(s, x.realm, f.realm) && !hostile(s, x.realm, g.realm))))];
}
/** Fight it out, or stop the clock if it is the player's to command (then this is true). */
function clash(s: State, sys: number, a: Fleet[], b: Fleet[], ra: number, rb: number, lane?: [number, number]): boolean {
  // The player leads their side if any of their ships are in it.
  const aLead = a.some(x => x.realm === s.player) ? s.player : ra, bLead = b.some(x => x.realm === s.player) ? s.player : rb;
  let p: Pending = { sys, a: makeSide(s, aLead, a, sys, rb, lane), b: makeSide(s, bLead, b, sys, ra, lane), day: s.day, ...(lane ? { lane } : {}) };
  if (bLead === s.player) p = { ...p, a: p.b, b: p.a };
  if (p.a.realm === s.player && !s.autopilot) { s.battle = p; return true; }
  finishBattle(s, p, autoResolve(s, p));
  return false;
}

export interface Outcome {
  /** 0 = side a won, 1 = side b. */
  winner: 0 | 1;
  /** Ships left per class for each side. */
  left: [number[], number[]];
  /** Whether each side lost its flagship. */
  flag: [boolean, boolean];
}
export function sideShips(s: State, d: Side): number[] {
  const n = new Array(10).fill(0);
  for (const id of d.fleets) { const f = s.fleets.find(x => x.id === id); if (f) f.ships.forEach((v, c) => { n[c] += v; }); }
  return n;
}

/** Quick result for battles nobody is watching. Tuned against the real battle sim (see scripts/calibrate.ts). */
export function autoResolve(s: State, p: Pending): Outcome {
  const pa = p.a.power * screened(sideShips(s, p.a)) * (0.88 + rnd(s) * 0.24), pb = p.b.power * screened(sideShips(s, p.b)) * (0.88 + rnd(s) * 0.24);
  const w: 0 | 1 = pa >= pb ? 0 : 1;
  const q = clamp(Math.min(pa, pb) / Math.max(pa, pb, 1), 0, 1);
  const winLoss = 0.42 * Math.pow(q, 1.9), loseLoss = 0.76 + rnd(s) * 0.12;
  const cut = (ships: number[], loss: number) => ships.map(v => Math.max(0, v * (1 - clamp(loss * (0.8 + rnd(s) * 0.4), 0, 1))));
  const a = sideShips(s, p.a), b = sideShips(s, p.b);
  return {
    winner: w, left: [cut(a, w === 0 ? winLoss : loseLoss), cut(b, w === 1 ? winLoss : loseLoss)],
    flag: [chance(s, w === 0 ? 0.12 * q : 0.5), chance(s, w === 1 ? 0.12 * q : 0.5)],
  };
}

export interface Report {
  sys: number; lane?: [number, number]; won: boolean; winner: number; loser: number; before: [number, number]; after: [number, number];
  fate: { who: number; what: string }[]; loot: number; score: number;
  /** Fleet that covered the beaten side's retreat, and how many ships that saved. */
  cover: string; saved: number;
  /** Titans gone: the winner's and the loser's. */
  titans: [number, number];
}

export function finishBattle(s: State, p: Pending, o: Outcome): Report {
  s.battle = null;
  const sides = [p.a, p.b] as const;
  const win = sides[o.winner], lose = sides[1 - o.winner];
  const before = sides.map(d => sideShips(s, d)) as [number[], number[]];
  const at = place(s, p), battle = p.lane ? `battle ${at}` : `battle of ${s.systems[p.sys].name}`;
  // A second fleet close by is what turns a rout into a retreat.
  const li = 1 - o.winner, helping = new Set(lose.help.map(h => h.id));
  const lostBig = points(before[li]) - points(o.left[li]);
  const guard = s.fleets.filter(f => !lose.fleets.includes(f.id) && !f.rout && (f.realm === lose.realm || allied(s, f.realm, lose.realm)) && jumps(s, f.sys, p.sys) <= 2 && fleetPower(s, f) > lostBig * 0.2)
    .sort((a, b) => points(b.ships) - points(a.ships))[0];
  let saved = 0;
  const guns = guard ? undefined : coverFort(s, lose.realm, p.sys, r => allied(s, r, lose.realm));
  if ((guard || guns) && !s.realms[lose.realm].reaver) o.left[li] = o.left[li].map((v, c) => { const k = Math.max(0, before[li][c] - v) * 0.4; saved += k; return v + k; });
  const lostPts = [0, 1].map(i => points(before[i]) - points(o.left[i]));
  const lostFrac = [0, 1].map(i => lostPts[i] / Math.max(1, points(before[i])));
  const wr = s.realms[win.realm], lr = s.realms[lose.realm];
  const mine = win.realm === s.player || lose.realm === s.player;
  const names = sides.map(d => s.chars[d.cmd]);

  // Spread the survivors back over the fleets that fought.
  const big: [number, number] = [0, 0];
  sides.forEach((d, i) => {
    for (const id of d.fleets) {
      const f = s.fleets.find(x => x.id === id);
      if (!f) continue;
      f.ships = f.ships.map((v, c) => (before[i][c] > 0 ? (v * Math.min(o.left[i][c], before[i][c])) / before[i][c] : 0));
      f.supply *= 0.8;
      f.worn = clamp(f.worn + (i === o.winner ? 0.22 : 0.4) + lostFrac[i] * 0.4, 0, 1);
      big[i] += tidy(s, f)[TITAN];
      f.supply = Math.min(f.supply, supplyCap(f));
    }
  });
  let loot = 0;
  for (const id of lose.fleets) {
    const f = s.fleets.find(x => x.id === id);
    if (!f) continue;
    if (f.fort) continue;
    if (s.realms[f.realm].reaver) { s.fleets = s.fleets.filter(x => x !== f); continue; }
    // Those who came to help fall back to where they stood.
    if (scatter(s, f)) continue;
    if (!helping.has(id) || f.path.length) fallBack(s, f, p, win);
  }
  foldGarrisons(s);
  if (lr.reaver) { loot = Math.round(20 + points(before[1 - o.winner]) * 0.12); wr.credits += loot; wr.alloy += loot * 0.4; }

  const fate: Report['fate'] = [];
  const lc = names[1 - o.winner], wc = names[o.winner];
  if (alive(wc)) {
    wc.wins++;
    if (o.flag[o.winner] && chance(s, 0.3)) { fate.push({ who: wc.id, what: 'died winning it' }); kill(s, wc, `was killed winning the ${battle}`, lc?.id ?? 0); }
    else if (o.flag[o.winner]) { wc.scar = true; fate.push({ who: wc.id, what: 'was wounded' }); }
  }
  if (alive(lc) && !lr.reaver) {
    const roll = rnd(s);
    const [pk, pc] = wr.reaver ? [0.2, 0] : o.flag[1 - o.winner] ? [0.3, 0.45] : [0.04, 0.16];
    if (roll < pk) { fate.push({ who: lc.id, what: 'was killed' }); kill(s, lc, `was killed in the ${battle}`, wc?.id ?? wr.ruler); }
    else if (roll < pk + pc) { fate.push({ who: lc.id, what: 'was captured' }); capture(s, lc, wr); }
    else if (o.flag[1 - o.winner]) { lc.scar = true; fate.push({ who: lc.id, what: 'escaped, wounded' }); }
  }

  const w = warBetween(s, win.realm, lose.realm);
  let swing = 0;
  if (w) {
    const ref = Math.max(500, realmPower(s, lose.realm) + lostPts[1 - o.winner]);
    swing = Math.round(clamp(6 + (42 * lostPts[1 - o.winner]) / ref, 6, 40));
    w.score = clamp(w.score + swing * sideOf(w, win.realm), -100, 100);
    w.battles.push({ day: s.day, sys: p.sys, won: win.realm, text: `${wr.name} beat ${lr.name} ${at}` });
    if (ruler(s, lr)?.motive === 'glory') remember(s, ruler(s, lr), ruler(s, wr), 14, `Beat us fairly ${at}`, 10);
  }
  // A titan is years of work and the pride of a house. Everybody hears when one burns.
  sides.forEach((d, i) => {
    const n = big[i], r = s.realms[d.realm], by = s.realms[sides[1 - i].realm];
    if (!n || r.reaver) return;
    if (w) w.score = clamp(w.score + Math.min(30, 12 * n) * sideOf(w, by.id), -100, 100);
    r.weary = clamp(r.weary + 8 * n, 0, 100); r.renown = Math.max(0, r.renown - 10 * n); by.renown += 10 * n;
    if (r.id === s.player) stationThought(s, -14, `We lost ${n > 1 ? `${n} titans` : 'the titan'} ${at}`, 200);
    log(s, 'war', `${r.name} loses ${n > 1 ? `${n} titans` : 'a titan'} ${at}. The whole galaxy talks about it.`, r.id === s.player || by.id === s.player);
  });
  if (!lr.reaver) wr.renown += 4;
  lr.renown = Math.max(0, lr.renown - 3);
  if (!wr.reaver) wr.weary = clamp(wr.weary + lostFrac[o.winner] * 16, 0, 100);
  if (!lr.reaver) lr.weary = clamp(lr.weary + lostFrac[1 - o.winner] * 24, 0, 100);
  if (mine) {
    const won = win.realm === s.player;
    stationThought(s, won ? 10 : -8, won ? `We won ${at}` : `We were beaten ${at}`, 80);
    log(s, 'war', `${won ? 'Victory' : 'Defeat'} ${at}: ${wr.name} beat ${lr.name}${fate.length ? `. ${fate.map(f => `${s.chars[f.who].name} ${f.what}`).join('; ')}` : ''}.`, true);
  } else if (!wr.reaver && !lr.reaver) log(s, 'war', `${wr.name} beats ${lr.name} ${at}.`);
  return {
    sys: p.sys, ...(p.lane ? { lane: p.lane } : {}), won: win.realm === s.player, winner: win.realm, loser: lose.realm, fate, loot, score: swing, cover: saved >= 1 ? guard?.name ?? `The guns of ${guns!.name}` : '', saved: Math.round(saved), titans: [big[o.winner], big[1 - o.winner]],
    before: before.map(v => Math.round(v.reduce((a, b) => a + b, 0))) as [number, number],
    after: o.left.map(v => Math.round(v.reduce((a, b) => a + b, 0))) as [number, number],
  };
}

/** Below this a beaten fleet is finished as a fleet. */
export const REMNANT = 150;
/** What is left of a broken fleet slips home and is worth something to the yards. No little stacks wandering about. */
function scatter(s: State, f: Fleet): boolean {
  if (points(f.ships) >= REMNANT || !s.fleets.includes(f)) return false;
  const r = s.realms[f.realm];
  if (f.levy) { disband(s, f); return true; }
  const back = f.ships.reduce((n, v, c) => n + (v > 0 ? (v / WING_SIZE[c]) * alloyCost(c) * 0.5 : 0), 0);
  r.alloy += back;
  for (const q of s.station.people) if (q.fleet === f.id) q.fleet = 0;
  s.fleets = s.fleets.filter(x => x !== f);
  if (f.realm === s.player) log(s, 'war', `${f.name} is finished as a fleet. The survivors slip home${back >= 1 ? ` and bring back ${Math.round(back)} alloy worth of ships` : ''}.`, true);
  return true;
}
/** Fall back to the nearest friendly system without an enemy in it. */
export function retreat(s: State, f: Fleet): void {
  f.path = haven(s, f) ?? [near(s, f.sys).includes(f.came) ? f.came : near(s, f.sys)[0]];
  f.t = 0;
  f.rout = true;
}
/** The way to that system, starting from f.sys (null = there is none). */
function haven(s: State, f: Fleet): number[] | null {
  const r = s.realms[f.realm];
  let best: number[] | null = null;
  for (const y of s.systems) {
    if (y.id === f.sys || !(y.owner === f.realm || allied(s, y.owner, f.realm)) || y.occ) continue;
    if (s.fleets.some(o => o.sys === y.id && !o.rout && hostile(s, o.realm, f.realm))) continue;
    const p = fleetRoute(s, f, f.sys, y.id, () => 1);
    if (p && p.length && (!best || p.length - (y.id === r.seat ? 0.5 : 0) < best.length)) best = p;
  }
  return best;
}
/** Beaten or slipping away. Out on a lane there are only two ways to go: back, or on if the enemy is behind. */
function fallBack(s: State, f: Fleet, p: Pending, foe: Side): void {
  f.chase = 0;
  if (!p.lane || !f.path.length || !(f.t > 0) || !p.lane.includes(f.sys) || !p.lane.includes(f.path[0])) { retreat(s, f); return; }
  const them = s.fleets.filter(o => foe.fleets.includes(o.id) && o.t > 0 && o.path.length && p.lane!.includes(o.sys) && p.lane!.includes(o.path[0]));
  const on = them.length > 0 && them.every(o => o.sys === f.sys && o.t <= f.t), back = f.sys, end = f.path[0];
  if (!on) { f.sys = end; f.t = Math.min(JUMP - 0.01, JUMP - f.t); }
  const to = on ? end : back, y = s.systems[to];
  // Behind our own wall is far enough. Otherwise keep going, or the winners catch up at the first stop.
  const safe = gate(y) && !y.occ && (y.owner === f.realm || allied(s, y.owner, f.realm));
  const more = safe ? [] : haven(s, { ...f, sys: to, came: f.sys, path: [] }) ?? [];
  f.path = [to, ...(more[0] === f.sys ? [] : more)];
  f.rout = true;
}
/** Slip away before a fight: costs some ships, keeps the fleet. */
export function withdraw(s: State, p: Pending): void {
  s.battle = null;
  for (const id of p.a.fleets) {
    const f = s.fleets.find(x => x.id === id);
    if (!f || f.fort || p.a.help.some(h => h.id === id)) continue;
    f.ships = f.ships.map(v => v * 0.93);
    f.worn = Math.min(1, f.worn + 0.08);
    tidy(s, f);
    if (s.fleets.includes(f)) fallBack(s, f, p, p.b);
  }
  foldGarrisons(s);
  const w = warBetween(s, p.a.realm, p.b.realm);
  if (w) w.score = clamp(w.score - 4 * sideOf(w, p.a.realm), -100, 100);
  log(s, 'war', `Your fleet slips away ${p.lane ? `from the fight ${place(s, p)}` : `from ${s.systems[p.sys].name}`}, losing its stragglers.`, true);
}

// ---- Captives -------------------------------------------------------------------

export function capture(s: State, c: Char, by: Realm): void {
  c.heldBy = by.id;
  c.ward = false;
  for (const f of s.fleets) if (f.cmd === c.id) f.cmd = 0;
  const home = s.realms[c.realm];
  if (by.id === s.player && !s.autopilot) { queueEvent(s, 'captive', { who: c.id }); return; }
  if (c.realm === s.player && !s.autopilot) { queueEvent(s, 'ransom', { who: c.id, by: by.id }); return; }
  // Between AI houses.
  const boss = ruler(s, by), roll = rnd(s);
  if ((has(boss, 'cruel') || boss.motive === 'vengeance') && roll < 0.3) {
    log(s, 'world', `${by.name} executes ${fullName(s, c)}.`);
    kill(s, c, `was executed by ${by.name}`, boss.id);
  } else if (roll < 0.6 && home.credits > 40) { home.credits -= 40; by.credits += 40; c.heldBy = 0; }
}
export function release(s: State, c: Char): void { c.heldBy = 0; c.ward = false; }

// ---- Peace ----------------------------------------------------------------------

export interface Terms { systems: number[]; tribute: boolean; ward: boolean; gold: boolean; kneel: boolean; /** Who takes their chair (0 = nobody). */ install?: number }
export const noTerms = (): Terms => ({ systems: [], tribute: false, ward: false, gold: false, kneel: false });

export function termCost(s: State, w: War, t: Terms, loser = 0): number {
  let n = 0;
  for (const id of t.systems) {
    const y = s.systems[id];
    const goal = w.goal.kind === 'claim' && w.goal.sys === id;
    n += (goal ? 10 : 14 + y.rich * 2) + (y.occ ? 0 : 20);
  }
  if (t.tribute) n += 12;
  if (t.ward) n += 14;
  if (t.gold) n += 10;
  if (t.kneel) n += 45;
  if (t.install) n += throneCost(s, w.goal, loser || w.def[0], t.install);
  return n;
}
/** Worlds that can change hands when this realm loses: its own except the seat, and those of vassals who fought beside it. */
export const spoils = (s: State, w: War, loser: number) => s.systems.filter(y => (y.owner === loser ? s.realms[loser].seat !== y.id : y.owner > 0 && serves(s, y.owner, loser) && sideOf(w, y.owner) === sideOf(w, loser)));
/** A vassal whose home world is signed away changes crowns with everything it has. */
export const turns = (s: State, id: number) => { const o = s.realms[s.systems[id].owner]; return o?.liege && o.seat === id ? o : undefined; };
export function canKneel(s: State, winner: number, loser: number): boolean {
  return held(s, loser).length <= 3 || realmPower(s, winner) > 2.2 * realmPower(s, loser) || (s.systems[s.realms[loser].seat].occ > 0 && realmPower(s, winner) > 1.2 * realmPower(s, loser));
}
export function wardFrom(s: State, r: Realm): Char | undefined {
  const boss = ruler(s, r);
  const kids = children(s, boss).filter(c => !c.died && !c.heldBy && c.realm === r.id && !isLord(s, c));
  return kids.sort((a, b) => a.born - b.born)[0] ?? court(s, r.id).find(c => c.dyn === r.dyn && !c.heldBy && c.id !== r.ruler && !isLord(s, c));
}

/** Would `loser` sign these terms? Positive total = yes. */
export function peaceReasons(s: State, w: War, winner: number, loser: number, t: Terms): Reason[] {
  const l = s.realms[loser], boss = ruler(s, l);
  const out: Reason[] = [];
  out.push({ v: Math.round(favour(w, winner)), text: 'How the war is going' });
  if (l.weary > 4) out.push({ v: Math.round(l.weary * 0.4), text: 'Tired of fighting' });
  const ratio = realmPower(s, winner) / Math.max(150, realmPower(s, loser));
  out.push({ v: Math.round(clamp((ratio - 1) * 12, -18, 18)), text: ratio >= 1 ? 'You have the bigger fleet' : 'They have the bigger fleet' });
  if (s.systems[l.seat].occ) out.push({ v: 25, text: 'Their home station is occupied' });
  // A world that holds out is a reason to go on: somebody may still come.
  const wall = s.systems.filter(y => y.land && y.owner === loser && !y.occ).sort((a, b) => b.land!.stock - a.land!.stock)[0];
  if (wall) out.push({ v: -Math.round((wall.id === l.seat ? 16 : 9) * Math.min(1, wall.land!.stock / 200) + 4 * Math.max(0, digger(s, l))), text: `${wall.name} still holds out, with food for ${yearsText(wall.land!.stock)}` });
  if (Object.values(s.chars).some(c => !c.died && c.heldBy === winner && !c.ward && c.dyn === l.dyn)) out.push({ v: 12, text: 'You hold one of their own' });
  if (has(boss, 'craven')) out.push({ v: 8, text: 'Craven' });
  if (has(boss, 'proud')) out.push({ v: -7, text: 'Proud' });
  if (has(boss, 'bold')) out.push({ v: -5, text: 'Bold' });
  if (t.kneel && has(boss, 'proud')) out.push({ v: -12, text: 'Would rather die than kneel' });
  if (t.install) {
    out.push({ v: has(boss, 'proud') ? -14 : -6, text: 'Would lose their own chair' });
    const x = claimOn(s.chars[t.install], loser);
    if (x) out.push({ v: x.strong ? 10 : 4, text: x.strong ? 'Many of their own want the change' : 'Some of their own want the change' });
  }
  const c = termCost(s, w, t, loser);
  if (c) out.push({ v: -c, text: 'What you are asking for' });
  return out;
}

export function makePeace(s: State, w: War, winner: number, loser: number, t: Terms): void {
  const wr = s.realms[winner], lr = s.realms[loser];
  const wb = ruler(s, wr), lb = ruler(s, lr);
  s.wars = s.wars.filter(x => x !== w);
  const mates = sideOf(w, winner) === 1 ? w.att : w.def;
  const got: string[] = [];
  const mine = w.att.concat(w.def).includes(s.player);
  if (t.kneel) { submit(s, lr, wr, false); got.push('fealty'); } else {
    const open = new Set(spoils(s, w, loser).map(y => y.id));
    for (const id of t.systems) {
      const y = s.systems[id], v = turns(s, id);
      if (!open.has(id)) continue;
      if (v) { submit(s, v, wr, false); got.push(`${v.name} as a vassal`); continue; }
      if (y.owner !== loser && !serves(s, y.owner, loser)) continue;
      give(s, id, y.occ && mates.includes(y.occ) ? y.occ : winner);
      got.push(y.name);
    }
    if (t.tribute) { lr.tributeTo = winner; lr.tributeUntil = s.day + 5 * YEAR; got.push('five years of tribute'); }
    if (t.gold) { const n = Math.min(120, Math.max(30, lr.credits)); lr.credits -= n; wr.credits += n; got.push(`${Math.round(n)} credits`); }
    if (t.ward) { const c = wardFrom(s, lr); if (c) { c.heldBy = winner; c.ward = true; s.told[`ward${c.id}`] = s.day + 8 * YEAR; got.push(`${c.name} as a ward`); } }
    const f = favour(w, winner), c = termCost(s, w, t);
    if (c > 0) remember(s, lb, wb, -Math.round(8 + c / 5), 'Took from us at the peace table', 10, true);
    if (f > 30 && c < f * 0.4) { remember(s, lb, wb, 26, 'Was merciful in victory', 14, true); }
  }
  for (const y of s.systems) {
    if (!y.occ) continue;
    const a = sideOf(w, y.occ), b = sideOf(w, y.owner);
    if (a && b && a !== b) y.occ = 0;
  }
  // Captives go home when the guns stop. Wards stay.
  for (const id in s.chars) {
    const c = s.chars[id];
    if (!c.died && c.heldBy && !c.ward) { const a = sideOf(w, c.heldBy), b = sideOf(w, c.realm); if (a && b && a !== b) release(s, c); }
  }
  const king = t.install ? s.chars[t.install] : undefined;
  if (king && alive(king) && lr.alive && !t.kneel) { installRuler(s, lr, wr, king, w.goal.kind === 'throne' && w.goal.who === king.id ? w.goal.oath : claimOn(king, lr.id) ? bestPromise(s, king, wr) : 1); got.push(`${king.name} on their throne`); }
  if (s.league && w.goal.kind === 'league') {
    // A league that wins breaks the giant's strongest lord loose; either way it is done.
    if (winner !== s.league.target && favour(w, winner) > 40) freeStrongest(s, s.realms[s.league.target]);
    if (s.league.why === 'lanes' && winner !== s.league.target) { s.realms[s.league.target].toll = 0; s.told[`gates${s.league.target}`] = s.day + 25 * YEAR; log(s, 'world', `The gates of ${s.realms[s.league.target].name} stand open again.`, true); }
    log(s, 'world', `The League against ${s.realms[s.league.target].name} disbands.`, true);
    s.league = null;
    s.told.league = s.day + 6 * YEAR;
  }
  if (w.goal.kind === 'freedom' && winner === w.def[0] && favour(w, winner) > 45 && s.realms[loser].alive && !t.kneel) crush(s, lr, wr);
  homeward(s, w);
  if (mine && winner !== s.player && loser !== s.player && !s.autopilot) queueEvent(s, 'warOver', { a: winner, b: loser, got: got.join(', ') });
  log(s, 'war', `Peace between ${wr.name} and ${lr.name}${got.length ? `: ${wr.name} gains ${got.join(', ')}` : ', with nothing changed'}.`, mine);
}

function homeward(s: State, w: War): void {
  for (const f of s.fleets.slice()) {
    if (!sideOf(w, f.realm)) continue;
    if (f.levy && !enemiesOf(s, f.realm).length) { disband(s, f); continue; }
  }
}

/** Move a system to a new realm, cleanly. */
export function give(s: State, id: number, to: number, anger = ANGER.taken): void {
  const y = s.systems[id], old = s.realms[y.owner];
  // People who come home are glad of it. Everybody else needs years.
  y.unrest = !to || y.was === to ? 0 : Math.min(100, Math.max(y.unrest ?? 0, anger * welcome(s, y, s.realms[to])));
  delete y.conv; delete y.ways;
  if (old && anger === ANGER.taken) y.was = y.was === to ? 0 : old.id;
  if (old && y.lord) {
    const lord = y.lord;
    y.lord = 0;
    if (!s.systems.some(o => o.lord === lord)) dropLord(old, lord);
  }
  y.owner = to; y.occ = 0; y.siege = 0; y.pile = 0; y.lord = 0; y.job = null; y.plan = ''; delete y.queue;
  for (const c of s.convoys) if (c.realm === old?.id && c.dest === id && c.phase === 'out' && c.good !== 'supply') c.amount = 0;
}
export function dropLord(r: Realm, id: number): void { delete r.lords[id]; }

export function endRealm(s: State, r: Realm): void {
  r.alive = false;
  s.convoys = s.convoys.filter(c => c.realm !== r.id);
  s.fleets = s.fleets.filter(f => f.realm !== r.id);
  s.pacts = s.pacts.filter(p => !p.includes(r.id));
  // Whoever was sworn to them answers to the next one up, if there is one.
  const up = s.realms[r.liege];
  for (const x of Object.values(s.realms)) if (x.liege === r.id) { if (up?.alive) x.liege = up.id; else unbind(x); }
  if (s.deals) s.deals = s.deals.filter(d => d.a !== r.id && d.b !== r.id);
  unbind(r);
  for (const id in s.chars) if (s.chars[id].heldBy === r.id) release(s, s.chars[id]);
  for (const y of s.systems) if (y.occ === r.id) y.occ = 0;
  for (const w of s.wars.slice()) {
    if (!sideOf(w, r.id)) continue;
    w.att = w.att.filter(x => x !== r.id); w.def = w.def.filter(x => x !== r.id);
    if (!w.att.length || !w.def.length) {
      s.wars = s.wars.filter(x => x !== w);
      for (const y of s.systems) if (y.occ && y.owner && !hostile(s, y.occ, y.owner)) y.occ = 0;
      homeward(s, w);
    }
  }
  if (s.league) {
    s.league.members = s.league.members.filter(m => m !== r.id);
    if (s.league.target === r.id || s.league.members.length < 2) s.league = null;
    else if (s.league.leader === r.id) s.league.leader = s.league.members[0];
  }
}

/** A house joins another as lords, keeping its people, its name and its opinions. */
export function kneel(s: State, r: Realm, to: Realm, willing: boolean): void {
  const boss = ruler(s, r);
  const guards = s.fleets.filter(f => f.realm === r.id).reduce((n, f) => n + points(f.ships), 0);
  const lands = held(s, r.id);
  const oldLords = { ...r.lords };
  to.credits += Math.max(0, r.credits * 0.5); to.alloy += r.alloy * 0.5;
  endRealm(s, r);
  for (const c of court(s, r.id)) c.realm = to.id;
  for (const y of lands) {
    y.owner = to.id; y.occ = 0; y.siege = 0; delete y.queue;
    if (!y.lord) y.lord = boss.id;
  }
  for (const id in oldLords) to.lords[id] = { ...oldLords[id], plot: 0 };
  to.lords[boss.id] = { guard: guards * 0.6, tax: 1, plot: 0, asked: 0 };
  if (willing) remember(s, boss, ruler(s, to), 25, 'Took us in when we stood alone', 15);
  else remember(s, boss, ruler(s, to), -22, 'Made me kneel', 18);
  to.renown += 8;
  log(s, 'realm', willing ? `${r.name} asks for the protection of ${to.name} and becomes its vassal.` : `${fullName(s, boss)} kneels to ${to.name}.`, to.id === s.player);
}

/** How far apart two colours look. */
const shade = (a: string, b: string) => Math.hypot(...[1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)));

/** One or more lords leave together as a new realm and fight for it. */
export function secede(s: State, from: Realm, ids: number[], fight = true, friendly = false): Realm | null {
  const lead = s.chars[ids[0]];
  const lands = s.systems.filter(y => y.owner === from.id && ids.includes(y.lord) && y.id !== from.seat);
  if (!lead || !lands.length) return null;
  const d = s.dyns[lead.dyn];
  const taken = new Set(Object.values(s.realms).filter(r => r.alive).map(r => r.color));
  const same = Object.values(s.realms).some(r => r.alive && r.dyn === d.id);
  // A banner that can be told apart from the old crown's, and from everybody next door.
  const around = [from, ...neighbours(s, from.id).map(id => s.realms[id])].map(r => r.color), room = (c: string) => Math.min(...around.map(a => shade(a, c)));
  const color = d.color && !taken.has(d.color) && room(d.color) > 80 ? d.color : COLORS.filter(c => !taken.has(c)).sort((a, b) => room(b) - room(a))[0] ?? '#9aa2ad';
  if (!same) d.color = color;
  const own = lands.filter(y => y.lord === lead.id).sort((a, b) => b.rich + b.works - a.rich - a.works);
  const seat = (own[0] ?? lands[0]);
  let guard = 0;
  for (const id of ids) guard += from.lords[id]?.guard ?? 0;
  const r = makeRealm(s, d, { name: same ? `House ${d.name} of ${seat.name}` : `House ${d.name}`, color, seat: seat.id, from: from.id, credits: friendly ? 90 : 200, alloy: friendly ? 70 : 90, haulers: 4, doctrine: from.doctrine });
  r.ruler = lead.id;
  for (const id of ids) {
    const c = s.chars[id];
    for (const o of court(s, from.id)) {
      // Their household goes with them.
      if (o.id === id || (o.spouse === id && !(isLord(s, o) && !ids.includes(o.id))) || ((o.father === id || o.mother === id) && !isRuler(s, o) && !(isLord(s, o) && !ids.includes(o.id)))) { if (o.id !== from.ruler) o.realm = r.id; }
    }
    if (id !== lead.id) r.lords[id] = { guard: 0, tax: 1, plot: 0, asked: 0 };
    delete from.lords[id];
    if (!friendly) remember(s, ruler(s, from), c, -35, 'Betrayed us and broke away', 15, true);
  }
  for (const y of lands) { delete y.queue; y.owner = r.id; y.occ = 0; y.siege = 0; if (y.lord === lead.id) y.lord = 0; }
  // The banners they already had in the field stay loyal to them.
  for (const f of s.fleets.slice()) if (f.realm === from.id && f.levy) { const g = leaveHost(s, f, ids); if (g) { g.realm = r.id; g.levy = 0; g.host = undefined; g.path = []; g.t = 0; if (g.cmd && s.chars[g.cmd]?.realm !== r.id) g.cmd = 0; } }
  // Officers and whole crews go over with them, and the guard fills out into a real fleet.
  const pts = friendly ? Math.max(260, guard * 1.1) : Math.max(500, guard * 1.25);
  makeFleet(s, r.id, seat.id, buildWings(r.doctrine, pts)).cmd = lead.heldBy ? 0 : lead.id;
  if (pts > 1500) makeFleet(s, r.id, seat.id, buildWings(r.doctrine, 300)).cmd = bestCommander(s, r)?.id ?? 0;
  if (!friendly) from.weary = clamp(from.weary + 6, 0, 100);
  log(s, 'realm', friendly ? `${fullName(s, lead)} rules ${lands.map(y => y.name).join(' and ')} as a vassal of ${from.name}.` : `${fullName(s, lead)} breaks away from ${from.name} with ${lands.length} system${lands.length > 1 ? 's' : ''}${ids.length > 1 ? ` and ${ids.length - 1} other lord${ids.length > 2 ? 's' : ''}` : ''}.`, true);
  if (fight) startWar(s, r.id, from.id, { kind: 'freedom' });
  return r;
}

export function freeStrongest(s: State, r: Realm): void {
  const ids = Object.keys(r.lords).map(Number).sort((a, b) => s.systems.filter(y => y.lord === b).length - s.systems.filter(y => y.lord === a).length);
  if (ids.length) secede(s, r, ids.slice(0, Math.max(1, Math.floor(ids.length / 2))), false);
}

/** A failed rebellion: lands go back to the ruler, the rebel is at their mercy. */
export function crush(s: State, rebel: Realm, to: Realm): void {
  const boss = ruler(s, rebel);
  const lands = held(s, rebel.id);
  endRealm(s, rebel);
  for (const c of court(s, rebel.id)) c.realm = to.id;
  for (const y of lands) { delete y.queue; y.owner = to.id; y.lord = 0; y.occ = 0; }
  to.renown += 6;
  log(s, 'realm', `The rebellion of ${fullName(s, boss)} is crushed. Their systems return to ${to.name}.`, to.id === s.player);
  if (to.id === s.player && !s.autopilot) { boss.heldBy = to.id; queueEvent(s, 'traitor', { who: boss.id }); return; }
  if (!boss.died && (has(ruler(s, to), 'cruel') || chance(s, 0.3))) kill(s, boss, `was executed by ${to.name} for treason`, to.ruler);
}

export function warScoreTick(s: State): void {
  for (const w of s.wars) {
    let d = 0;
    for (const y of s.systems) {
      if (!y.occ) continue;
      const a = sideOf(w, y.occ), b = sideOf(w, y.owner);
      if (!a || !b || a === b) continue;
      const main = y.owner === w.att[0] || y.owner === w.def[0];
      const goal = w.goal.kind === 'claim' && w.goal.sys === y.id;
      d += a * (goal ? 0.22 : 0.08) * (main ? 1 : 0.4) + (s.realms[y.owner].seat === y.id ? a * 0.3 : 0);
    }
    if (d === 0) w.score *= 0.9985;
    w.score = clamp(w.score + d, -100, 100);
    for (const r of w.att.concat(w.def)) s.realms[r].weary = clamp(s.realms[r].weary + 0.035, 0, 100);
  }
}
