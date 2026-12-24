// Production, physical freight, fleet supply, movement, shipyards.
// The rule that drives the game: a hauler is busy for the whole round trip, so
// distance is what limits a realm.

import {
  JUMP, WING_COST, WING_SIZE, YEAR, alloyCost, allied, clamp, creditCost, direct, enemiesOf, fleetPower, grasp, hostile, serves, jumps, log, near, points, route,
  DOCKED, PAY, TITAN, bulk, mouths, seated, shipCount, strain, supplyCap, titanRate,
  type Convoy, type Fleet, type Good, type Realm, type State, type Sys,
} from './core.ts';
import { bestCommander, buildWings, makeFleet } from './gen.ts';
export { jumps };
import { aboard, berths, doneMods, output } from './station.ts';
import { CITY_TAX, EXCHANGE, FARM, STORE, count, fleetRoute, has as built, shut, steps, zones } from './worlds.ts';

export const VALUE: Record<Good, number> = { food: 0.8, ore: 0.9, fuel: 1, trade: 1.7 };
/** Market prices per unit. Free traders always deal, never kindly. */
export const BUY = { food: 1.5, ore: 1.7, fuel: 1.9, alloy: 3.4 };
export const SELL = { food: 0.4, ore: 0.45, fuel: 0.5, alloy: 1 };
export type Ware = keyof typeof BUY;
export const LOT = 20;
/** Traders carry only so much: every lot bought in a hurry makes the next one 6% dearer, and it takes 4 days for that to wear off. */
export const scarce = (s: State, r: Realm, g: Ware) => Math.max(0, (s.told[`lots${r.id}${g}`] ?? 0) - s.day) / 4;
export const lotPrice = (s: State, r: Realm, g: Ware, buy: boolean) => Math.round(LOT * (buy ? BUY[g] * (1 + 0.06 * scarce(s, r, g)) : SELL[g]));
export function trade(s: State, r: Realm, g: Ware, buy: boolean): string {
  if (s.systems[r.seat].occ) return 'No trader docks under occupation';
  const c = lotPrice(s, r, g, buy);
  if (buy ? r.credits < c : r[g] < LOT) return buy ? `Needs ${c} credits` : `Needs ${LOT} to sell`;
  r.credits += buy ? -c : c;
  r[g] += buy ? LOT : -LOT;
  if (buy) s.told[`lots${r.id}${g}`] = Math.max(s.day, s.told[`lots${r.id}${g}`] ?? 0) + 4;
  return '';
}
export const LOAD = 20;
export const PILE_CAP = 60;
export const DEPOT_CAP = 150;
export const DEPOT_REACH = 2;
export const HAULER = { alloy: 20, credits: 15 };
/** An outpost on an unclaimed system. */
export const CLAIM = { alloy: 30, credits: 15 };
export const TAX = [0.2, 0.38, 0.58];

export function yieldOf(s: State, y: Sys): number {
  const base = y.rich * 0.5 * (1 + 0.4 * y.works);
  const r = s.realms[y.owner];
  if (!r || r.reaver) return base;
  const all = base * (1 + (s.trade.market[r.id] ?? 0));
  return y.lord ? all * (1 + 0.03 * ((s.chars[y.lord]?.skills.steward ?? 5) - 5)) : all / (1 + 0.35 * strain(s, r));
}

/** Route price for freight: avoid enemies, prefer our own space. */
function freightCost(s: State, r: number): (id: number) => number {
  const danger = new Set<number>();
  for (const f of s.fleets) if (!f.path.length && f.realm !== r && hostile(s, f.realm, r)) danger.add(f.sys);
  for (const y of s.systems) if (shut(s, y, r)) danger.add(y.id);
  return id => (danger.has(id) ? 7 : s.systems[id].owner === r ? 1 : 1.3);
}

/** Lanes near one of your ports, where haulers fly twice as fast. */
export const quick = (s: State, r: number, sys: number) => s.systems.some(y => y.port > 0 && y.owner === r && !y.occ && jumps(s, y.id, sys) <= 2);
/** Haulers one world keeps busy. */
export const haulsFor = (s: State, r: Realm, y: Sys) => (yieldOf(s, y) * 2 * JUMP * jumps(s, r.seat, y.id) * (quick(s, r.id, y.id) ? 0.6 : 1)) / LOAD;
/** Haulers needed to bring everything home. */
export function haulersNeeded(s: State, r: Realm): number {
  let n = 0;
  for (const y of direct(s, r.id)) if (y.id !== r.seat && !y.occ) n += haulsFor(s, r, y);
  return n;
}
export const haulersBusy = (s: State, r: number) => s.convoys.reduce((n, c) => n + (c.realm === r ? 1 : 0), 0);

function send(s: State, r: Realm, good: Convoy['good'], dest: number, amount: number, fleet = 0): boolean {
  const path = route(s, r.seat, dest, freightCost(s, r.id));
  if (!path) return false;
  s.convoys.push({ id: s.next++, realm: r.id, good, amount, phase: 'out', sys: r.seat, path, t: 0, dest, fleet });
  return true;
}

/** Take `want` supply out of the stockpile; returns what was available. */
function drawSupply(r: Realm, want: number, keep = 6): number {
  const n = Math.max(0, Math.min(want, (r.food - keep) * 2, (r.fuel - keep) * 2));
  r.food -= n / 2; r.fuel -= n / 2;
  return n;
}

export const storeCap = (s: State, r: Realm) => (r.id === s.player ? 160 + 120 * doneMods(s, 'vault') : 220) + STORE * count(s, r.id, 'store');
export function guardCap(s: State, lord: number): number {
  let n = 0;
  for (const y of s.systems) if (y.lord === lord) n += 130 + 60 * y.rich + 40 * y.works;
  return n;
}
function stock(r: Realm, g: Good, n: number): void {
  if (g === 'trade') r.credits += n * VALUE.trade; else r[g] += n;
}

/** An intersection earns: credits a day for every lane that meets at a port. */
/** What a fleet costs a day in credits. Titans at home or at a naval base cost about a third. */
export const payOf = (s: State, f: Fleet) => PAY * (bulk(f) - (f.wings[TITAN] && !f.path.length && (f.sys === s.realms[f.realm].seat || depotFor(s, f)?.id === f.sys) ? f.wings[TITAN] * mouths(TITAN) * (1 - DOCKED) : 0));
export const FOUNDRY = 0.3;
/** What the workshops make a day: more on ground that suits them, half under a governor. */
export const foundryMakes = (y: Sys) => FOUNDRY * (y.kind === 'ore' ? 5 / 3 : 1) * (y.lord ? 0.5 : 1);
export const farmMakes = (y: Sys) => FARM * (y.kind === 'food' ? 1.6 : 1) * (y.lord ? 0.5 : 1);
export const exchangeMakes = (y: Sys) => EXCHANGE * (y.kind === 'trade' ? 1.6 : 1) * (y.lord ? 0.5 : 1);
export const portPay = (s: State, y: Sys) => (y.port ? 0.22 * near(s, y.id).length : 0);

export function economyTick(s: State): void {
  const grips = new Map<number, number>(), grasps = (r: Realm) => { let g = grips.get(r.id); if (g === undefined) grips.set(r.id, g = grasp(s, r)); return g; };
  for (const y of s.systems) {
    if (y.owner <= 0) continue;
    const r = s.realms[y.owner];
    if (r.reaver || !r.alive) continue;
    let v = yieldOf(s, y);
    const top = r.oath && !y.occ ? s.realms[r.liege] : undefined;
    if (top?.alive) {
      // The crown's share is paid before anything is stored, and a vassal pays its own liege out of what it gets.
      const t = v * r.oath!.dues, up = top.oath ? s.realms[top.liege] : undefined, on = up?.alive ? t * top.oath!.dues : 0;
      top.credits += (t - on) * VALUE[y.kind] * 0.9; v -= t;
      if (on) up!.credits += on * VALUE[y.kind] * 0.9;
    }
    if (y.occ) {
      const o = s.realms[y.occ];
      if (o?.alive) o.credits += v * VALUE[y.kind] * 0.5;
      continue;
    }
    if (built(y, 'foundry')) r.alloy += foundryMakes(y);
    if (y.extra || y.city) {
      const k = y.lord ? 0.5 : 1;
      if (y.city) r.credits += CITY_TAX * y.city * k;
      if (built(y, 'farm')) r.food += farmMakes(y);
      if (built(y, 'exchange')) r.credits += exchangeMakes(y);
    }
    if (y.lord) {
      const l = r.lords[y.lord];
      if (!l) { y.lord = 0; continue; }
      r.credits += v * VALUE[y.kind] * TAX[l.tax] * 0.8 * grasps(r) + portPay(s, y) * 0.5;
      l.purse = Math.min(320, (l.purse ?? 0) + (1 - TAX[l.tax]) * v * 0.25);
      l.guard = Math.max(0, l.guard + (1 - TAX[l.tax]) * v * 0.32 * (l.guard > guardCap(s, y.lord) ? -1 : 1));
      continue;
    }
    r.credits += portPay(s, y);
    if (y.id === r.seat) stock(r, y.kind, v);
    else y.pile = Math.min(PILE_CAP, y.pile + v);
  }

  for (const id in s.realms) {
    const r = s.realms[id];
    if (!r.alive || r.reaver) continue;
    const besieged = s.systems[r.seat].occ > 0;
    let wings = 0;
    let pts = 0;
    for (const f of s.fleets) if (f.realm === r.id && !f.levy) { wings += payOf(s, f); pts += points(f.ships); }
    r.peak = Math.max(pts, r.peak * 0.9995);
    r.credits += 0.7 - wings - r.haulers * 0.03 + (besieged ? 0 : s.trade.pay[r.id] ?? 0) + (s.trade.toll[r.id] ?? 0);
    r.weary = clamp(r.weary - (enemiesOf(s, r.id).length ? 0.01 : 0.12), 0, 100);
    if (r.id === s.player) {
      // Player station: residents turn stores into alloy and food.
      const o = output(s);
      r.food += o.food - o.eat;
      r.fuel -= o.burn;
      const melt = Math.min(r.ore, o.melt);
      r.ore -= melt;
      r.alloy += melt * 0.8;
      r.credits += o.credits;
      // The harbour master keeps up alone, as long as there are berths and money.
      if (r.autoHaul && !s.autopilot && Math.floor(s.day) % 5 === 0 && !besieged && r.haulers < berths(s) && haulersNeeded(s, r) + 0.6 > r.haulers && r.alloy >= HAULER.alloy + 15 && r.credits >= HAULER.credits + 15) {
        r.haulers++; r.alloy -= HAULER.alloy; r.credits -= HAULER.credits;
      }
    } else {
      // The rest of the galaxy's stations, in one line each.
      const n = direct(s, r.id).length;
      const melt = Math.min(r.ore, 0.7 + 0.55 * n);
      r.ore -= melt; r.alloy += melt * 0.8 + 0.25;
      r.food -= 0.35 + 0.1 * n; r.fuel -= 0.15 + 0.05 * n;
    }
    // Market: sell the overflow cheap, buy shortages dear. Nothing hard-locks.
    if (!besieged) {
      const cap = storeCap(s, r);
      for (const g of ['food', 'ore', 'fuel'] as const) {
        if (r[g] > cap) { r.credits += (r[g] - cap) * VALUE[g] * 0.35; r[g] = cap; }
        if (r[g] < 12 && r.credits > 5) { const n = Math.min(3, r.credits / 2); r[g] += n; r.credits -= n * VALUE[g] * 1.8; }
      }
    }
    r.food = Math.max(0, r.food); r.fuel = Math.max(0, r.fuel); r.ore = Math.max(0, r.ore);
    r.alloy = Math.min(r.alloy, alloyCap(s, r));
    r.credits = Math.max(-60, r.credits);
    if (r.tributeTo) {
      const to = s.realms[r.tributeTo];
      if (!to?.alive || s.day > r.tributeUntil) r.tributeTo = 0;
      else if (r.credits > 0) { const t = Math.min(r.credits, 0.5); r.credits -= t; to.credits += t; }
    }
    if (!besieged) dispatch(s, r);
    if (r.id === s.player) book(s, r);
    yard(s, r);
  }
  convoyTick(s);
  supplyTick(s);
}

/** Give idle haulers something to do: armies first, then freight, then depots. */
function dispatch(s: State, r: Realm): void {
  let free = r.haulers - haulersBusy(s, r.id);
  if (free <= 0) return;
  for (const f of s.fleets) {
    if (f.realm !== r.id || f.rout || free <= 0) continue;
    const at = f.path.length ? f.path[f.path.length - 1] : f.sys;
    if (at === r.seat || fedHere(s, f) || (s.systems[at].owner === r.id && !s.systems[at].occ) || depotFor(s, f)) continue;
    const coming = s.convoys.reduce((n, c) => n + (c.fleet === f.id && c.phase === 'out' ? c.amount : 0), 0);
    if (f.supply + coming > supplyCap(f) * 0.7) continue;
    const n = drawSupply(r, LOAD);
    if (n < 6) { r.food += n / 2; r.fuel += n / 2; break; }
    if (send(s, r, 'supply', at, n, f.id)) free--;
  }
  const waiting = s.systems.filter(y => y.owner === r.id && !y.lord && !y.occ && y.id !== r.seat && y.pile >= 12)
    .sort((a, b) => b.pile - a.pile);
  const depots = s.systems.filter(y => y.owner === r.id && !y.occ && y.depot >= 0 && y.depot <= DEPOT_CAP - LOAD);
  // One hauler may always work on depots, so stocking up before a war really happens.
  if (depots.length && free > 0 && r.food > 40 && r.fuel > 40 && !s.convoys.some(c => c.realm === r.id && c.good === 'supply' && !c.fleet)) {
    depots.sort((a, b) => a.depot - b.depot);
    if (send(s, r, 'supply', depots[0].id, drawSupply(r, LOAD))) free--;
  }
  for (const y of waiting) {
    if (free <= 0) return;
    if (s.convoys.some(c => c.realm === r.id && c.dest === y.id && c.phase === 'out' && c.good !== 'supply')) continue;
    if (send(s, r, y.kind, y.id, 0)) free--;
  }
}

/** On your own ground a fleet eats from your stores: no hauler, no order, unless an enemy sits on it. */
export const fedHere = (s: State, f: Fleet) => { const y = s.systems[f.sys]; return (y.owner === f.realm || (y.owner > 0 && serves(s, y.owner, f.realm))) && !y.occ && !s.systems[s.realms[f.realm].seat].occ && !enemyHere(s, f); };

/** The nearest naval base this fleet can draw from, if one is within two jumps. */
export function depotFor(s: State, f: Fleet): Sys | null {
  let best: Sys | null = null, bd = DEPOT_REACH + 1;
  for (const y of s.systems) {
    if (y.depot <= 0 || y.occ || !(y.owner === f.realm || allied(s, y.owner, f.realm))) continue;
    const d = jumps(s, f.sys, y.id);
    if (d < bd) { bd = d; best = y; }
  }
  return best;
}

function turnBack(s: State, r: Realm, c: Convoy): void {
  c.phase = 'back';
  c.fleet = 0;
  c.path = route(s, c.sys, r.seat, freightCost(s, r.id)) ?? [];
  c.t = 0;
}

function convoyTick(s: State): void {
  const ports = s.systems.filter(y => y.port > 0 && !y.occ);
  for (const c of s.convoys.slice()) {
    const r = s.realms[c.realm];
    const gone = () => { s.convoys.splice(s.convoys.indexOf(c), 1); };
    if (!r?.alive) { gone(); continue; }
    if (c.path.length) {
      c.t += ports.some(y => y.owner === c.realm && jumps(s, y.id, c.sys) <= 2) ? 2 : 1;
      if (c.t < JUMP) continue;
      c.t = 0;
      c.sys = c.path.shift()!;
      const raider = s.fleets.find(f => f.sys === c.sys && !f.path.length && !f.rout && hostile(s, f.realm, c.realm));
      const here = s.systems[c.sys];
      const guard = raider && ((here.owner === c.realm && !here.occ && here.garr > 100) || s.fleets.some(f => f.sys === c.sys && !f.rout && (f.realm === c.realm || allied(s, f.realm, c.realm))));
      if (raider && !guard) {
        const worth = c.good === 'supply' ? c.amount : c.amount * VALUE[c.good];
        const rr = s.realms[raider.realm];
        if (c.good === 'supply') raider.supply = Math.min(supplyCap(raider), raider.supply + c.amount);
        rr.credits += worth * 0.6;
        r.haulers = Math.max(1, r.haulers - 1);
        gone();
        if (c.realm === s.player || raider.realm === s.player) {
          log(s, 'war', c.realm === s.player
            ? `${rr.name} took one of your haulers at ${s.systems[c.sys].name}${worth > 0 ? ` with ${Math.round(c.amount)} ${c.good}` : ''}.`
            : `${raider.name} took a ${r.name} hauler at ${s.systems[c.sys].name}.`, true);
        }
        continue;
      }
      // Chase a fleet that has moved on.
      if (c.fleet && c.phase === 'out') {
        const f = s.fleets.find(x => x.id === c.fleet);
        if (!f || (f.sys === r.seat && !f.path.length)) turnBack(s, r, c);
        else {
          const at = f.path[0] ?? f.sys;
          if (at !== c.dest && f.sys !== c.sys) { c.dest = at; c.path = route(s, c.sys, at, freightCost(s, r.id)) ?? []; }
        }
      }
      if (c.path.length) continue;
    }
    // Arrived.
    if (c.phase === 'back') {
      if (c.amount > 0) { if (c.good === 'supply') { r.food += c.amount / 2; r.fuel += c.amount / 2; } else stock(r, c.good, c.amount); }
      gone();
      continue;
    }
    const y = s.systems[c.sys];
    if (c.good === 'supply') {
      const f = c.fleet ? s.fleets.find(x => x.id === c.fleet && x.sys === c.sys) : undefined;
      if (f) { const n = Math.min(c.amount, supplyCap(f) - f.supply); f.supply += n; c.amount -= n; }
      else if (!c.fleet && y.owner === r.id && y.depot >= 0) { const n = Math.min(c.amount, DEPOT_CAP - y.depot); y.depot += n; c.amount -= n; }
    } else if (y.owner === r.id && !y.occ) { c.amount = Math.min(LOAD, y.pile); y.pile -= c.amount; }
    turnBack(s, r, c);
  }
}

export function atHome(s: State, f: Fleet): boolean {
  const y = s.systems[f.sys];
  return (y.owner === f.realm && !y.occ) || y.occ === f.realm || allied(s, y.owner, f.realm);
}
export const appetite = (s: State, f: Fleet) => bulk(f) * (atHome(s, f) ? 0.03 : 0.08) * (f.path.length ? 1.3 : 1);
export const enemyHere = (s: State, f: Fleet) => s.fleets.some(o => o.sys === f.sys && !o.path.length && !o.rout && hostile(s, o.realm, f.realm));

function supplyTick(s: State): void {
  for (const f of s.fleets.slice()) {
    const r = s.realms[f.realm];
    if (r.reaver) { f.supply = supplyCap(f); continue; }
    f.supply = clamp(f.supply - appetite(s, f), 0, supplyCap(f));
    // Crews rest best at a base, and hardly at all in enemy space.
    if (f.worn > 0) f.worn = Math.max(0, f.worn - (f.path.length ? 0.002 : f.sys === r.seat || depotFor(s, f) ? 0.014 : atHome(s, f) ? 0.008 : 0.003) * (1 + 0.06 * (seated(s, r, 'marshal')?.skills.command ?? 0)));
    const need = supplyCap(f) - f.supply;
    if (need > 1 && !f.path.length) {
      if (fedHere(s, f)) f.supply += drawSupply(r, Math.min(need, bulk(f)));
      else {
        const d = depotFor(s, f);
        if (d) { const n = Math.min(need, d.depot, bulk(f)); d.depot -= n; f.supply += n; }
      }
    }
    if (f.supply <= 0) {
      // Out of food and fuel: crews drift away, slowly enough to turn back.
      for (let c = 1; c < f.ships.length; c++) f.ships[c] *= 0.992;
      tidy(s, f);
      if (f.realm === s.player && Math.floor(s.day) % 20 === 0) log(s, 'war', `${f.name} is out of supply and losing ships.`, true);
    }
    // Refit wherever the realm has a yard or a depot.
    if (!f.path.length && !f.rout && r.alloy > 5 && !enemyHere(s, f) && (f.sys === r.seat || depotFor(s, f)?.id === f.sys)) {
      for (let c = 1; c < f.ships.length; c++) {
        const full = f.wings[c] * WING_SIZE[c];
        if (f.ships[c] >= full) continue;
        const n = Math.min(full - f.ships[c], (WING_SIZE[c] * 25) / WING_COST[c], (r.alloy / alloyCost(c)) * WING_SIZE[c]);
        f.ships[c] += n;
        r.alloy -= (n / WING_SIZE[c]) * alloyCost(c) * 0.7;
        break;
      }
    }
  }
}

/** Fold wings that are gone, and fleets with nothing left. */
export function tidy(s: State, f: Fleet): number[] {
  const lost = new Array(10).fill(0);
  for (let c = 1; c < f.ships.length; c++) if (f.ships[c] < 0.5) f.ships[c] = 0;
  const gone = shipCount(f) < 1;
  for (let c = 1; c < f.ships.length; c++) {
    if (gone) f.ships[c] = 0;
    const w = Math.max(0, Math.min(f.wings[c], Math.ceil(f.ships[c] / WING_SIZE[c] - 0.12)));
    lost[c] = f.wings[c] - w;
    f.wings[c] = w;
    if (!w) f.ships[c] = 0;
  }
  if (f.realm === s.player && !f.levy) {
    for (let c = 1; c < 10; c++) for (let k = 0; k < lost[c]; k++) {
      const p = s.station.people.find(q => q.fleet === f.id && q.cls === c);
      if (p) mourn(s, p.id, f);
    }
  }
  if (gone) s.fleets = s.fleets.filter(x => x !== f);
  return lost;
}

const WING_WORD = ['', 'a frigate', 'a destroyer', 'a cruiser', 'a battleship', 'a dreadnought', 'a titan', 'a carrier', 'an interdictor', 'a tender'];
function mourn(s: State, id: number, f: Fleet): void {
  const st = s.station;
  const p = st.people.find(q => q.id === id)!;
  st.people = st.people.filter(q => q !== p);
  for (const o of st.people) {
    const love = o.love === id;
    if (love || o.friend === id) {
      o.thoughts.push({ v: love ? -35 : -20, text: `${p.name} died with ${f.name}`, until: s.day + (love ? 2 : 1) * YEAR });
      if (love) o.love = 0;
      if (o.friend === id) o.friend = 0;
    } else if (o.thoughts.filter(t => t.v === -5).length < 3) o.thoughts.push({ v: -5, text: 'We lost people out there', until: s.day + 60 });
    if (o.rival === id) o.rival = 0;
  }
  log(s, 'station', `${p.name}, who led ${WING_WORD[p.cls]} wing, did not come home.`, true);
}

// ---- Fleet movement ---------------------------------------------------------

export function fleetPath(s: State, f: Fleet, to: number): number[] | null {
  const mid = f.path.length > 0 && f.t > 0;
  const from = mid ? f.path[0] : f.sys;
  const danger = new Set<number>();
  for (const o of s.fleets) if (!o.path.length && !o.rout && hostile(s, o.realm, f.realm)) danger.add(o.sys);
  const p = fleetRoute(s, mid ? { ...f, sys: from, came: f.sys } : f, from, to, id => (danger.has(id) && id !== to ? 2.2 : 1));
  return p && (mid ? [from, ...p] : p);
}
export function orderFleet(s: State, f: Fleet, to: number): boolean {
  if (f.rout) return false;
  f.chase = 0;
  const p = fleetPath(s, f, to);
  if (!p) return false;
  if (!(f.path.length && f.t > 0)) f.t = 0;
  f.path = p;
  return true;
}
/** A fleet on the hunt is this much faster than one on the march. */
export const HUNT = 1.25;
/** Crews this tired break off a hunt. */
const SPENT = 0.85;
const pace = (f: Fleet) => (f.supply <= 0 ? 0.6 : 1) * (f.chase && !f.rout ? HUNT : 1);
/** Where to go to catch a fleet: the first system on its way we can reach before it does. */
export function intercept(s: State, f: Fleet, g: Fleet): number {
  if (!g.path.length) return g.sys;
  // Already coming at each other down the same lane.
  if (f.path.length && f.t > 0 && f.path[0] === g.sys && g.path[0] === f.sys) return g.sys;
  for (let i = 0; i < Math.min(8, g.path.length); i++) {
    const p = fleetPath(s, f, g.path[i]);
    if (p && (p.length * JUMP - (p.length ? f.t : 0)) / HUNT <= ((i + 1) * JUMP - g.t) / pace(g)) return g.path[i];
  }
  return g.path[g.path.length - 1];
}
/** Hunting fleets keep changing course after the fleet they are after. */
export function huntTick(s: State): void {
  for (const f of s.fleets) {
    if (!f.chase) continue;
    const g = s.fleets.find(o => o.id === f.chase), on = g && shipCount(g) >= 1 && hostile(s, f.realm, g.realm) ? g : undefined;
    const to = on && !f.rout && f.worn <= SPENT ? intercept(s, f, on) : -1;
    const p = to < 0 ? null : to === f.sys && !(f.path.length && f.t > 0) ? [] : fleetPath(s, f, to);
    if (p) { f.path = p; if (!p.length) f.t = 0; else f.worn = Math.min(1, f.worn + 0.003); continue; }
    f.chase = 0;
    if (f.rout) continue;
    f.path = f.t > 0 ? f.path.slice(0, 1) : [];
    if (f.realm === s.player && !s.autopilot) log(s, 'war', !on ? `${f.name} has nobody left to hunt.` : f.worn > SPENT ? `${f.name} breaks off the hunt: the crews are spent.` : `${f.name} breaks off the hunt: there is no way through.`, true);
  }
}
/** Enemies on the same lane stop where they meet instead of passing through each other. */
function meetings(s: State): Map<Fleet, number> {
  const lanes = new Map<string, Fleet[]>(), stop = new Map<Fleet, number>();
  for (const f of s.fleets) {
    if (!f.path.length || f.rout || shipCount(f) < 1) continue;
    const k = laneKey(f);
    lanes.set(k, [...(lanes.get(k) ?? []), f]);
  }
  const halt = (f: Fleet, t: number) => stop.set(f, Math.min(stop.get(f) ?? Infinity, t));
  for (const list of lanes.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    let f = list[i], g = list[j];
    if (!hostile(s, f.realm, g.realm)) continue;
    if (f.sys !== g.sys) {
      const gap = JUMP - f.t - g.t, both = pace(f) + pace(g);
      if (gap > both) continue;
      const m = f.t + (Math.max(0, gap) * pace(f)) / both;
      halt(f, m); halt(g, JUMP - m);
    } else {
      // The one behind catches up.
      if (f.t > g.t) [f, g] = [g, f];
      const t = g.t + pace(g);
      if (t < JUMP && f.t + pace(f) >= t) { halt(f, t); halt(g, t); }
    }
  }
  return stop;
}
export const laneKey = (f: Fleet) => `${Math.min(f.sys, f.path[0])}-${Math.max(f.sys, f.path[0])}`;
export function moveTick(s: State): void {
  huntTick(s);
  const stop = meetings(s), held = new Map<number, Map<number, number[]>>();
  const zone = (r: number) => { let z = held.get(r); if (!z) held.set(r, z = zones(s, r)); return z; };
  for (const f of s.fleets) {
    if (!f.path.length) { f.rout = false; continue; }
    const t = stop.get(f);
    if (t !== undefined && t < f.t + pace(f)) { f.t = t; continue; }
    f.t += pace(f);
    if (f.t < JUMP) continue;
    f.t = 0;
    const z = zone(f.realm);
    if (!z.has(f.sys) || f.came < 0 || z.has(f.came)) f.came = f.sys;
    f.sys = f.path.shift()!;
    const y = s.systems[f.sys];
    if (!f.rout && shut(s, y, f.realm)) {
      // The lane ends here until the wall comes down.
      f.path = [];
      if (y.bastion >= 4) {
        f.ships = f.ships.map(v => v * 0.92);
        if (f.realm === s.player || y.owner === s.player) log(s, 'war', `${f.name} loses ships in the minefields of ${y.name}.`, true);
      }
    }
    // Under the guns of a fortress the way on is closed, and a handful of ships does not get past a militia.
    if (!f.rout && f.path.length && !steps(s, f, f.sys, z)(f.sys, f.path[0])) f.path = [];
    if (!f.rout && f.path.length && y.garr > 0 && !y.occ && y.owner > 0 && hostile(s, y.owner, f.realm) && !s.realms[f.realm].reaver && fleetPower(s, f) < y.garr) f.path = [];
    if (!f.path.length) f.rout = false;
  }
}

// ---- Shipyards --------------------------------------------------------------

/** Less than half the fleet you once had: the yards drop everything else. Wings cost 40% less and build twice as fast. */
export function emergency(s: State, r: Realm): boolean {
  if (r.peak < 500) return false;
  let pts = 0;
  for (const f of s.fleets) if (f.realm === r.id && !f.levy) pts += points(f.ships);
  return pts < r.peak * 0.5;
}
/** Too few people aboard to spare any: wings get a hired crew instead, for a little more. */
export const HIRED = 15;
export const shortHanded = (s: State, r: Realm) => r.id === s.player && !s.autopilot && aboard(s).length <= 6;
/** Titans flying and in the yard. */
export const titans = (s: State, r: Realm) => s.fleets.reduce((n, f) => n + (f.realm === r.id && !f.levy ? f.wings[TITAN] : 0), 0) + r.queue.filter(q => q.cls === TITAN).length;
export const wingPrice = (s: State, r: Realm, cls: number) => { const k = cls === TITAN ? titanRate(titans(s, r)) : emergency(s, r) ? 0.6 : 1; return { alloy: Math.round(alloyCost(cls) * k), credits: Math.round(creditCost(cls) * k) + (shortHanded(s, r) ? HIRED : 0) }; };
/** Without a shipyard the station crew still bolts ships together, slowly. */
export const BY_HAND = 0.45;
export const yardSpeed = (s: State, r: Realm) => (r.id === s.player ? Math.max(BY_HAND, output(s).yard) : 1 + direct(s, r.id).length * 0.15) * (1 + 0.25 * Math.min(4, count(s, r.id, 'yard'))) * (emergency(s, r) ? 2 : 1);
export const buildDays = (cls: number) => (WING_COST[cls] / 8) * (cls === TITAN ? 3 : cls === 5 ? 1.5 : 1);
/** Alloy a realm can hold. */
export const alloyCap = (s: State, r: Realm) => storeCap(s, r) * (r.id === s.player ? 2.5 : 4);

/** Why a wing cannot be ordered right now ('' if it can). */
export function wingBlock(s: State, r: Realm, cls: number): string {
  const c = wingPrice(s, r, cls);
  if (c.alloy > alloyCap(s, r)) return `Needs ${c.alloy} alloy, and your stores hold ${alloyCap(s, r)}. Build a vault`;
  if (r.alloy < c.alloy) return `Needs ${c.alloy} alloy`;
  if (r.credits < c.credits) return `Needs ${c.credits} credits`;
  return '';
}
export function queueWing(s: State, r: Realm, cls: number): string {
  const no = wingBlock(s, r, cls);
  if (no) return no;
  const c = wingPrice(s, r, cls);
  r.alloy -= c.alloy;
  r.credits -= c.credits;
  r.queue.push({ cls, work: buildDays(cls) });
  return '';
}

// ---- The order book -----------------------------------------------------------

const wingCost = (w: number[]) => w.reduce((n, k, c) => n + k * (WING_COST[c] || 0), 0);
/** Wings the realm has in the field. */
function wingsNow(s: State, r: Realm): number[] {
  const n = new Array(10).fill(0);
  for (const f of s.fleets) if (f.realm === r.id && !f.levy && !f.fort) f.wings.forEach((k, c) => { n[c] += k; });
  return n;
}
/** What is missing from the strongest fleet this realm ever had, not counting what is already on order. */
export function lostWings(s: State, r: Realm): number[] {
  const n = wingsNow(s, r);
  for (const q of r.queue) n[q.cls]++;
  for (const c of r.orders) n[c]++;
  // Saves from before the count was kept only know how strong the fleet was.
  if (!r.best.length) return buildWings(r.doctrine, Math.max(0, r.peak - wingCost(n)));
  return n.map((k, c) => Math.max(0, (r.best[c] ?? 0) - k));
}
export const ORDER_MAX = 60;
/** Wings in the order they get built: the classes take turns, so a half finished fleet is still a fleet. */
function inTurn(wings: number[]): number[] {
  const left = wings.slice(), out: number[] = [];
  while (left.some(k => k > 0)) for (const c of [3, 2, 4, 1, 7, 5, 9, 8, 6]) if (left[c] > 0) { left[c]--; out.push(c); }
  return out;
}
/** Put wings on order. They are paid for and built one after another, as alloy and credits come in. */
export function orderWings(r: Realm, wings: number[]): number {
  const add = inTurn(wings).slice(0, Math.max(0, ORDER_MAX - r.orders.length));
  r.orders.push(...add);
  return add.length;
}
/**
 * What more wings on top of the book would cost, and how many days until everything is done at
 * today's pace. Goes through the list one by one, because emergency prices end halfway.
 */
function plan(s: State, r: Realm, more: number[]) {
  const list = inTurn(more), hired = shortHanded(s, r) ? HIRED : 0, fast = yardSpeed(s, r) / (emergency(s, r) ? 2 : 1);
  // Refits and thin ore eat into what the smelters make.
  const made = Math.max(0.15, output(s).melt * 0.8 * (r.ore > 8 ? 0.8 : 0.4));
  let pts = s.fleets.reduce((n, f) => n + (f.realm === r.id && !f.levy ? points(f.ships) : 0), 0), day = 0, paid = 0, alloy = 0, credits = 0;
  let big = titans(s, r);
  const hurry = () => r.peak >= 500 && pts < r.peak * 0.5;
  for (const q of r.queue) { day += q.work / (fast * (hurry() ? 2 : 1)); pts += WING_COST[q.cls]; }
  [...r.orders, ...list].forEach((c, i) => {
    const h = hurry(), k = c === TITAN ? titanRate(big++) : h ? 0.6 : 1, al = Math.round(alloyCost(c) * k);
    if (i >= r.orders.length) { alloy += al; credits += Math.round(creditCost(c) * k) + hired; }
    paid += al;
    day = Math.max(day, (paid - r.alloy) / made) + buildDays(c) / (fast * (h ? 2 : 1));
    pts += WING_COST[c];
  });
  return { alloy, credits, n: list.length, days: Math.ceil(day) };
}
export const bookCost = (s: State, r: Realm, wings: number[]) => plan(s, r, wings);
export const bookDays = (s: State, r: Realm, more: number[] = []) => plan(s, r, more).days;
function book(s: State, r: Realm): void {
  const now = wingsNow(s, r), v = wingCost(now);
  if (r.best.length ? v > wingCost(r.best) : v >= r.peak * 0.95) r.best = now;
  if (!s.systems[r.seat].occ && r.orders.length && r.queue.length < 2 && !queueWing(s, r, r.orders[0])) r.orders.shift();
}

function yard(s: State, r: Realm): void {
  const q = r.queue[0];
  if (!q || s.systems[r.seat].occ) return;
  q.work -= yardSpeed(s, r);
  if (q.work > 0) return;
  r.queue.shift();
  const m = s.systems[r.rally], at = m && m.owner === r.id && !m.occ && !m.siege && m.depot >= 0 ? r.rally : r.seat;
  let f = s.fleets.filter(x => x.realm === r.id && !x.levy && !x.path.length && x.sys === at && !x.rout).sort((a, b) => points(b.ships) - points(a.ships))[0];
  if (!f) {
    f = makeFleet(s, r.id, at, new Array(10).fill(0));
    f.cmd = bestCommander(s, r)?.id ?? 0;
  }
  f.wings[q.cls]++;
  f.ships[q.cls] += WING_SIZE[q.cls];
  f.supply += 1;
  if (r.id !== s.player) return;
  if (shortHanded(s, r)) return;
  const p = s.station.people.filter(x => !x.fleet).sort((a, b) => (a.pinned ? 1 : 0) - (b.pinned ? 1 : 0) || (a.job ? 1 : 0) - (b.job ? 1 : 0) || a.since - b.since)[0];
  if (!p) return;
  p.fleet = f.id; p.cls = q.cls; p.job = 0; p.pinned = false;
  log(s, 'station', `${p.name} leaves the station to lead ${WING_WORD[q.cls]} wing in ${f.name}.`, true);
}
